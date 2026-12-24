// Estado React dos cadastros de operação (macros, catálogo, ativos, regras,
// webhooks, auditoria, caixa de e-mail, expediente), persistido por escopo.
//
// Conta real (v8.6): onda3/onda4/onda5/conversas também sincronizam com o
// Supabase (supabase/v12–v14, ver lib/sincronizacao.ts). O localStorage é o
// espelho/cache do escopo; se as tabelas ainda não existem no projeto, tudo
// continua local e o usuário é avisado uma vez — nada finge ter subido.
// Demonstração nunca sincroniza.
import { useCallback, useEffect, useRef, useState } from 'react';
import { anexarAuditoria, novoRegistro, type AcaoAuditoria } from './lib/auditoria';
import { definirPoliticaSla, type Usuario } from './lib/domain';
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
  carregarBackend,
  enviarParteBackend,
  mesclarConversas,
  mesclarOnda3,
  mesclarOnda4,
  mesclarOnda5,
  type EstadoBackend,
  type ParteSincronizavel,
  type UsuarioSync,
} from './lib/sincronizacao';

export type AtualizarOperacao = <K extends ParteOperacao>(
  parte: K,
  valor: DadosOperacao[K] | ((atual: DadosOperacao[K]) => DadosOperacao[K]),
) => boolean;

export type Auditar = (acao: AcaoAuditoria, alvo: string, detalhe?: string, ator?: Pick<Usuario, 'nome' | 'papel'> | 'sistema') => void;

const PARTES_SYNC: ParteSincronizavel[] = ['onda3', 'onda4', 'onda5', 'conversas'];
const ehParteSync = (parte: ParteOperacao): parte is ParteSincronizavel =>
  (PARTES_SYNC as string[]).includes(parte);

