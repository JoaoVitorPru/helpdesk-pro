// Sincronização das ondas 3/4/5 + chat logado com o Supabase (v8.6).
//
// Na conta real, estes cadastros vivem nas tabelas de supabase/v12.sql
// (base governada, buscas, NPS/CES, tarefas de loop), v13.sql (status,
// chat, CMDB, ordens de serviço, solicitantes importados) e v14.sql
// (governança do assistente, retenção). A demonstração NÃO passa por aqui:
// continua 100% local, sem cadastro.
//
// Degradação honesta: se as tabelas ainda não existem no projeto (v12–v14
// não executados), a sonda detecta, o app continua local e avisa — nunca
// finge que gravou no banco nem perde o dado local. O localStorage segue
// como cache/espelho do escopo da conta; o banco é a fonte entre aparelhos.
//
// Quem pode o quê é decisão do banco (RLS), não daqui: técnico opera as
// coleções da equipe, solicitante só as próprias avaliações/tarefas/chat e
// lê o status público/da empresa dele. Este módulo só evita pedir o que a
// RLS recusaria (ex.: técnico não "empurra" avaliação de solicitante).

import { ARTIGOS } from './artigos';
import type { Conversa, MensagemChat } from './chat';
import { CATEGORIAS, type Categoria } from './domain';
import {
  normalizarTermoBusca,
  sentimentoDoTexto,
  validadePadrao,
  type ArtigoGovernado,
  type AvaliacaoExtra,
  type BuscaSemResultado,
  type DadosOnda3,
  type EstadoArtigo,
  type TarefaLoop,
} from './onda3';
import type {
  DadosOnda4,
  EstadoIncidente,
  EstadoOrdem,
  EstadoServico,
  HistoricoStatus,
  IncidenteStatus,
  ItemConfig,
  OrdemServico,
  Relacionamento,
  ServicoStatus,
  SolicitanteImportado,
  VinculoCmdb,
} from './onda4';
import { CHAVE_SEM_EMPRESA, type DadosOnda5 } from './onda5';
import { comTimeout, supabase } from './supabase';
import { textoDeCampo } from './texto';

export interface UsuarioSync {
  id: string;
  nome: string;
  papel: 'tecnico' | 'solicitante';
  /** Cargo fino do perfil (v15: a RLS escreve por cargo; auditor nunca envia). */
  cargo?: string;
}

/** Quem pode escrever cada parte no banco (espelho da RLS v15/v16). */
export const podeEnviarParte = (usuario: UsuarioSync, parte: string): boolean => {
  if (usuario.cargo === 'auditor') return false;
  if (usuario.papel !== 'tecnico') return parte === 'onda3' || parte === 'conversas';
  const gestao = usuario.cargo === 'admin' || usuario.cargo === 'tecnico_senior';
  if (parte === 'onda5') return gestao;
  return true;
};

export interface EstadoBackend {
  v12: boolean;
  v13: boolean;
  v14: boolean;
}

export const ehUuid = (v: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const str = (v: unknown, max = 500): string => (typeof v === 'string' ? textoDeCampo(v, max) : '');
const strOuNull = (v: unknown, max = 500): string | null => {
  const s = str(v, max);
  return s ? s : null;
};
const numOuNull = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
const listaStr = (v: unknown, max = 100): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max) : [];
type Linha = Record<string, unknown>;
const linhas = (v: unknown): Linha[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Linha[]).slice(0, 1000) : [];

// ---------------------------------------------------------------------------
// Sonda: as tabelas v12/v13/v14 já existem neste projeto?
// ---------------------------------------------------------------------------

let sonda: { em: number; valor: Promise<EstadoBackend> } | null = null;
const SONDA_VALIDADE_MS = 60_000;

export function sondarBackend(): Promise<EstadoBackend> {
  if (!supabase) return Promise.resolve({ v12: false, v13: false, v14: false });
  if (!sonda || Date.now() - sonda.em > SONDA_VALIDADE_MS) {
    const cliente = supabase;
    const probe = (tabela: string, colunas: string) =>
      comTimeout(
        (signal) => cliente.from(tabela).select(colunas).limit(1).abortSignal(signal),
        10_000,
      )
        .then((r) => !r.error)
        .catch(() => false);
    const valor = Promise.all([
      // v12: colunas de governança em artigos + tabela de buscas.
      Promise.all([probe('artigos', 'dono, estado'), probe('buscas_sem_resultado', 'id')]).then(
        ([a, b]) => a && b,
      ),
      probe('status_servicos', 'id'),
      probe('governanca_assistente', 'empresa_id'),
    ]).then(([v12, v13, v14]) => ({ v12, v13, v14 }));
    sonda = { em: Date.now(), valor };
  }
  return sonda.valor;
}

/** Para testes e para depois de executar as migrações sem recarregar. */
export function limparSondaBackend(): void {
  sonda = null;
}

// ---------------------------------------------------------------------------
// Mapeadores linha do banco → app (validados: banco não é fonte confiável)
// ---------------------------------------------------------------------------

export function artigoDaLinha(l: Linha): ArtigoGovernado | null {
  if (typeof l.id !== 'string' || typeof l.titulo !== 'string' || typeof l.conteudo !== 'string')
    return null;
  const estado: EstadoArtigo = (['rascunho', 'publicado', 'arquivado'] as const).includes(
    l.estado as EstadoArtigo,
  )
    ? (l.estado as EstadoArtigo)
    : 'publicado';
  return {
    id: l.id,
    titulo: str(l.titulo, 200),
    categoria: CATEGORIAS.includes(l.categoria as Categoria) ? (l.categoria as Categoria) : 'Outro',
    conteudo: str(l.conteudo, 200_000),
    palavrasChave: listaStr(l.palavras_chave, 50),
    dono: str(l.dono, 120) || 'Equipe de suporte',
    validadeEm: typeof l.validade_em === 'string' ? l.validade_em.slice(0, 10) : '',
    estado,
    empresaId: strOuNull(l.empresa_id, 100),
    origemChamadoCodigo: strOuNull(l.origem_chamado_codigo, 40),
    atualizadoEm: str(l.atualizado_em, 40),
  };
}

