// Equipes e filas por departamento de TI (Suporte N1, Infraestrutura, Sistemas).
// Cada chamado pertence a uma equipe: a atribuída explicitamente (com histórico
// de transferências) ou, sem atribuição, a equipe padrão da categoria. Puro.

import { estadoSla, type Categoria, type Chamado } from './domain';

export interface Equipe {
  id: string;
  nome: string;
  descricao: string;
  /** Categorias que caem nesta fila por padrão. */
  categorias: Categoria[];
  /** Técnicos que fazem parte da equipe. */
  membros: string[];
}

export interface TransferenciaEquipe {
  /** null = estava na fila padrão da categoria. */
  de: string | null;
  para: string;
  por: string;
  em: string; // ISO
  motivo: string;
}

/** Atribuição explícita de um chamado a uma equipe, com o histórico de transferências. */
export interface AtribuicaoEquipe {
  chamadoId: string;
  equipeId: string;
  historico: TransferenciaEquipe[];
}

export const ID_EQUIPE_PADRAO = 'eq-n1';

export const EQUIPES_PADRAO: Equipe[] = [
  {
    id: 'eq-n1',
    nome: 'Suporte N1',
    descricao: 'Primeiro atendimento: Windows, Office, impressoras, senhas e dúvidas.',
    categorias: ['Windows', 'Microsoft 365', 'Impressora', 'Telefonia', 'Outro'],
    membros: ['Alex Ribeiro', 'Beatriz Santos'],
  },
  {
    id: 'eq-infra',
    nome: 'Infraestrutura',
    descricao: 'Rede, servidores, backup, hardware e segurança.',
    categorias: ['Rede', 'Hardware', 'Backup', 'Segurança'],
    membros: ['Rafael Almeida'],
  },
  {
    id: 'eq-sistemas',
    nome: 'Sistemas',
    descricao: 'Sistemas internos, ERP, Active Directory e acessos.',
    categorias: ['Sistemas', 'Active Directory'],
    membros: ['Marina Costa'],
  },
];

/** Equipe padrão de uma categoria (a primeira que a declara; senão, a primeira equipe). */
export function equipePorCategoria(equipes: Equipe[], categoria: Categoria): Equipe | null {
  return equipes.find((e) => e.categorias.includes(categoria)) ?? equipes.find((e) => e.id === ID_EQUIPE_PADRAO) ?? equipes[0] ?? null;
}

/** Equipe de um chamado: atribuição explícita válida, senão a padrão da categoria. */
export function equipeDoChamado(chamado: Pick<Chamado, 'id' | 'categoria'>, equipes: Equipe[], atribuicoes: AtribuicaoEquipe[]): Equipe | null {
  const a = atribuicoes.find((x) => x.chamadoId === chamado.id);
  const explicita = a ? equipes.find((e) => e.id === a.equipeId) : undefined;
  return explicita ?? equipePorCategoria(equipes, chamado.categoria);
}

/** Chamados da fila de uma equipe (null = todas). */
export function filaDaEquipe<T extends Pick<Chamado, 'id' | 'categoria'>>(
  chamados: T[],
  equipeId: string | null,
  equipes: Equipe[],
  atribuicoes: AtribuicaoEquipe[],
): T[] {
  if (!equipeId) return chamados;
  return chamados.filter((c) => equipeDoChamado(c, equipes, atribuicoes)?.id === equipeId);
}

export type ResultadoTransferencia =
  | { ok: true; atribuicoes: AtribuicaoEquipe[]; transferencia: TransferenciaEquipe; descricao: string }
  | { ok: false; erro: string };

