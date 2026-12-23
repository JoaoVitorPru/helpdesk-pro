// Aprovação em etapas: pedidos de compra ou de acesso só avançam depois que
// todas as etapas aprovam. Uma recusa encerra o fluxo. Puro.

import type { Chamado, Status } from './domain';
import type { Servico } from './catalogo';

export type TipoAprovacao = 'compra' | 'acesso';
export type EstadoEtapa = 'pendente' | 'aprovada' | 'recusada';
export type EstadoAprovacao = 'pendente' | 'aprovada' | 'recusada';

export interface EtapaAprovacao {
  /** Quem precisa aprovar (papel, ex.: "Gestor do departamento"). */
  nome: string;
  estado: EstadoEtapa;
  por?: string;
  em?: string;
  comentario?: string;
}

export interface Aprovacao {
  chamadoCodigo: string;
  tipo: TipoAprovacao;
  etapas: EtapaAprovacao[];
  criadaEm: string;
  /** "catálogo" (automática) ou o nome de quem marcou. */
  origem: string;
  /** Quem pediu (segregação: não aprova o próprio pedido). */
  solicitante?: string;
  solicitanteId?: string | null;
}

export const ROTULO_TIPO_APROVACAO: Record<TipoAprovacao, string> = {
  compra: 'Compra',
  acesso: 'Acesso',
};

/** Etapas de cada tipo, na ordem em que acontecem. */
export const ETAPAS_POR_TIPO: Record<TipoAprovacao, string[]> = {
  compra: ['Gestor do departamento', 'Financeiro'],
  acesso: ['Dono do sistema ou da pasta'],
};

/** Serviços do catálogo padrão que exigem aprovação (catálogos salvos antes da 5.0 não têm o campo). */
const APROVACAO_SERVICO_PADRAO: Record<string, TipoAprovacao> = {
  'sv-acesso': 'acesso',
  'sv-equipamento': 'compra',
};

export function tipoAprovacaoDoServico(servico: Pick<Servico, 'id'> & { aprovacao?: TipoAprovacao | null }): TipoAprovacao | null {
  if (servico.aprovacao !== undefined) return servico.aprovacao;
  return Object.hasOwn(APROVACAO_SERVICO_PADRAO, servico.id) ? APROVACAO_SERVICO_PADRAO[servico.id] : null;
}

export function criarAprovacao(chamadoCodigo: string, tipo: TipoAprovacao, origem: string, agora: Date = new Date(), solicitante?: { nome: string; id?: string | null }): Aprovacao {
  return {
    chamadoCodigo,
    tipo,
    etapas: (Object.hasOwn(ETAPAS_POR_TIPO, tipo) ? ETAPAS_POR_TIPO[tipo] : []).map((nome) => ({ nome, estado: 'pendente' })),
    criadaEm: agora.toISOString(),
    origem,
    ...(solicitante ? { solicitante: solicitante.nome, solicitanteId: solicitante.id ?? null } : {}),
  };
}

export function estadoAprovacao(a: Pick<Aprovacao, 'etapas'>): EstadoAprovacao {
  if (!Array.isArray(a.etapas) || a.etapas.length === 0) return 'pendente';
  if (a.etapas.some((e) => e.estado === 'recusada')) return 'recusada';
  if (a.etapas.every((e) => e.estado === 'aprovada')) return 'aprovada';
  return 'pendente';
}

/** Índice da etapa que aguarda decisão agora (−1 se não há). */
export function etapaAtual(a: Pick<Aprovacao, 'etapas'>): number {
  if (estadoAprovacao(a) !== 'pendente') return -1;
  return a.etapas.findIndex((e) => e.estado === 'pendente');
}

export type ResultadoDecisao = { ok: true; aprovacao: Aprovacao; descricao: string } | { ok: false; erro: string };