export function linhaDoArtigo(a: ArtigoGovernado): Linha {
  return {
    titulo: a.titulo,
    categoria: a.categoria,
    conteudo: a.conteudo,
    palavras_chave: a.palavrasChave.slice(0, 50),
    dono: a.dono || 'Equipe de suporte',
    validade_em: a.validadeEm || null,
    estado: a.estado,
    empresa_id: a.empresaId,
    origem_chamado_codigo: a.origemChamadoCodigo,
    // Artigo de uma empresa só não é público; rascunho/arquivado a RLS já barra.
    publico: a.empresaId === null,
    atualizado_em: a.atualizadoEm || new Date().toISOString(),
  };
}

export function buscaDaLinha(l: Linha): BuscaSemResultado | null {
  if (typeof l.termo !== 'string') return null;
  return {
    termo: str(l.termo, 120),
    origem: l.origem === 'interna' ? 'interna' : 'publica',
    vezes: Math.max(1, Math.floor(numOuNull(l.vezes) ?? 1)),
    ultimaEm: str(l.ultima_em, 40) || new Date().toISOString(),
  };
}

/** Junta buscas que diferem só por caixa/acento (unique do banco é exato). */
export function juntarBuscas(lista: BuscaSemResultado[]): BuscaSemResultado[] {
  const mapa = new Map<string, BuscaSemResultado>();
  for (const b of lista) {
    const chave = `${normalizarTermoBusca(b.termo)}|${b.origem}`;
    const atual = mapa.get(chave);
    if (!atual) mapa.set(chave, b);
    else
      mapa.set(chave, {
        ...atual,
        vezes: atual.vezes + b.vezes,
        ultimaEm: atual.ultimaEm > b.ultimaEm ? atual.ultimaEm : b.ultimaEm,
      });
  }
  return [...mapa.values()].sort((a, b) => b.vezes - a.vezes).slice(0, 200);
}

export function avaliacaoDaLinha(l: Linha): AvaliacaoExtra | null {
  if (typeof l.chamado_id !== 'string') return null;
  const chamado = (l.chamados ?? {}) as Linha;
  const comentario = str(l.comentario, 2000);
  return {
    chamadoId: l.chamado_id,
    codigo: str(chamado.codigo, 40),
    nps: numOuNull(l.nps),
    ces: numOuNull(l.ces),
    comentario,
    sentimento: sentimentoDoTexto(comentario),
    em: str(l.criado_em, 40) || new Date().toISOString(),
    empresaId: str(chamado.empresa_id, 100),
  };
}

export function tarefaDaLinha(l: Linha): TarefaLoop | null {
  if (typeof l.id !== 'string' || typeof l.chamado_id !== 'string') return null;
  const chamado = (l.chamados ?? {}) as Linha;
  return {
    id: l.id,
    chamadoId: l.chamado_id,
    codigo: str(chamado.codigo, 40),
    responsavel: str(l.responsavel, 120),
    prazoEm: str(l.prazo_em, 40),
    motivo: str(l.motivo, 500),
    estado: l.estado === 'concluida' ? 'concluida' : 'aberta',
    criadaEm: str(l.criada_em, 40),
    concluidaEm: strOuNull(l.concluida_em, 40),
  };
}

const estadoServico = (v: unknown): EstadoServico =>
  v === 'degradado' || v === 'fora' ? v : 'operando';

export function servicoDaLinha(l: Linha): ServicoStatus | null {
  if (typeof l.id !== 'string' || typeof l.nome !== 'string') return null;
  return {
    id: l.id,
    nome: str(l.nome, 200),
    descricao: str(l.descricao, 500),
    estado: estadoServico(l.estado),
    empresaId: strOuNull(l.empresa_id, 100),
    atualizadoEm: str(l.atualizado_em, 40),
    atualizadoPor: str(l.atualizado_por, 120),
  };
}

export function incidenteDaLinha(l: Linha): IncidenteStatus | null {
  if (typeof l.id !== 'string' || typeof l.titulo !== 'string') return null;
  const estados: EstadoIncidente[] = ['investigando', 'identificado', 'monitorando', 'resolvido'];
  return {
    id: l.id,
    titulo: str(l.titulo, 300),
    mensagem: str(l.mensagem, 4000),
    estado: estados.includes(l.estado as EstadoIncidente)
      ? (l.estado as EstadoIncidente)
      : 'investigando',
    maior: l.maior === true,
    servicoIds: listaStr(l.servico_ids, 100),
    vinculoCodigo: strOuNull(l.vinculo_codigo, 40),
    empresaId: strOuNull(l.empresa_id, 100),
    criadoEm: str(l.criado_em, 40),
    atualizadoEm: str(l.atualizado_em, 40),
    resolvidoEm: strOuNull(l.resolvido_em, 40),
    atualizadoPor: str(l.atualizado_por, 120),
  };
}

export function historicoDaLinha(l: Linha): HistoricoStatus | null {
  if (typeof l.id !== 'string' || typeof l.servico_id !== 'string') return null;
  return {
    id: l.id,
    servicoId: l.servico_id,
    servicoNome: str(l.servico_nome, 200),
    de: estadoServico(l.de),
    para: estadoServico(l.para),
    motivo: str(l.motivo, 500),
    em: str(l.em, 40),
    por: str(l.por, 120),
  };
}

