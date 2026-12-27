// Estado React dos cadastros de operação, persistido por escopo.
//
// Conta real (v8.6 + v8.8): TODOS os cadastros sincronizam com o Supabase —
// onda3/onda4/onda5/conversas (v12–v14) e os cadastros da operação
// (equipes, ativos, catálogo, macros, regras, aprovações, contratos, caixa,
// SLA, roteamento, cargos, visões, webhooks, integrações, backups,
// auditoria, empresas — v16) mais o pessoal (filtros, lidas, votos).
// O localStorage é o espelho/cache do escopo; toda edição vira operação no
// outbox persistente (lib/outbox.ts) antes de ir à rede, com retry e aviso
// honesto quando não grava. Remoção no banco só por operação explícita
// capturada na edição — nunca por diferença de coleção. Se as tabelas
// ainda não existem no projeto, tudo continua local e o usuário é avisado
// uma vez — nada finge ter subido. Demonstração nunca sincroniza.
import { useCallback, useEffect, useRef, useState } from 'react';
import { carregarFiltrosSalvos, carregarLidas, escopoDaPessoa, gravarFiltrosSalvos, gravarLidas } from './lib/armazenamento';
import { anexarAuditoria, novoRegistro, type AcaoAuditoria } from './lib/auditoria';
import { definirPoliticaSla, type PoliticaSla, type Usuario } from './lib/domain';
import { chaveLidas, podarLidas } from './lib/notificacoes';
import { CONFIG_ONDA2_PADRAO, type ConfigOnda2 } from './lib/onda2';
import type { ConfigRoteamento } from './lib/fila';
import {
  carregarOperacao,
  chaveOperacao,
  lerParteDaChave,
  restaurarOperacao,
  salvarParte,
  type DadosOperacao,
  type Escopo,
  type ParteOperacao,
} from './lib/operacao';
import {
  definirAvisoCorteOutbox,
  enfileirarOutbox,
  flushOutbox,
  idsApagandoPendentes,
  lerOutbox,
  reagendarAgora,
  temPartePendente,
  type OperacaoOutbox,
  type ResultadoExecucao,
} from './lib/outbox';
import {
  chaveItemV16,
  PARTES_V16,
  PARTES_V16_SOLICITANTE,
  podeEnviarParte,
  TABELA_APAGAR_V16,
  type EstadoBackend,
  type ParteV16,
  type UsuarioSync,
} from './lib/syncLeve';
import type { ParteSincronizavel } from './lib/sincronizacao';
import type { ContextoV16 } from './lib/sincronizacaoV16';

// Motor de rede/mescla (e o cliente Supabase) em chunk lazy: só a conta real
// baixa. Falha no download não perde nada — a operação continua no outbox e
// o próximo flush tenta de novo; a carga inicial avisa e segue local.
type Motor = typeof import('./lib/motorSync');
let promessaMotor: Promise<Motor> | null = null;
function carregarMotor(): Promise<Motor> {
  if (!promessaMotor)
    promessaMotor = import('./lib/motorSync').catch((erro: unknown) => {
      promessaMotor = null;
      throw erro;
    });
  return promessaMotor;
}

export type AtualizarOperacao = <K extends ParteOperacao>(
  parte: K,
  valor: DadosOperacao[K] | ((atual: DadosOperacao[K]) => DadosOperacao[K]),
) => boolean;

export type Auditar = (acao: AcaoAuditoria, alvo: string, detalhe?: string, ator?: Pick<Usuario, 'nome' | 'papel'> | 'sistema') => void;

const PARTES_ANTIGAS: ParteSincronizavel[] = ['onda3', 'onda4', 'onda5', 'conversas'];
const ehParteAntiga = (parte: string): parte is ParteSincronizavel =>
  (PARTES_ANTIGAS as string[]).includes(parte);
const ehParteV16 = (parte: string): parte is ParteV16 => (PARTES_V16 as string[]).includes(parte);