/** Transfere (ou atribui pela primeira vez) um chamado para outra equipe, registrando o motivo. */
export function transferirChamado(
  chamado: Pick<Chamado, 'id' | 'categoria' | 'codigo'>,
  paraId: string,
  por: string,
  motivo: string,
  equipes: Equipe[],
  atribuicoes: AtribuicaoEquipe[],
  agora: Date = new Date(),
): ResultadoTransferencia {
  const para = equipes.find((e) => e.id === paraId);
  if (!para) return { ok: false, erro: 'Equipe de destino não encontrada.' };
  const atual = equipeDoChamado(chamado, equipes, atribuicoes);
  if (atual?.id === paraId) return { ok: false, erro: `O chamado já está na fila de ${para.nome}.` };
  const motivoLimpo = motivo.trim();
  if (atual && motivoLimpo.length < 3) return { ok: false, erro: 'Explique em poucas palavras o motivo da transferência.' };
  const existente = atribuicoes.find((x) => x.chamadoId === chamado.id);
  const transferencia: TransferenciaEquipe = {
    de: atual?.id ?? null,
    para: paraId,
    por,
    em: agora.toISOString(),
    motivo: motivoLimpo,
  };
  const nova: AtribuicaoEquipe = {
    chamadoId: chamado.id,
    equipeId: paraId,
    historico: [...(existente?.historico ?? []), transferencia],
  };
  const lista = existente ? atribuicoes.map((x) => (x.chamadoId === chamado.id ? nova : x)) : [...atribuicoes, nova];
  const descricao = atual
    ? `Transferido de ${atual.nome} para ${para.nome} por ${por}${motivoLimpo ? ` — ${motivoLimpo}` : ''}`
    : `Atribuído à equipe ${para.nome} por ${por}`;
  return { ok: true, atribuicoes: lista, transferencia, descricao };
}

export interface CargaTecnico {
  tecnico: string;
  abertos: number;
  vencidos: number;
}

export interface CargaEquipe {
  equipe: Equipe;
  /** Ativos (aberto + em atendimento + aguardando solicitante). O nome
   *  histórico é `abertos`, mas o rótulo na tela é "Ativos". */
  abertos: number;
  /** Dos ativos, quantos aguardam o solicitante (relógio pausado). */
  aguardando: number;
  /** Ativos ainda sem técnico. */
  semTecnico: number;
  /** Ativos com SLA vencido. */
  vencidos: number;
  porTecnico: CargaTecnico[];
}

const ehAtivo = (c: Pick<Chamado, 'status'>) => c.status === 'aberto' || c.status === 'em_atendimento' || c.status === 'aguardando_solicitante';

/** Carga de cada equipe: ativos, vencidos, sem técnico e distribuição por técnico (membros sempre aparecem). */
export function cargaPorEquipe(chamados: Chamado[], equipes: Equipe[], atribuicoes: AtribuicaoEquipe[], agora: Date = new Date()): CargaEquipe[] {
  return equipes.map((equipe) => {
    const ativos = filaDaEquipe(chamados, equipe.id, equipes, atribuicoes).filter(ehAtivo);
    const mapa = new Map<string, CargaTecnico>();
    for (const m of equipe.membros) mapa.set(m, { tecnico: m, abertos: 0, vencidos: 0 });
    let vencidos = 0;
    let semTecnico = 0;
    for (const c of ativos) {
      const venceu = estadoSla(c, agora) === 'vencido';
      if (venceu) vencidos++;
      if (!c.tecnico) {
        semTecnico++;
        continue;
      }
      const t = mapa.get(c.tecnico) ?? { tecnico: c.tecnico, abertos: 0, vencidos: 0 };
      t.abertos++;
      if (venceu) t.vencidos++;
      mapa.set(c.tecnico, t);
    }
    const porTecnico = [...mapa.values()].sort((a, b) => b.abertos - a.abertos || a.tecnico.localeCompare(b.tecnico));
    const aguardando = ativos.filter((c) => c.status === 'aguardando_solicitante').length;
    return { equipe, abertos: ativos.length, aguardando, semTecnico, vencidos, porTecnico };
  });
}

export function validarEquipe(e: Pick<Equipe, 'id' | 'nome'>, existentes: Equipe[]): string | null {
  const nome = e.nome.trim();
  if (nome.length < 2) return 'Dê um nome à equipe.';
  if (existentes.some((x) => x.id !== e.id && x.nome.trim().toLowerCase() === nome.toLowerCase())) return 'Já existe uma equipe com esse nome.';
  return null;
}