export function itemCmdbDaLinha(l: Linha): ItemConfig | null {
  if (typeof l.id !== 'string' || typeof l.nome !== 'string') return null;
  return {
    id: l.id,
    nome: str(l.nome, 200),
    tipo: l.tipo === 'sistema' || l.tipo === 'ativo' ? l.tipo : 'servico',
    descricao: str(l.descricao, 1000),
    responsavel: str(l.responsavel, 120),
    criticidade: l.criticidade === 'baixa' || l.criticidade === 'alta' ? l.criticidade : 'media',
    empresaId: strOuNull(l.empresa_id, 100),
    ativoId: strOuNull(l.ativo_id, 100),
  };
}

export function ordemDaLinha(l: Linha): OrdemServico | null {
  if (typeof l.id !== 'string' || typeof l.codigo !== 'string') return null;
  const estados: EstadoOrdem[] = ['agendada', 'em_campo', 'concluida', 'cancelada'];
  return {
    id: l.id,
    codigo: l.codigo,
    chamadoId: str(l.chamado_id, 100),
    chamadoCodigo: str(l.chamado_codigo, 40),
    titulo: str(l.titulo, 300),
    tecnico: str(l.tecnico, 120),
    local: str(l.local, 300),
    agendadaPara: str(l.agendada_para, 40),
    estado: estados.includes(l.estado as EstadoOrdem) ? (l.estado as EstadoOrdem) : 'agendada',
    checklist: Array.isArray(l.checklist) ? (l.checklist as OrdemServico['checklist']).slice(0, 50) : [],
    evidencias: Array.isArray(l.evidencias) ? (l.evidencias as OrdemServico['evidencias']).slice(0, 20) : [],
    assinatura: typeof l.assinatura === 'string' ? l.assinatura : null,
    assinadoPor: str(l.assinado_por, 120),
    observacao: str(l.observacao, 4000),
    criadaEm: str(l.criada_em, 40),
    atualizadaEm: str(l.atualizada_em, 40),
    concluidaEm: strOuNull(l.concluida_em, 40),
    pendenteSincronia: false,
    sincronizadaEm: strOuNull(l.sincronizada_em, 40),
  };
}

export function solicitanteDaLinha(l: Linha): SolicitanteImportado | null {
  if (typeof l.id !== 'string' || typeof l.nome !== 'string') return null;
  return {
    id: l.id,
    nome: str(l.nome, 200),
    email: str(l.email, 254),
    departamento: str(l.departamento, 200),
    empresaId: strOuNull(l.empresa_id, 100),
    importadoEm: str(l.importado_em, 40),
  };
}

export function conversaDaLinha(l: Linha, mensagens: MensagemChat[]): Conversa | null {
  if (typeof l.id !== 'string' || typeof l.visitante !== 'string') return null;
  const origem = l.origem === 'central' || l.origem === 'widget' ? l.origem : 'portal';
  return {
    id: l.id,
    visitante: str(l.visitante, 200),
    ...(str(l.email, 254) ? { email: str(l.email, 254) } : {}),
    origem,
    estado:
      l.estado === 'em_atendimento' || l.estado === 'encerrada' ? l.estado : 'aguardando',
    tecnico: strOuNull(l.tecnico, 120),
    mensagens,
    criadaEm: str(l.criada_em, 40),
    atualizadaEm: str(l.atualizada_em, 40),
    ...(strOuNull(l.encerrada_em, 40) ? { encerradaEm: str(l.encerrada_em, 40) } : {}),
    ...(strOuNull(l.chamado_codigo, 40) ? { chamadoCodigo: str(l.chamado_codigo, 40) } : {}),
    ...(l.pedido_chamado === true ? { pedidoChamado: true } : {}),
  };
}

/** Chave local 'sem-empresa' ⇄ empresa_id '' no banco (PK não aceita null). */
export const empresaParaBanco = (chave: string): string =>
  chave === CHAVE_SEM_EMPRESA ? '' : chave;
export const empresaDoBanco = (empresaId: string): string =>
  empresaId === '' ? CHAVE_SEM_EMPRESA : empresaId;

// ---------------------------------------------------------------------------
// Mescla local × remoto (primeira migração sobe o local; depois o banco manda)
// ---------------------------------------------------------------------------

export interface ResultadoMescla<T> {
  dados: T;
  /** Há dado local que o banco ainda não tem: enviar na sequência. */
  enviar: boolean;
}

function colecao<T>(local: T[], remoto: T[] | undefined, tecnico: boolean): { valor: T[]; enviar: boolean } {
  if (remoto === undefined) return { valor: local, enviar: false };
  if (tecnico && remoto.length === 0 && local.length > 0) return { valor: local, enviar: true };
  return { valor: remoto, enviar: false };
}

export function mesclarOnda3(
  local: DadosOnda3,
  remoto: Partial<DadosOnda3>,
  papel: UsuarioSync['papel'],
): ResultadoMescla<DadosOnda3> {
  const tecnico = papel === 'tecnico';
  let enviar = false;
  const artigos = colecao(local.artigos, tecnico ? remoto.artigos : undefined, tecnico);
  const buscas = colecao(local.buscasSemResultado, tecnico ? remoto.buscasSemResultado : undefined, tecnico);
  enviar ||= artigos.enviar || buscas.enviar;
  // Avaliações: remoto manda; local que o banco não tem fica (e o dono sobe).
  let avaliacoes = local.avaliacoes;
  if (remoto.avaliacoes) {
    const idsRemotos = new Set(remoto.avaliacoes.map((a) => a.chamadoId));
    const soLocais = local.avaliacoes.filter((a) => a.chamadoId && !idsRemotos.has(a.chamadoId));
    avaliacoes = [...remoto.avaliacoes, ...soLocais];
    if (!tecnico && soLocais.length) enviar = true;
  }
  let tarefas = local.tarefasLoop;
  if (remoto.tarefasLoop) {
    if (tecnico && remoto.tarefasLoop.length === 0 && local.tarefasLoop.length > 0) {
      enviar = true;
    } else {
      const idsRemotos = new Set(remoto.tarefasLoop.map((t) => t.id));
      const soLocais = local.tarefasLoop.filter((t) => !idsRemotos.has(t.id));
      tarefas = [...remoto.tarefasLoop, ...soLocais];
      if (soLocais.length) enviar = true;
    }
  }
  return {
    dados: {
      ...local,
      artigos: artigos.valor,
      buscasSemResultado: juntarBuscas(buscas.valor),
      avaliacoes,
      tarefasLoop: tarefas,
    },
    enviar,
  };
}