/** Como cada parte aparece nos avisos e no selo de sincronização. */
export const ROTULO_PARTE: Record<string, string> = {
  onda3: 'a base de conhecimento', onda4: 'status/CMDB/ordens', onda5: 'a governança',
  conversas: 'o chat', empresas: 'as empresas', equipes: 'as equipes',
  atribuicoes: 'a fila dos chamados', ativos: 'os ativos', servicos: 'o catálogo',
  macros: 'as macros', regras: 'as regras de automação', execucoes: 'as execuções de regra',
  aprovacoes: 'as aprovações', contratos: 'os contratos', apontamentos: 'os apontamentos',
  caixa: 'a caixa de e-mail', politica: 'a política de SLA', onda2: 'a configuração de prazos',
  roteamento: 'o roteamento', cargos: 'a matriz de cargos', visoesRelatorio: 'as visões de relatório',
  webhooks: 'os webhooks', integracoesConectadas: 'as integrações', backups: 'os registros de backup',
  auditoria: 'a auditoria', filtros: 'os filtros salvos', lidas: 'as notificações lidas',
  voto: 'o voto no artigo',
};

// --- Base da última sincronização (hash por item, para a mescla de 3 vias) --
type BasesSync = Partial<Record<ParteV16, Record<string, string>>>;
const chaveBase = (escopo: Escopo) => `helpdesk-pro-base-sync:${escopo}`;
function lerBases(escopo: Escopo): BasesSync {
  try {
    const bruto = localStorage.getItem(chaveBase(escopo));
    const valor = bruto ? (JSON.parse(bruto) as unknown) : null;
    return valor && typeof valor === 'object' ? (valor as BasesSync) : {};
  } catch {
    return {};
  }
}
function gravarBase(motor: Motor, escopo: Escopo, parte: ParteV16, valor: unknown): void {
  try {
    const bases = lerBases(escopo);
    bases[parte] = motor.baseDaParte(parte, valor);
    localStorage.setItem(chaveBase(escopo), JSON.stringify(bases));
  } catch { /* sem espaço: próxima mescla cai na regra sem base */ }
}

/** Configuração local ainda é a de fábrica? (primeira sincronização) */
function configLocalPadrao(parte: ParteV16, valor: unknown): boolean {
  if (parte === 'politica') {
    const p = valor as PoliticaSla;
    return p.modo === 'corrido' && !(p.slaPorEmpresa?.length) &&
      p.expediente.inicio === 480 && p.expediente.fim === 1080;
  }
  if (parte === 'onda2') {
    const c = valor as ConfigOnda2;
    return c.lembreteDias === CONFIG_ONDA2_PADRAO.lembreteDias &&
      c.autoFecharDias === CONFIG_ONDA2_PADRAO.autoFecharDias &&
      JSON.stringify(c.olaHorasPorEquipe) === JSON.stringify(CONFIG_ONDA2_PADRAO.olaHorasPorEquipe) &&
      JSON.stringify(c.camposPersonalizados) === JSON.stringify(CONFIG_ONDA2_PADRAO.camposPersonalizados);
  }
  if (parte === 'roteamento') {
    const c = valor as ConfigRoteamento;
    return !c.ativo && c.habilidades.length === 0 && !c.ultimoAtribuido;
  }
  return false;
}

/** Coleções da onda4 com remoção explícita (tabela, itens). */
const COLECOES_ONDA4: { tabela: string; rotulo: string; itens: (d: DadosOperacao['onda4']) => { id: string }[] }[] = [
  { tabela: 'status_servicos', rotulo: 'página de status', itens: (d) => d.servicos },
  { tabela: 'status_incidentes', rotulo: 'incidentes de status', itens: (d) => d.incidentes },
  { tabela: 'status_historico', rotulo: 'histórico de status', itens: (d) => d.historico },
  { tabela: 'cmdb_itens', rotulo: 'CMDB', itens: (d) => d.itensCmdb },
  { tabela: 'cmdb_relacionamentos', rotulo: 'relacionamentos do CMDB', itens: (d) => d.relacionamentos },
  { tabela: 'cmdb_vinculos', rotulo: 'vínculos do CMDB', itens: (d) => d.vinculosCmdb },
  { tabela: 'ordens_servico', rotulo: 'ordens de serviço', itens: (d) => d.ordens },
  { tabela: 'solicitantes_importados', rotulo: 'solicitantes importados', itens: (d) => d.solicitantes },
];