/** Aprova ou recusa a etapa atual. Recusa exige comentário (o solicitante precisa saber o porquê). */
export function decidirEtapa(
  a: Aprovacao,
  decisao: 'aprovada' | 'recusada',
  por: string,
  comentario: string,
  agora: Date = new Date(),
  porId?: string | null,
): ResultadoDecisao {
  // Segregação de funções: quem pediu não aprova o próprio pedido.
  const ehSolicitante = porId && a.solicitanteId ? porId === a.solicitanteId : a.solicitante === por;
  if (ehSolicitante) return { ok: false, erro: 'Quem pediu não pode aprovar o próprio pedido (segregação de funções). Outra pessoa precisa decidir.' };
  const i = etapaAtual(a);
  if (i < 0) return { ok: false, erro: 'Esta aprovação já foi concluída.' };
  const texto = comentario.trim();
  if (decisao === 'recusada' && texto.length < 3) return { ok: false, erro: 'Para recusar, explique o motivo no comentário.' };
  const etapas = a.etapas.map((e, j) => (j === i ? { ...e, estado: decisao, por, em: agora.toISOString(), comentario: texto || undefined } : e));
  const nova = { ...a, etapas };
  const etapa = a.etapas[i]!;
  const verbo = decisao === 'aprovada' ? 'aprovada' : 'recusada';
  const final = estadoAprovacao(nova);
  const sufixo =
    final === 'aprovada' ? ' — aprovação concluída, o chamado pode seguir' : final === 'recusada' ? ' — pedido recusado' : '';
  return {
    ok: true,
    aprovacao: nova,
    descricao: `Etapa “${etapa.nome}” ${verbo} por ${por}${texto ? `: “${texto}”` : ''}${sufixo}`,
  };
}

export function aprovacaoDoChamado(aprovacoes: Aprovacao[], codigo: string): Aprovacao | null {
  return aprovacoes.find((a) => a.chamadoCodigo === codigo) ?? null;
}

const STATUS_QUE_AVANCAM: Status[] = ['em_atendimento', 'resolvido'];

/**
 * Bloqueio de avanço: com aprovação pendente ou recusada, o chamado não pode
 * entrar em atendimento nem ser resolvido (fechar continua permitido).
 * Retorna o motivo do bloqueio ou null.
 */
export function bloqueioPorAprovacao(a: Aprovacao | null, de: Status, para: Status): string | null {
  if (!a || de === para || !STATUS_QUE_AVANCAM.includes(para)) return null;
  const estado = estadoAprovacao(a);
  if (estado === 'aprovada') return null;
  if (estado === 'recusada') return 'O pedido foi recusado na aprovação; ele só pode ser fechado.';
  const i = etapaAtual(a);
  return `Aguardando aprovação (${a.etapas[i]?.nome ?? 'etapa pendente'}). O chamado só avança depois de aprovado.`;
}

/** Status que, com a aprovação atual, ficam bloqueados para um chamado. */
export function statusBloqueados(a: Aprovacao | null, chamado: Pick<Chamado, 'status'>): Status[] {
  return STATUS_QUE_AVANCAM.filter((s) => bloqueioPorAprovacao(a, chamado.status, s) !== null);
}

/** Frase curta do estado, na linguagem de quem pediu. */
export function resumoAprovacao(a: Aprovacao): string {
  const estado = estadoAprovacao(a);
  if (estado === 'aprovada') return 'Aprovado — o atendimento pode seguir.';
  if (estado === 'recusada') {
    const r = a.etapas.find((e) => e.estado === 'recusada');
    return `Recusado por ${r?.por ?? 'aprovador'} (${r?.nome ?? ''})${r?.comentario ? `: “${r.comentario}”` : ''}.`;
  }
  const i = etapaAtual(a);
  return `Aguardando aprovação: etapa ${i + 1} de ${a.etapas.length} (${a.etapas[i]?.nome}).`;
}

/** Aprovações aguardando decisão, mais antigas primeiro. */
export function pendentesDeAprovacao(aprovacoes: Aprovacao[]): Aprovacao[] {
  return aprovacoes.filter((a) => estadoAprovacao(a) === 'pendente').sort((x, y) => x.criadaEm.localeCompare(y.criadaEm));
}