export function mesclarOnda4(
  local: DadosOnda4,
  remoto: Partial<DadosOnda4>,
  papel: UsuarioSync['papel'],
): ResultadoMescla<DadosOnda4> {
  const tecnico = papel === 'tecnico';
  let enviar = false;
  const pegar = <T,>(l: T[], r: T[] | undefined): T[] => {
    const c = colecao(l, r, tecnico);
    enviar ||= c.enviar;
    return c.valor;
  };
  // Solicitante: status remoto (público + empresa dele) substitui o local
  // quando existe; CMDB/ordens/importados ele nem lê (RLS) — mantém local.
  const servicos = tecnico
    ? pegar(local.servicos, remoto.servicos)
    : remoto.servicos?.length
      ? remoto.servicos
      : local.servicos;
  const incidentes = tecnico
    ? pegar(local.incidentes, remoto.incidentes)
    : remoto.incidentes
      ? remoto.incidentes
      : local.incidentes;
  const historico = tecnico
    ? pegar(local.historico, remoto.historico)
    : remoto.historico
      ? remoto.historico
      : local.historico;
  return {
    dados: {
      ...local,
      servicos,
      incidentes,
      historico,
      itensCmdb: tecnico ? pegar(local.itensCmdb, remoto.itensCmdb) : local.itensCmdb,
      relacionamentos: tecnico
        ? pegar(local.relacionamentos, remoto.relacionamentos)
        : local.relacionamentos,
      vinculosCmdb: tecnico ? pegar(local.vinculosCmdb, remoto.vinculosCmdb) : local.vinculosCmdb,
      ordens: tecnico ? pegar(local.ordens, remoto.ordens) : local.ordens,
      solicitantes: tecnico ? pegar(local.solicitantes, remoto.solicitantes) : local.solicitantes,
    },
    enviar,
  };
}

export function mesclarOnda5(
  local: DadosOnda5,
  remoto: { assistenteDesligadoEm?: string[]; retencao?: DadosOnda5['retencao']; retencaoTocada?: boolean },
  papel: UsuarioSync['papel'],
): ResultadoMescla<DadosOnda5> {
  if (papel !== 'tecnico') return { dados: local, enviar: false };
  let enviar = false;
  let desligado = local.assistenteDesligadoEm;
  if (remoto.assistenteDesligadoEm) {
    if (remoto.assistenteDesligadoEm.length === 0 && local.assistenteDesligadoEm.length > 0)
      enviar = true;
    else desligado = remoto.assistenteDesligadoEm;
  }
  let retencao = local.retencao;
  if (remoto.retencao) {
    const localMexida =
      local.retencao.ativa || local.retencao.meses !== 24 || local.retencao.acao !== 'anonimizar';
    if (!remoto.retencaoTocada && localMexida) enviar = true;
    else retencao = remoto.retencao;
  }
  return { dados: { ...local, assistenteDesligadoEm: desligado, retencao }, enviar };
}

export function mesclarConversas(
  local: Conversa[],
  remoto: Conversa[] | undefined,
): ResultadoMescla<Conversa[]> {
  if (!remoto) return { dados: local, enviar: false };
  const idsRemotos = new Set(remoto.map((c) => c.id));
  const soLocais = local.filter((c) => !idsRemotos.has(c.id) && c.origem !== 'simulada');
  return { dados: [...remoto, ...soLocais], enviar: soLocais.length > 0 };
}

// ---------------------------------------------------------------------------
// Leitura do banco
// ---------------------------------------------------------------------------

export interface RemotoBackend {
  estado: EstadoBackend;
  onda3: Partial<DadosOnda3>;
  onda4: Partial<DadosOnda4>;
  onda5: { assistenteDesligadoEm?: string[]; retencao?: DadosOnda5['retencao']; retencaoTocada?: boolean };
  conversas?: Conversa[];
}

async function selecionar(tabela: string, colunas: string, ordem?: string): Promise<Linha[]> {
  if (!supabase) return [];
  const cliente = supabase;
  const { data, error } = await comTimeout((signal) => {
    let q = cliente.from(tabela).select(colunas).limit(1000).abortSignal(signal);
    if (ordem) q = q.order(ordem, { ascending: false });
    return q;
  }, 20_000);
  if (error) throw new Error(`Não foi possível carregar ${tabela} do banco.`);
  return linhas(data);
}