export function useOperacao(
  escopo: Escopo,
  usuario: (Pick<Usuario, 'nome' | 'papel' | 'cargo'> & { id?: string | null }) | null,
  opcoes: { contaReal?: boolean; aoAvisar?: (mensagem: string) => void } = {},
) {
  const [op, setOp] = useState<DadosOperacao>(() => carregarOperacao(escopo));
  const [escopoCarregado, setEscopoCarregado] = useState(escopo);
  const [estadoBackend, setEstadoBackend] = useState<EstadoBackend | null>(null);
  if (escopoCarregado !== escopo) {
    setEscopoCarregado(escopo);
    setOp(carregarOperacao(escopo));
    setEstadoBackend(null);
  }
  const opRef = useRef(op);
  useEffect(() => { opRef.current = op; }, [op]);
  const usuarioRef = useRef(usuario);
  useEffect(() => { usuarioRef.current = usuario; }, [usuario]);
  const aoAvisarRef = useRef(opcoes.aoAvisar);
  useEffect(() => { aoAvisarRef.current = opcoes.aoAvisar; }, [opcoes.aoAvisar]);

  const contaReal = Boolean(opcoes.contaReal && escopo !== 'demo' && usuario?.id);
  const usuarioSync: UsuarioSync | null =
    contaReal && usuario?.id
      ? { id: usuario.id, nome: usuario.nome, papel: usuario.papel, cargo: usuario.cargo }
      : null;
  const usuarioSyncRef = useRef(usuarioSync);
  usuarioSyncRef.current = usuarioSync;

  const avisosDados = useRef(new Set<string>());
  const partesMexidas = useRef(new Set<string>());
  const cargaBackend = useRef<Promise<void> | null>(null);
  const contextoV16 = useRef<Promise<ContextoV16> | null>(null);
  const flushEmAndamento = useRef(false);
  const timerFlush = useRef<ReturnType<typeof setTimeout> | null>(null);
  const partesComFalha = useRef(new Set<string>());

  const avisar = useCallback((mensagem: string) => {
    if (avisosDados.current.has(mensagem)) return;
    avisosDados.current.add(mensagem);
    aoAvisarRef.current?.(mensagem);
  }, []);
  const avisarSempre = useCallback((mensagem: string) => {
    aoAvisarRef.current?.(mensagem);
  }, []);

  // Divergência matriz editável × RLS fixa: a tela deixou editar (permissão
  // concedida na matriz), mas o servidor não aceita este cargo para esta
  // parte. Descartar em silêncio fingia sucesso — avisa, no máximo uma vez
  // por parte a cada 5 minutos para não virar spam a cada tecla.
  const ultimoAvisoDescarte = useRef(new Map<string, number>());
  const avisarDescarte = useCallback((quem: UsuarioSync, parte: string) => {
    // Trilha de auditoria local de quem não escreve no banco (auditor) não
    // é edição do usuário: avisar aqui seria ruído, não divergência.
    if (parte === 'auditoria') return;
    const agora = Date.now();
    if (agora - (ultimoAvisoDescarte.current.get(parte) ?? 0) < 5 * 60_000) return;
    ultimoAvisoDescarte.current.set(parte, agora);
    avisarSempre(
      `A alteração em ${ROTULO_PARTE[parte] ?? parte} ficou só neste navegador: ` +
        `o servidor não aceita o seu cargo (${quem.cargo ?? quem.papel}) para isso, ` +
        'mesmo com a permissão marcada na matriz. A matriz controla o app; ' +
        'os limites do servidor por cargo ela não afrouxa. Peça a um administrador.',
    );
  }, [avisarSempre]);

  const aplicarParte = useCallback(
    <K extends ParteOperacao>(parte: K, valor: DadosOperacao[K]) => {
      if (!salvarParte(escopo, parte, valor)) return;
      opRef.current = { ...opRef.current, [parte]: valor };
      setOp(opRef.current);
    },
    [escopo],
  );

  const obterContexto = useCallback((): Promise<ContextoV16> => {
    if (!contextoV16.current) {
      contextoV16.current = carregarMotor().then((m) => m.carregarContextoV16()).catch((erro) => {
        contextoV16.current = null;
        throw erro;
      });
    }
    return contextoV16.current;
  }, []);

  // --- Executor do outbox ---------------------------------------------------
  const executarOperacao = useCallback(
    async (operacao: OperacaoOutbox): Promise<ResultadoExecucao> => {
      const quem = usuarioSyncRef.current;
      if (!quem) return { ok: false, adiar: true };
      if (cargaBackend.current) await cargaBackend.current.catch(() => undefined);
      // Chunk do motor não baixou (offline): falha transitória, a operação
      // fica na fila em ordem e o backoff tenta de novo.
      const motor = await carregarMotor();
      const {
        apagarNoBanco, enviarParteBackend, enviarParteV16, enviarFiltrosBanco, enviarLidasBanco,
        enviarVotoBanco, novoResultadoEnvio, sondarBackend,
      } = motor;
      const estado = await sondarBackend();
      setEstadoBackend(estado);

      const concluir = (rotuloChave: string, falhas: number, permanente: boolean, avisos: string[]): ResultadoExecucao => {
        for (const aviso of avisos) avisar(aviso);
        if (falhas === 0) {
          if (partesComFalha.current.delete(rotuloChave))
            avisarSempre(`${ROTULO_PARTE[rotuloChave] ?? rotuloChave} sincronizou com o banco.`);
          return { ok: true };
        }
        partesComFalha.current.add(rotuloChave);
        avisar(
          `Não foi possível sincronizar ${ROTULO_PARTE[rotuloChave] ?? rotuloChave} com o banco agora. ` +
            'A alteração ficou guardada neste navegador e será tentada de novo automaticamente.',
        );
        return { ok: false, permanente };
      };

      if (operacao.tipo === 'parte') {
        const parte = operacao.parte;
        if (ehParteAntiga(parte)) {
          const disponivel = parte === 'onda3' ? estado.v12 : parte === 'onda5' ? estado.v14 : estado.v13;
          if (!disponivel) return { ok: false, adiar: true };
          const r = await enviarParteBackend(parte, opRef.current[parte], quem);
          if (parte === 'onda3' && r.artigosRemapeados.size) {
            const atual = opRef.current.onda3;
            aplicarParte('onda3', {
              ...atual,
              artigos: atual.artigos.map((a) =>
                r.artigosRemapeados.has(a.id) ? { ...a, id: r.artigosRemapeados.get(a.id)! } : a,
              ),
            });
          }
          return concluir(parte, r.falhas, r.permanente, r.avisos);
        }
        if (ehParteV16(parte)) {
          if (!estado.v16) return { ok: false, adiar: true };
          if (!podeEnviarParte(quem, parte)) {
            // Cargo mudou desde a edição: não tenta o que a RLS recusa, mas
            // também não finge que subiu.
            avisarDescarte(quem, parte);
            return { ok: true };
          }
          const ctx = await obterContexto();
          const valor = opRef.current[parte];
          const r = await enviarParteV16(parte, valor, quem, ctx);
          if (r.falhas === 0) {
            gravarBase(motor, escopo, parte, valor);
            if (parte === 'empresas' || parte === 'equipes') contextoV16.current = null;
          }
          return concluir(parte, r.falhas, r.permanente, r.avisos);
        }
        return { ok: true }; // parte desconhecida de versão antiga: descarta
      }
      if (operacao.tipo === 'apagar') {
        const tabelaV16 = Object.values(TABELA_APAGAR_V16).some((t) => t?.tabela === operacao.tabela);
        if (tabelaV16 && !estado.v16) return { ok: false, adiar: true };
        if (!tabelaV16 && !estado.v13) return { ok: false, adiar: true };
        const resultado = novoResultadoEnvio();
        const coluna = Object.values(TABELA_APAGAR_V16).find((t) => t?.tabela === operacao.tabela)?.coluna ?? 'id';
        await apagarNoBanco(operacao.tabela, operacao.ids, resultado, operacao.rotulo, coluna);
        return concluir(operacao.rotulo, resultado.falhas, resultado.permanente, resultado.avisos);
      }
      if (!estado.v16) return { ok: false, adiar: true };
      if (operacao.tipo === 'pessoal') {
        const r = operacao.chave === 'filtros'
          ? await enviarFiltrosBanco(operacao.valor as never, quem)
          : await enviarLidasBanco(operacao.valor as string[], quem);
        return concluir(operacao.chave, r.falhas, r.permanente, r.avisos);
      }
      const r = await enviarVotoBanco(operacao.artigoId, operacao.util, quem);
      return concluir('voto', r.falhas, r.permanente, r.avisos);
    },
    [aplicarParte, avisar, avisarDescarte, avisarSempre, escopo, obterContexto],
  );

  const flush = useCallback(async () => {
    if (!usuarioSyncRef.current || flushEmAndamento.current) return;
    flushEmAndamento.current = true;
    try {
      const r = await flushOutbox({ escopo, executar: executarOperacao });
      for (const falha of r.falhas) {
        const alvo = falha.op.tipo === 'parte' ? (ROTULO_PARTE[falha.op.parte] ?? falha.op.parte)
          : falha.op.tipo === 'apagar' ? `a remoção em ${falha.op.rotulo}`
          : falha.op.tipo === 'pessoal' ? (ROTULO_PARTE[falha.op.chave] ?? falha.op.chave) : 'o voto no artigo';
        if (falha.desistiu)
          avisarSempre(
            `O banco recusou ${alvo} e não adianta repetir igual. ` +
              'O dado continua neste navegador; edite o cadastro para tentar de novo.',
          );
        else if (falha.espacada)
          avisarSempre(
            `Ainda não deu para sincronizar ${alvo}. A alteração continua guardada neste aparelho e ` +
              'será tentada de hora em hora — ou use “Tentar agora” no aviso de sincronização.',
          );
      }
    } catch {
      /* flushOutbox já trata; aqui é só proteção */
    } finally {
      flushEmAndamento.current = false;
    }
  }, [escopo, executarOperacao, avisarSempre]);

  const agendarFlush = useCallback(() => {
    if (!usuarioSyncRef.current) return;
    if (timerFlush.current) clearTimeout(timerFlush.current);
    // Agrupa mexidas seguidas (checklist, chat, auditoria) num envio só.
    timerFlush.current = setTimeout(() => { void flush(); }, 800);
  }, [flush]);

  const enfileirarParte = useCallback(
    (parte: string, origem: 'edicao' | 'carga' = 'carga') => {
      const quem = usuarioSyncRef.current;
      if (!quem) return;
      if (!podeEnviarParte(quem, parte)) {
        if (origem === 'edicao') avisarDescarte(quem, parte);
        return;
      }
      enfileirarOutbox(escopo, { tipo: 'parte', parte });
      agendarFlush();
    },
    [escopo, agendarFlush, avisarDescarte],
  );

  /** "Tentar agora" do selo: tira a espera do backoff e envia já. */
  const tentarAgora = useCallback(() => {
    if (!usuarioSyncRef.current) return;
    reagendarAgora(escopo);
    void flush();
  }, [escopo, flush]);

  // Fila no teto (200): a mais antiga sai, mas com aviso — nunca calada.
  useEffect(() => {
    if (!contaReal) return;
    definirAvisoCorteOutbox(({ descartadas }) =>
      avisarSempre(
        `A fila de sincronização chegou ao limite: ${descartadas.length === 1 ? 'a alteração mais antiga não será enviada' : `${descartadas.length} alterações antigas não serão enviadas`}. ` +
          'O dado continua neste navegador; edite o cadastro de novo para reenviar.',
      ),
    );
    return () => definirAvisoCorteOutbox(null);
  }, [contaReal, avisarSempre]);

  // Retry periódico + ao voltar a conexão/aba (o backoff do outbox decide).
  useEffect(() => {
    if (!contaReal) return;
    const tentar = () => { void flush(); };
    const intervalo = setInterval(tentar, 60_000);
    window.addEventListener('online', tentar);
    document.addEventListener('visibilitychange', tentar);
    return () => {
      clearInterval(intervalo);
      window.removeEventListener('online', tentar);
      document.removeEventListener('visibilitychange', tentar);
    };
  }, [contaReal, flush]);

  // --- Carga inicial da conta real -------------------------------------------
  const chaveSync = usuarioSync ? `${escopo}:${usuarioSync.id}` : null;
  useEffect(() => {
    if (!chaveSync || !usuarioSyncRef.current) return;
    const quem = usuarioSyncRef.current;
    let ativo = true;
    partesMexidas.current.clear();
    contextoV16.current = null;
    const carga = (async () => {
      try {
        const motor = await carregarMotor();
        const {
          carregarBackend, mesclarOnda3, mesclarOnda4, mesclarConversas, mesclarOnda5,
          carregarParteV16, mesclarParteV16, carregarFiltrosBanco, carregarLidasBanco,
        } = motor;
        const remoto = await carregarBackend(quem);
        if (!ativo) return;
        setEstadoBackend(remoto.estado);
        const faltam = [
          !remoto.estado.v12 && 'v12',
          !remoto.estado.v13 && 'v13',
          !remoto.estado.v14 && 'v14',
          !remoto.estado.v16 && 'v16-completude',
        ].filter(Boolean);
        if (remoto.estado.semConexao)
          avisar(
            'Sem conexão com o servidor agora. Seus dados seguem neste navegador e sobem sozinhos quando a conexão voltar.',
          );
        else if (faltam.length)
          avisar(
            `Parte do backend ainda não foi executada neste projeto (supabase/${faltam.join(', ')}.sql). ` +
              'Os cadastros correspondentes ficam neste navegador por enquanto e sobem quando as tabelas existirem.',
          );
        const fila = lerOutbox(escopo);
        const pendente = (parte: string) =>
          partesMexidas.current.has(parte) || temPartePendente(fila, parte);
        const enviarDepois: string[] = [];
        if (remoto.estado.v12 && !pendente('onda3')) {
          const m = mesclarOnda3(opRef.current.onda3, remoto.onda3, quem.papel);
          aplicarParte('onda3', m.dados);
          if (m.enviar) enviarDepois.push('onda3');
        }
        if (remoto.estado.v13 && !pendente('onda4')) {
          const m = mesclarOnda4(opRef.current.onda4, remoto.onda4, quem.papel);
          aplicarParte('onda4', m.dados);
          if (m.enviar) enviarDepois.push('onda4');
        }
        if (remoto.estado.v13 && !pendente('conversas')) {
          const m = mesclarConversas(opRef.current.conversas, remoto.conversas);
          aplicarParte('conversas', m.dados);
          if (m.enviar) enviarDepois.push('conversas');
        }
        if (remoto.estado.v14 && !pendente('onda5')) {
          const m = mesclarOnda5(opRef.current.onda5, remoto.onda5, quem.papel);
          aplicarParte('onda5', m.dados);
          if (m.enviar) enviarDepois.push('onda5');
        }

        if (remoto.estado.v16) {
          const ctx = await obterContexto();
          if (!ativo) return;
          const bases = lerBases(escopo);
          const partesLeitura = quem.papel === 'tecnico' ? PARTES_V16 : PARTES_V16_SOLICITANTE;
          await Promise.all(partesLeitura.map(async (parte) => {
            if (pendente(parte)) return; // edição não enviada manda; o flush sobe
            let valorRemoto: unknown;
            try {
              valorRemoto = await carregarParteV16(parte, quem, ctx);
            } catch {
              avisar(`Não foi possível carregar ${ROTULO_PARTE[parte]} do banco agora; segue o que está neste navegador.`);
              return;
            }
            if (!ativo) return;
            const local = opRef.current[parte];
            if (valorRemoto === undefined) {
              // Sem leitura (config nunca tocada / cargo sem acesso): se pode
              // escrever e é configuração, o local é a primeira versão.
              if ((parte === 'politica' || parte === 'onda2' || parte === 'roteamento' || parte === 'cargos') &&
                  podeEnviarParte(quem, parte))
                enviarDepois.push(parte);
              return;
            }
            if (quem.papel !== 'tecnico') {
              // Solicitante só lê: banco manda quando tem dado; aprovações unem.
              if (parte === 'aprovacoes') {
                const chavesRemotas = new Set((valorRemoto as unknown[]).map((i) => chaveItemV16(parte, i)));
                const soLocais = (local as unknown[]).filter((i) => !chavesRemotas.has(chaveItemV16(parte, i)));
                aplicarParte(parte, [...(valorRemoto as unknown[]), ...soLocais] as never);
              } else if (parte === 'politica' || (Array.isArray(valorRemoto) && valorRemoto.length)) {
                aplicarParte(parte, valorRemoto as never);
              }
              return;
            }
            let localMescla: unknown = local;
            if (parte === 'empresas' && Array.isArray(valorRemoto) && valorRemoto.length) {
              // "Minha empresa" de fábrica não sobe quando o banco já tem empresas.
              localMescla = (local as { id: string; nome: string }[]).filter(
                (e) => !(e.id === 'emp-propria' && e.nome === 'Minha empresa'),
              );
            }
            const tabelaApagar = TABELA_APAGAR_V16[parte]?.tabela;
            const m = mesclarParteV16(parte, localMescla, valorRemoto, bases[parte], {
              idsApagando: tabelaApagar ? idsApagandoPendentes(fila, tabelaApagar) : undefined,
              configLocalPadrao: configLocalPadrao(parte, local),
            });
            aplicarParte(parte, m.valor as never);
            if (m.conflitos)
              avisar(
                `${ROTULO_PARTE[parte]} mudou neste navegador e no banco. Valeu a versão deste navegador e ela foi enviada; confira se está certa.`,
              );
            if (m.enviar && podeEnviarParte(quem, parte)) enviarDepois.push(parte);
            else gravarBase(motor, escopo, parte, m.valor);
          }));

          // Pessoal: filtros salvos e notificações lidas unem local × banco.
          try {
            const [filtrosBanco, lidasBanco] = await Promise.all([
              carregarFiltrosBanco(quem), carregarLidasBanco(),
            ]);
            if (ativo) {
              // Só os filtros DESTA conta unem com o banco (chave por pessoa;
              // a chave global antiga, de origem desconhecida, nunca sobe).
              const escopoFiltros = escopoDaPessoa(quem);
              const filtrosLocais = carregarFiltrosSalvos(escopoFiltros);
              const chaveFiltro = (f: { nome: string; filtros: unknown }) => `${f.nome}|${JSON.stringify(f.filtros)}`;
              const doBanco = new Set(filtrosBanco.map(chaveFiltro));
              const soLocais = filtrosLocais.filter((f) => !doBanco.has(chaveFiltro(f)));
              const unidos = [...filtrosBanco, ...soLocais];
              gravarFiltrosSalvos(escopoFiltros, unidos);
              if (soLocais.length) enfileirarOutbox(escopo, { tipo: 'pessoal', chave: 'filtros', valor: unidos });
              const chave = chaveLidas({ id: quem.id, nome: quem.nome });
              const lidasLocais = carregarLidas(chave);
              const unidas = new Set([...lidasBanco, ...lidasLocais]);
              gravarLidas(chave, podarLidas(unidas));
              if ([...lidasLocais].some((id) => !lidasBanco.includes(id)))
                enfileirarOutbox(escopo, { tipo: 'pessoal', chave: 'lidas', valor: [...unidas] });
            }
          } catch {
            avisar('Não foi possível carregar filtros salvos e notificações lidas do banco agora; seguem neste navegador.');
          }
        }
        for (const parte of enviarDepois) enfileirarParte(parte);
        agendarFlush(); // sobe o que ficou pendente de sessões anteriores
      } catch {
        if (ativo)
          avisar(
            'Não foi possível carregar os cadastros do banco agora; eles seguem neste navegador e tentam de novo automaticamente.',
          );
      }
    })();
    cargaBackend.current = carga;
    return () => { ativo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveSync]);

  // Outra aba gravou: atualiza só aquela parte.
  useEffect(() => {
    const aoMudar = (e: StorageEvent) => {
      const r = lerParteDaChave(escopo, e.key, e.newValue);
      if (r) setOp((atual) => ({ ...atual, [r.parte]: r.valor }));
    };
    window.addEventListener('storage', aoMudar);
    return () => window.removeEventListener('storage', aoMudar);
  }, [escopo]);

  definirPoliticaSla(op.politica);

  const atualizar: AtualizarOperacao = useCallback(
    (parte, valor) => {
      const atual = opRef.current;
      let base = atual[parte];
      if (typeof valor === 'function') {
        try {
          const bruto = localStorage.getItem(chaveOperacao(escopo, parte));
          const doStorage = lerParteDaChave(escopo, chaveOperacao(escopo, parte), bruto);
          if (doStorage) base = doStorage.valor as DadosOperacao[typeof parte];
        } catch { /* mantém o snapshot */ }
      }
      const novo =
        typeof valor === 'function'
          ? (valor as (a: DadosOperacao[typeof parte]) => DadosOperacao[typeof parte])(base)
          : valor;
      const gravou = salvarParte(escopo, parte, novo);
      if (!gravou) return false;
      opRef.current = { ...atual, [parte]: novo };
      setOp(opRef.current);

      const quem = usuarioSyncRef.current;
      if (quem && (ehParteAntiga(parte) || ehParteV16(parte))) {
        partesMexidas.current.add(parte);
        // Remoção explícita: o que saiu NESTA edição apaga no banco.
        if (ehParteV16(parte) && TABELA_APAGAR_V16[parte] && podeEnviarParte(quem, parte)) {
          const antes = new Set((Array.isArray(base) ? (base as unknown[]) : []).map((i) => chaveItemV16(parte, i)));
          const depois = new Set((Array.isArray(novo) ? (novo as unknown[]) : []).map((i) => chaveItemV16(parte, i)));
          const removidos = [...antes].filter((id) => id && !depois.has(id));
          // Atribuição de chamado local (sem uuid) nunca esteve no banco.
          const validos = parte === 'atribuicoes'
            ? removidos.filter((id) => /^[0-9a-f-]{36}$/i.test(id)) : removidos;
          if (validos.length)
            enfileirarOutbox(escopo, {
              tipo: 'apagar', tabela: TABELA_APAGAR_V16[parte]!.tabela,
              ids: validos, rotulo: TABELA_APAGAR_V16[parte]!.rotulo,
            });
        }
        if (parte === 'onda4' && podeEnviarParte(quem, parte)) {
          for (const colecao of COLECOES_ONDA4) {
            const depois = new Set(colecao.itens(novo as DadosOperacao['onda4']).map((i) => i.id));
            const removidos = colecao.itens(base as DadosOperacao['onda4'])
              .map((i) => i.id).filter((id) => !depois.has(id));
            if (removidos.length)
              enfileirarOutbox(escopo, { tipo: 'apagar', tabela: colecao.tabela, ids: removidos, rotulo: colecao.rotulo });
          }
        }
        enfileirarParte(parte, 'edicao');
      }
      return true;
    },
    [escopo, enfileirarParte],
  );

  const auditar: Auditar = useCallback(
    (acao, alvo, detalhe = '', ator) => {
      const quem = ator ?? usuarioRef.current;
      if (!quem) return;
      const registro = novoRegistro(quem, acao, alvo, detalhe);
      atualizar('auditoria', (lista) => anexarAuditoria(lista, [registro]));
    },
    [atualizar],
  );

  const restaurar = useCallback(() => {
    const novo = restaurarOperacao(escopo);
    setOp(novo);
    opRef.current = novo;
    return novo;
  }, [escopo]);

  return { op, opRef, atualizar, auditar, restaurar, estadoBackend, tentarAgora };
}