export function useOperacao(
  escopo: Escopo,
  usuario: (Pick<Usuario, 'nome' | 'papel' | 'cargo'> & { id?: string | null }) | null,
  opcoes: { contaReal?: boolean; aoAvisar?: (mensagem: string) => void } = {},
) {
  const [op, setOp] = useState<DadosOperacao>(() => carregarOperacao(escopo));
  const [escopoCarregado, setEscopoCarregado] = useState(escopo);
  const [estadoBackend, setEstadoBackend] = useState<EstadoBackend | null>(null);
  // Troca de modo (demo ↔ conta real): carrega o outro escopo durante a renderização.
  if (escopoCarregado !== escopo) {
    setEscopoCarregado(escopo);
    setOp(carregarOperacao(escopo));
    setEstadoBackend(null);
  }
  const opRef = useRef(op);
  useEffect(() => {
    opRef.current = op;
  }, [op]);
  const usuarioRef = useRef(usuario);
  useEffect(() => {
    usuarioRef.current = usuario;
  }, [usuario]);
  const aoAvisarRef = useRef(opcoes.aoAvisar);
  useEffect(() => {
    aoAvisarRef.current = opcoes.aoAvisar;
  }, [opcoes.aoAvisar]);

  const contaReal = Boolean(opcoes.contaReal && escopo !== 'demo' && usuario?.id);
  const usuarioSync: UsuarioSync | null =
    contaReal && usuario?.id
      ? { id: usuario.id, nome: usuario.nome, papel: usuario.papel, cargo: usuario.cargo }
      : null;
  const usuarioSyncRef = useRef(usuarioSync);
  usuarioSyncRef.current = usuarioSync;

  // --- Sincronização com o banco (só conta real) ---------------------------
  const filaSync = useRef<Promise<unknown>>(Promise.resolve());
  const timersSync = useRef(new Map<ParteSincronizavel, ReturnType<typeof setTimeout>>());
  const avisosDados = useRef(new Set<string>());
  const partesMexidas = useRef(new Set<ParteSincronizavel>());
  const cargaBackend = useRef<Promise<void> | null>(null);

  const avisar = useCallback((mensagem: string) => {
    if (avisosDados.current.has(mensagem)) return;
    avisosDados.current.add(mensagem);
    aoAvisarRef.current?.(mensagem);
  }, []);

  const aplicarParte = useCallback(
    <K extends ParteOperacao>(parte: K, valor: DadosOperacao[K]) => {
      if (!salvarParte(escopo, parte, valor)) return;
      opRef.current = { ...opRef.current, [parte]: valor };
      setOp(opRef.current);
    },
    [escopo],
  );

  const enviarParte = useCallback(
    (parte: ParteSincronizavel) => {
      const quem = usuarioSyncRef.current;
      if (!quem) return;
      const tarefa = async () => {
        // Espera a carga inicial: enviar antes da mescla poderia sobrescrever
        // o banco com o espelho velho deste navegador.
        if (cargaBackend.current) await cargaBackend.current.catch(() => undefined);
        const r = await enviarParteBackend(parte, opRef.current[parte], quem);
        setEstadoBackend(r.estado);
        for (const aviso of r.avisos) avisar(aviso);
        if (parte === 'onda3' && r.artigosRemapeados.size) {
          const atual = opRef.current.onda3;
          aplicarParte('onda3', {
            ...atual,
            artigos: atual.artigos.map((a) =>
              r.artigosRemapeados.has(a.id) ? { ...a, id: r.artigosRemapeados.get(a.id)! } : a,
            ),
          });
        }
      };
      filaSync.current = filaSync.current.then(tarefa, tarefa).catch(() => undefined);
    },
    [aplicarParte, avisar],
  );

  const agendarEnvio = useCallback(
    (parte: ParteSincronizavel) => {
      if (!usuarioSyncRef.current) return;
      clearTimeout(timersSync.current.get(parte));
      // Agrupa mexidas seguidas (checklist, chat) num envio só.
      timersSync.current.set(
        parte,
        setTimeout(() => {
          timersSync.current.delete(parte);
          enviarParte(parte);
        }, 800),
      );
    },
    [enviarParte],
  );

  // Carga inicial da conta real: banco → mescla → espelho local; dado local
  // que o banco ainda não tem sobe na primeira vez (migração).
  const chaveSync = usuarioSync ? `${escopo}:${usuarioSync.id}` : null;
  useEffect(() => {
    if (!chaveSync || !usuarioSyncRef.current) return;
    const quem = usuarioSyncRef.current;
    let ativo = true;
    partesMexidas.current.clear();
    const carga = (async () => {
      try {
        const remoto = await carregarBackend(quem);
        if (!ativo) return;
        setEstadoBackend(remoto.estado);
        const faltam = [
          !remoto.estado.v12 && 'v12',
          !remoto.estado.v13 && 'v13',
          !remoto.estado.v14 && 'v14',
        ].filter(Boolean);
        if (faltam.length)
          avisar(
            `O backend das ondas 3–5 ainda não foi executado neste projeto (supabase/${faltam.join(', ')}.sql). ` +
              'Base governada, status, chat, CMDB, ordens e governança ficam neste navegador por enquanto.',
          );
        const local = opRef.current;
        const enviarDepois: ParteSincronizavel[] = [];
        if (remoto.estado.v12 && !partesMexidas.current.has('onda3')) {
          const m = mesclarOnda3(local.onda3, remoto.onda3, quem.papel);
          aplicarParte('onda3', m.dados);
          if (m.enviar) enviarDepois.push('onda3');
        }
        if (remoto.estado.v13 && !partesMexidas.current.has('onda4')) {
          const m = mesclarOnda4(opRef.current.onda4, remoto.onda4, quem.papel);
          aplicarParte('onda4', m.dados);
          if (m.enviar) enviarDepois.push('onda4');
        }
        if (remoto.estado.v13 && !partesMexidas.current.has('conversas')) {
          const m = mesclarConversas(opRef.current.conversas, remoto.conversas);
          aplicarParte('conversas', m.dados);
          if (m.enviar) enviarDepois.push('conversas');
        }
        if (remoto.estado.v14 && !partesMexidas.current.has('onda5')) {
          const m = mesclarOnda5(opRef.current.onda5, remoto.onda5, quem.papel);
          aplicarParte('onda5', m.dados);
          if (m.enviar) enviarDepois.push('onda5');
        }
        for (const parte of enviarDepois) agendarEnvio(parte);
      } catch {
        if (ativo)
          avisar(
            'Não foi possível carregar os cadastros do banco agora; eles seguem neste navegador e tentam de novo ao alterar.',
          );
      }
    })();
    cargaBackend.current = carga;
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveSync]);

  // Outra aba gravou (ex.: visitante escrevendo no chat da central de ajuda): atualiza só aquela parte.
  useEffect(() => {
    const aoMudar = (e: StorageEvent) => {
      const r = lerParteDaChave(escopo, e.key, e.newValue);
      if (r) setOp((atual) => ({ ...atual, [r.parte]: r.valor }));
    };
    window.addEventListener('storage', aoMudar);
    return () => window.removeEventListener('storage', aoMudar);
  }, [escopo]);

  // A política de SLA vale para todas as funções de domínio desta aba.
  definirPoliticaSla(op.politica);

  const atualizar: AtualizarOperacao = useCallback(
    (parte, valor) => {
      const atual = opRef.current;
      // Outra aba pode ter gravado esta parte depois do nosso snapshot:
      // relê do storage antes de aplicar a função, para não reverter o
      // trabalho dela com a parte inteira velha (rodada 3 nº 29).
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
      // Sem gravar, estado NÃO muda: mostrar dado que some no reload (e
      // ressuscita na próxima gravação) era divergência estado×storage.
      if (!gravou) return false;
      opRef.current = { ...atual, [parte]: novo };
      setOp(opRef.current);
      if (ehParteSync(parte)) {
        partesMexidas.current.add(parte);
        agendarEnvio(parte);
      }
      return true;
    },
    [escopo, agendarEnvio],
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
    return novo;
  }, [escopo]);

  return { op, opRef, atualizar, auditar, restaurar, estadoBackend };
}