export async function carregarBackend(usuario: UsuarioSync): Promise<RemotoBackend> {
  const estado = await sondarBackend();
  const tecnico = usuario.papel === 'tecnico';
  const remoto: RemotoBackend = { estado, onda3: {}, onda4: {}, onda5: {} };
  if (!supabase) return remoto;

  if (estado.v12) {
    const [artigos, buscas, avaliacoes, tarefas] = await Promise.all([
      tecnico ? selecionar('artigos', '*', 'atualizado_em') : Promise.resolve([]),
      tecnico ? selecionar('buscas_sem_resultado', '*', 'ultima_em') : Promise.resolve([]),
      selecionar('avaliacoes_extra', '*, chamados(codigo, empresa_id)', 'criado_em'),
      selecionar('tarefas_loop', '*, chamados(codigo)', 'criada_em'),
    ]);
    if (tecnico) {
      remoto.onda3.artigos = artigos.flatMap((l) => artigoDaLinha(l) ?? []);
      remoto.onda3.buscasSemResultado = juntarBuscas(buscas.flatMap((l) => buscaDaLinha(l) ?? []));
    }
    remoto.onda3.avaliacoes = avaliacoes.flatMap((l) => avaliacaoDaLinha(l) ?? []);
    remoto.onda3.tarefasLoop = tarefas.flatMap((l) => tarefaDaLinha(l) ?? []);
  }

  if (estado.v13) {
    const [servicos, incidentes, historico, itens, rels, vinculos, ordens, solicitantes, conversas, mensagens] =
      await Promise.all([
        selecionar('status_servicos', '*'),
        selecionar('status_incidentes', '*', 'criado_em'),
        selecionar('status_historico', '*', 'em'),
        tecnico ? selecionar('cmdb_itens', '*') : Promise.resolve([]),
        tecnico ? selecionar('cmdb_relacionamentos', '*') : Promise.resolve([]),
        tecnico ? selecionar('cmdb_vinculos', '*') : Promise.resolve([]),
        tecnico ? selecionar('ordens_servico', '*', 'criada_em') : Promise.resolve([]),
        tecnico ? selecionar('solicitantes_importados', '*', 'importado_em') : Promise.resolve([]),
        selecionar('conversas_chat', '*', 'atualizada_em'),
        selecionar('mensagens_chat', '*', 'em'),
      ]);
    remoto.onda4.servicos = servicos.flatMap((l) => servicoDaLinha(l) ?? []);
    remoto.onda4.incidentes = incidentes.flatMap((l) => incidenteDaLinha(l) ?? []);
    remoto.onda4.historico = historico.flatMap((l) => historicoDaLinha(l) ?? []);
    if (tecnico) {
      remoto.onda4.itensCmdb = itens.flatMap((l) => itemCmdbDaLinha(l) ?? []);
      remoto.onda4.relacionamentos = rels.flatMap((l): Relacionamento[] =>
        typeof l.id === 'string' && typeof l.de_id === 'string' && typeof l.para_id === 'string'
          ? [{ id: l.id, deId: l.de_id, paraId: l.para_id, tipo: (['depende_de', 'roda_em', 'conectado_a'] as const).includes(l.tipo as Relacionamento['tipo']) ? (l.tipo as Relacionamento['tipo']) : 'conectado_a' }]
          : [],
      );
      remoto.onda4.vinculosCmdb = vinculos.flatMap((l): VinculoCmdb[] =>
        typeof l.id === 'string' && typeof l.item_id === 'string' && typeof l.codigo === 'string'
          ? [{ id: l.id, itemId: l.item_id, tipo: l.tipo === 'problema' || l.tipo === 'mudanca' ? l.tipo : 'chamado', codigo: l.codigo }]
          : [],
      );
      remoto.onda4.ordens = ordens.flatMap((l) => ordemDaLinha(l) ?? []);
      remoto.onda4.solicitantes = solicitantes.flatMap((l) => solicitanteDaLinha(l) ?? []);
    }
    const porConversa = new Map<string, MensagemChat[]>();
    for (const l of mensagens) {
      if (typeof l.id !== 'string' || typeof l.conversa_id !== 'string') continue;
      const lista = porConversa.get(l.conversa_id) ?? [];
      lista.push({
        id: l.id,
        autor: l.autor === 'tecnico' || l.autor === 'sistema' ? l.autor : 'visitante',
        nome: str(l.nome, 200),
        texto: str(l.texto, 20_000),
        em: str(l.em, 40),
      });
      porConversa.set(l.conversa_id, lista);
    }
    remoto.conversas = conversas.flatMap(
      (l) => conversaDaLinha(l, porConversa.get(String(l.id)) ?? []) ?? [],
    );
  }

  if (estado.v14 && tecnico) {
    const [governanca, retencao] = await Promise.all([
      selecionar('governanca_assistente', '*'),
      selecionar('politica_retencao', '*'),
    ]);
    remoto.onda5.assistenteDesligadoEm = governanca
      .filter((l) => l.ligado === false && typeof l.empresa_id === 'string')
      .map((l) => empresaDoBanco(l.empresa_id as string));
    const r = retencao[0];
    if (r) {
      remoto.onda5.retencao = {
        ativa: r.ativa === true,
        meses: Math.min(240, Math.max(1, Math.floor(numOuNull(r.meses) ?? 24))),
        acao: r.acao === 'arquivar' ? 'arquivar' : 'anonimizar',
      };
      remoto.onda5.retencaoTocada = typeof r.atualizado_por === 'string' && r.atualizado_por !== '';
    }
  }
  return remoto;
}

/** Status público (sem login) para a página #/status refletir o banco. */
export async function carregarStatusPublico(): Promise<Partial<DadosOnda4> | null> {
  if (!supabase) return null;
  try {
    const [servicos, incidentes, historico] = await Promise.all([
      selecionar('status_servicos', '*'),
      selecionar('status_incidentes', '*', 'criado_em'),
      selecionar('status_historico', '*', 'em'),
    ]);
    const svc = servicos.flatMap((l) => servicoDaLinha(l) ?? []).filter((s) => s.empresaId === null);
    if (!svc.length) return null;
    return {
      servicos: svc,
      incidentes: incidentes.flatMap((l) => incidenteDaLinha(l) ?? []).filter((i) => i.empresaId === null),
      historico: historico.flatMap((l) => historicoDaLinha(l) ?? []),
    };
  } catch {
    return null; // tabela ainda não existe: página segue local, com selo honesto
  }
}

/** Busca pública sem resultado de quem está logado: registra no banco (RPC). */
export async function registrarBuscaPublicaNoBanco(termo: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return false;
    const { error } = await comTimeout(
      (signal) =>
        supabase!.rpc('registrar_busca_sem_resultado', { p_termo: termo, p_origem: 'publica' }).abortSignal(signal),
      10_000,
    );
    return !error;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Escrita no banco
// ---------------------------------------------------------------------------

export interface ResultadoEnvio {
  /** Avisos honestos (ex.: registro que a RLS não deixou subir). */
  avisos: string[];
  /** Artigo local (id de fábrica/rascunho) → id uuid no banco. */
  artigosRemapeados: Map<string, string>;
}

const novoResultado = (): ResultadoEnvio => ({ avisos: [], artigosRemapeados: new Map() });

/** Upsert em lote com queda para linha a linha: uma linha ruim não derruba o resto. */
async function upsertLote(
  tabela: string,
  registros: Linha[],
  onConflict: string,
  resultado: ResultadoEnvio,
  rotulo: string,
  ignoreDuplicates = false,
): Promise<void> {
  if (!supabase || !registros.length) return;
  const cliente = supabase;
  let falhas = 0;
  for (let i = 0; i < registros.length; i += 100) {
    const lote = registros.slice(i, i + 100);
    const { error } = await comTimeout(
      (signal) =>
        cliente.from(tabela).upsert(lote, { onConflict, ignoreDuplicates }).abortSignal(signal),
      30_000,
    ).catch(() => ({ error: new Error('timeout') }));
    if (!error) continue;
    for (const registro of lote) {
      const r = await comTimeout(
        (signal) =>
          cliente.from(tabela).upsert(registro, { onConflict, ignoreDuplicates }).abortSignal(signal),
        20_000,
      ).catch(() => ({ error: new Error('timeout') }));
      if (r.error) falhas++;
    }
  }
  if (falhas)
    resultado.avisos.push(
      `${falhas} registro(s) de ${rotulo} não subiram para o banco (ficaram neste navegador).`,
    );
}

/** Apaga no banco o que o técnico removeu no app (coleções da equipe). */
async function apagarRemovidos(
  tabela: string,
  idsLocais: Set<string>,
  resultado: ResultadoEnvio,
  rotulo: string,
): Promise<void> {
  if (!supabase) return;
  try {
    const remotos = await selecionar(tabela, 'id');
    const apagar = remotos
      .map((l) => l.id)
      .filter((id): id is string => typeof id === 'string' && !idsLocais.has(id));
    for (let i = 0; i < apagar.length; i += 100) {
      const { error } = await comTimeout(
        (signal) =>
          supabase!.from(tabela).delete().in('id', apagar.slice(i, i + 100)).abortSignal(signal),
        20_000,
      );
      if (error) throw error;
    }
  } catch {
    resultado.avisos.push(`Não foi possível apagar no banco itens removidos de ${rotulo}.`);
  }
}

async function enviarOnda3(
  dados: DadosOnda3,
  usuario: UsuarioSync,
  resultado: ResultadoEnvio,
): Promise<void> {
  if (!supabase) return;
  const cliente = supabase;
  if (usuario.papel === 'tecnico') {
    // Artigos: id uuid sobe direto; id local casa pelo título com a linha do
    // banco ou nasce como linha nova (e o app troca o id pelo uuid).
    if (dados.artigos.length) {
      const existentes = await selecionar('artigos', 'id, titulo');
      const porTitulo = new Map(
        existentes.map((l) => [String(l.titulo).trim().toLowerCase(), String(l.id)]),
      );
      // Banco sem nenhum artigo e edição de artigo de fábrica: semeia a base
      // de fábrica primeiro, senão listarArtigos passaria a mostrar só o
      // artigo editado e a base "sumiria" para todo mundo.
      const editaFabrica = dados.artigos.some(
        (a) => !ehUuid(a.id) && ARTIGOS.some((f) => f.id === a.id),
      );
      if (existentes.length === 0 && editaFabrica) {
        const validade = validadePadrao();
        await upsertLote(
          'artigos',
          ARTIGOS.map((f) => ({
            titulo: f.titulo,
            categoria: f.categoria,
            conteudo: f.conteudo,
            palavras_chave: f.palavrasChave,
            dono: 'Equipe de suporte',
            validade_em: validade,
            estado: 'publicado',
            empresa_id: null,
            publico: true,
          })),
          'id',
          resultado,
          'base de conhecimento',
        );
        for (const l of await selecionar('artigos', 'id, titulo'))
          porTitulo.set(String(l.titulo).trim().toLowerCase(), String(l.id));
      }
      const registros: Linha[] = [];
      for (const a of dados.artigos) {
        const idBanco = ehUuid(a.id) ? a.id : porTitulo.get(a.titulo.trim().toLowerCase());
        if (idBanco) {
          if (idBanco !== a.id) resultado.artigosRemapeados.set(a.id, idBanco);
          registros.push({ id: idBanco, ...linhaDoArtigo(a) });
        } else {
          const { data, error } = await comTimeout(
            (signal) => cliente.from('artigos').insert(linhaDoArtigo(a)).select('id').abortSignal(signal).single(),
            20_000,
          ).catch(() => ({ data: null, error: new Error('timeout') }));
          if (error || !data)
            resultado.avisos.push(`O artigo “${a.titulo}” não subiu para o banco (ficou neste navegador).`);
          else resultado.artigosRemapeados.set(a.id, (data as Linha).id as string);
        }
      }
      await upsertLote('artigos', registros, 'id', resultado, 'base de conhecimento');
    }
    await upsertLote(
      'buscas_sem_resultado',
      juntarBuscas(dados.buscasSemResultado).map((b) => ({
        termo: b.termo,
        origem: b.origem,
        vezes: b.vezes,
        ultima_em: b.ultimaEm,
      })),
      'termo,origem',
      resultado,
      'buscas sem resultado',
    );
    await upsertLote(
      'tarefas_loop',
      dados.tarefasLoop
        .filter((t) => ehUuid(t.chamadoId))
        .map((t) => ({
          id: t.id,
          chamado_id: t.chamadoId,
          responsavel: t.responsavel,
          prazo_em: t.prazoEm,
          motivo: t.motivo,
          estado: t.estado,
          criada_em: t.criadaEm,
          concluida_em: t.concluidaEm,
        })),
      'id',
      resultado,
      'tarefas de fechamento de loop',
    );
    return;
  }
  // Solicitante: só o que é dele (avaliação própria + tarefa que ele disparou).
  await upsertLote(
    'avaliacoes_extra',
    dados.avaliacoes
      .filter((a) => ehUuid(a.chamadoId) && (a.nps !== null || a.ces !== null))
      .map((a) => ({
        chamado_id: a.chamadoId,
        nps: a.nps,
        ces: a.ces,
        comentario: a.comentario.slice(0, 2000),
      })),
    'chamado_id',
    resultado,
    'avaliações NPS/CES',
  );
  await upsertLote(
    'tarefas_loop',
    dados.tarefasLoop
      .filter((t) => ehUuid(t.chamadoId) && t.estado === 'aberta')
      .map((t) => ({
        id: t.id,
        chamado_id: t.chamadoId,
        responsavel: t.responsavel,
        prazo_em: t.prazoEm,
        motivo: t.motivo,
        estado: 'aberta',
        criada_em: t.criadaEm,
        concluida_em: null,
      })),
    'id',
    resultado,
    'tarefas de fechamento de loop',
    true, // já existe no banco: concluir é da equipe, não sobrescreve
  );
}

async function enviarOnda4(
  dados: DadosOnda4,
  usuario: UsuarioSync,
  resultado: ResultadoEnvio,
): Promise<void> {
  if (usuario.papel !== 'tecnico') return; // solicitante só lê status (RLS)
  await upsertLote(
    'status_servicos',
    dados.servicos.map((s) => ({
      id: s.id,
      nome: s.nome,
      descricao: s.descricao,
      estado: s.estado,
      empresa_id: s.empresaId,
      atualizado_em: s.atualizadoEm || new Date().toISOString(),
      atualizado_por: s.atualizadoPor,
    })),
    'id',
    resultado,
    'página de status',
  );
  await upsertLote(
    'status_incidentes',
    dados.incidentes.map((i) => ({
      id: i.id,
      titulo: i.titulo,
      mensagem: i.mensagem,
      estado: i.estado,
      maior: i.maior,
      servico_ids: i.servicoIds,
      vinculo_codigo: i.vinculoCodigo,
      empresa_id: i.empresaId,
      criado_em: i.criadoEm,
      atualizado_em: i.atualizadoEm,
      resolvido_em: i.resolvidoEm,
      atualizado_por: i.atualizadoPor,
    })),
    'id',
    resultado,
    'incidentes de status',
  );
  await upsertLote(
    'status_historico',
    dados.historico.map((h) => ({
      id: h.id,
      servico_id: h.servicoId,
      servico_nome: h.servicoNome,
      de: h.de,
      para: h.para,
      motivo: h.motivo,
      em: h.em,
      por: h.por,
    })),
    'id',
    resultado,
    'histórico de status',
  );
  await upsertLote(
    'cmdb_itens',
    dados.itensCmdb.map((i) => ({
      id: i.id,
      nome: i.nome,
      tipo: i.tipo,
      descricao: i.descricao,
      responsavel: i.responsavel,
      criticidade: i.criticidade,
      empresa_id: i.empresaId,
      ativo_id: i.ativoId,
    })),
    'id',
    resultado,
    'CMDB',
  );
  await upsertLote(
    'cmdb_relacionamentos',
    dados.relacionamentos.map((r) => ({ id: r.id, de_id: r.deId, para_id: r.paraId, tipo: r.tipo })),
    'id',
    resultado,
    'relacionamentos do CMDB',
  );
  await upsertLote(
    'cmdb_vinculos',
    dados.vinculosCmdb.map((v) => ({ id: v.id, item_id: v.itemId, tipo: v.tipo, codigo: v.codigo })),
    'id',
    resultado,
    'vínculos do CMDB',
  );
  await upsertLote(
    'ordens_servico',
    dados.ordens.map((o) => ({
      id: o.id,
      codigo: o.codigo,
      chamado_id: o.chamadoId,
      chamado_codigo: o.chamadoCodigo,
      titulo: o.titulo,
      tecnico: o.tecnico,
      local: o.local,
      agendada_para: o.agendadaPara,
      estado: o.estado,
      checklist: o.checklist,
      evidencias: o.evidencias,
      assinatura: o.assinatura,
      assinado_por: o.assinadoPor,
      observacao: o.observacao,
      criada_em: o.criadaEm,
      atualizada_em: o.atualizadaEm,
      concluida_em: o.concluidaEm,
      sincronizada_em: new Date().toISOString(),
    })),
    'id',
    resultado,
    'ordens de serviço',
  );
  await upsertLote(
    'solicitantes_importados',
    dados.solicitantes.map((s) => ({
      id: s.id,
      nome: s.nome,
      email: s.email,
      departamento: s.departamento,
      empresa_id: s.empresaId,
      importado_em: s.importadoEm,
    })),
    'id',
    resultado,
    'solicitantes importados',
  );
  // Remoções do app refletem no banco (só coleções da equipe).
  await apagarRemovidos('cmdb_relacionamentos', new Set(dados.relacionamentos.map((r) => r.id)), resultado, 'relacionamentos do CMDB');
  await apagarRemovidos('cmdb_vinculos', new Set(dados.vinculosCmdb.map((v) => v.id)), resultado, 'vínculos do CMDB');
  await apagarRemovidos('cmdb_itens', new Set(dados.itensCmdb.map((i) => i.id)), resultado, 'CMDB');
  await apagarRemovidos('status_historico', new Set(dados.historico.map((h) => h.id)), resultado, 'histórico de status');
  await apagarRemovidos('status_incidentes', new Set(dados.incidentes.map((i) => i.id)), resultado, 'incidentes de status');
  await apagarRemovidos('status_servicos', new Set(dados.servicos.map((s) => s.id)), resultado, 'página de status');
  await apagarRemovidos('ordens_servico', new Set(dados.ordens.map((o) => o.id)), resultado, 'ordens de serviço');
  await apagarRemovidos('solicitantes_importados', new Set(dados.solicitantes.map((s) => s.id)), resultado, 'solicitantes importados');
}

async function enviarOnda5(
  dados: DadosOnda5,
  usuario: UsuarioSync,
  resultado: ResultadoEnvio,
): Promise<void> {
  if (usuario.papel !== 'tecnico') return;
  const existentes = await selecionar('governanca_assistente', 'empresa_id');
  const empresas = new Set<string>([
    ...existentes.map((l) => String(l.empresa_id)),
    ...dados.assistenteDesligadoEm.map(empresaParaBanco),
  ]);
  await upsertLote(
    'governanca_assistente',
    [...empresas].map((empresaId) => ({
      empresa_id: empresaId,
      ligado: !dados.assistenteDesligadoEm.includes(empresaDoBanco(empresaId)),
      atualizado_em: new Date().toISOString(),
      atualizado_por: usuario.id,
    })),
    'empresa_id',
    resultado,
    'governança do assistente',
  );
  await upsertLote(
    'politica_retencao',
    [
      {
        id: 1,
        ativa: dados.retencao.ativa,
        meses: dados.retencao.meses,
        acao: dados.retencao.acao,
        atualizado_em: new Date().toISOString(),
        atualizado_por: usuario.id,
      },
    ],
    'id',
    resultado,
    'política de retenção',
  );
}

async function enviarConversas(
  conversas: Conversa[],
  usuario: UsuarioSync,
  resultado: ResultadoEnvio,
): Promise<void> {
  if (!supabase) return;
  const reais = conversas.filter((c) => c.origem !== 'simulada');
  if (!reais.length) return;
  const existentes = new Set((await selecionar('conversas_chat', 'id')).map((l) => String(l.id)));
  const subiveis: Conversa[] = [];
  let retidas = 0;
  for (const c of reais) {
    // Nova conversa só nasce no banco em nome de quem está logado (RLS);
    // conversa local de outra pessoa (pré-v13) fica local, com aviso.
    if (existentes.has(c.id) || c.visitante.trim().toLowerCase() === usuario.nome.trim().toLowerCase())
      subiveis.push(c);
    else retidas++;
  }
  if (retidas)
    resultado.avisos.push(
      `${retidas} conversa(s) antiga(s) deste navegador não subiram para o banco (são de outra pessoa).`,
    );
  // Lotes separados: misturar linhas com/sem visitante_id faria o PostgREST
  // preencher null nas existentes e apagar o dono da conversa.
  const linhaConversa = (c: Conversa, comDono: boolean): Linha => ({
    id: c.id,
    visitante: c.visitante,
    email: c.email ?? '',
    origem: c.origem,
    estado: c.estado,
    tecnico: c.tecnico,
    ...(comDono ? { visitante_id: usuario.id } : {}),
    chamado_codigo: c.chamadoCodigo ?? null,
    pedido_chamado: Boolean(c.pedidoChamado),
    criada_em: c.criadaEm,
    atualizada_em: c.atualizadaEm,
    encerrada_em: c.encerradaEm ?? null,
  });
  await upsertLote(
    'conversas_chat',
    subiveis.filter((c) => existentes.has(c.id)).map((c) => linhaConversa(c, false)),
    'id',
    resultado,
    'chat',
  );
  await upsertLote(
    'conversas_chat',
    subiveis.filter((c) => !existentes.has(c.id)).map((c) => linhaConversa(c, true)),
    'id',
    resultado,
    'chat',
  );
  const autoresPermitidos =
    usuario.papel === 'tecnico' ? ['tecnico', 'sistema'] : ['visitante', 'sistema'];
  await upsertLote(
    'mensagens_chat',
    subiveis.flatMap((c) =>
      c.mensagens
        .filter((m) => !m.simulada && autoresPermitidos.includes(m.autor))
        .map((m) => ({
          id: m.id,
          conversa_id: c.id,
          autor: m.autor,
          nome: m.nome,
          texto: m.texto.slice(0, 20_000),
          em: m.em,
        })),
    ),
    'id',
    resultado,
    'mensagens do chat',
    true, // mensagem é imutável: já existe = mantém a do banco
  );
}

export type ParteSincronizavel = 'onda3' | 'onda4' | 'onda5' | 'conversas';

/** Envia uma parte para o banco. Sem tabela (v12–v14 pendente): não envia nada. */
export async function enviarParteBackend(
  parte: ParteSincronizavel,
  valor: DadosOnda3 | DadosOnda4 | DadosOnda5 | Conversa[],
  usuario: UsuarioSync,
): Promise<ResultadoEnvio & { estado: EstadoBackend }> {
  const estado = await sondarBackend();
  const resultado = novoResultado();
  if (!supabase) return { ...resultado, estado };
  // Auditor é somente leitura também na sincronização (v15): sem isto, o
  // espelho local dele tentava apagar coleções do banco por diferença.
  if (!podeEnviarParte(usuario, parte)) return { ...resultado, estado };
  if (parte === 'onda3' && estado.v12) await enviarOnda3(valor as DadosOnda3, usuario, resultado);
  else if (parte === 'onda4' && estado.v13) await enviarOnda4(valor as DadosOnda4, usuario, resultado);
  else if (parte === 'onda5' && estado.v14) await enviarOnda5(valor as DadosOnda5, usuario, resultado);
  else if (parte === 'conversas' && estado.v13)
    await enviarConversas(valor as Conversa[], usuario, resultado);
  return { ...resultado, estado };
}
