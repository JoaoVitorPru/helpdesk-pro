// Central de ajuda pública: rota sem login, contagem de visualizações,
// "resolveu meu problema?" e governança da base (mais vistos, menos úteis,
// desatualizados). Puro: quem persiste é a camada de operação.

import type { Artigo } from './domain';

export interface EstatArtigo {
  visualizacoes: number;
  util: number;
  naoUtil: number;
  ultimaVisualizacao: string | null;
  /** Última revisão do conteúdo (AAAA-MM-DD). */
  revisadoEm: string;
}

export type EstatisticasArtigos = Record<string, EstatArtigo>;

/** Artigo sem revisão há mais que isto entra como desatualizado. */
export const LIMITE_DESATUALIZADO_DIAS = 180;
/** Mínimo de votos para um artigo entrar no ranking de "menos úteis" (evita julgar por 1 voto). */
export const MIN_VOTOS_UTILIDADE = 3;

function hash(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function dataMenosDias(agora: Date, dias: number): string {
  const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Números de partida da demonstração — determinísticos por artigo, para o
 * painel de governança não nascer vazio. A interface avisa que são de exemplo.
 */
export function estatisticasIniciais(artigos: Artigo[], agora: Date = new Date()): EstatisticasArtigos {
  const stats: EstatisticasArtigos = {};
  for (const a of artigos) {
    const h = hash(a.id);
    const visualizacoes = 6 + (h % 140);
    const votos = Math.floor(visualizacoes * (0.08 + ((h >>> 8) % 10) / 100));
    const taxa = 0.35 + ((h >>> 12) % 60) / 100; // 35%–94% de "sim"
    const util = Math.round(votos * taxa);
    stats[a.id] = {
      visualizacoes,
      util,
      naoUtil: votos - util,
      ultimaVisualizacao: null,
      revisadoEm: dataMenosDias(agora, 15 + ((h >>> 4) % 520)),
    };
  }
  return stats;
}

function garantir(stats: EstatisticasArtigos, id: string, agora: Date): EstatArtigo {
  return (Object.hasOwn(stats, id) ? stats[id] : undefined) ?? { visualizacoes: 0, util: 0, naoUtil: 0, ultimaVisualizacao: null, revisadoEm: dataMenosDias(agora, 0) };
}

export function registrarVisualizacao(stats: EstatisticasArtigos, id: string, agora: Date = new Date()): EstatisticasArtigos {
  const atual = garantir(stats, id, agora);
  return { ...stats, [id]: { ...atual, visualizacoes: atual.visualizacoes + 1, ultimaVisualizacao: agora.toISOString() } };
}

export function registrarVoto(stats: EstatisticasArtigos, id: string, util: boolean, agora: Date = new Date()): EstatisticasArtigos {
  const atual = garantir(stats, id, agora);
  return {
    ...stats,
    [id]: { ...atual, util: atual.util + (util ? 1 : 0), naoUtil: atual.naoUtil + (util ? 0 : 1) },
  };
}

export function marcarRevisado(stats: EstatisticasArtigos, id: string, agora: Date = new Date()): EstatisticasArtigos {
  const atual = garantir(stats, id, agora);
  return { ...stats, [id]: { ...atual, revisadoEm: dataMenosDias(agora, 0) } };
}

/** % de "sim" entre os votos; null sem votos. */
export function percentualUtil(e: Pick<EstatArtigo, 'util' | 'naoUtil'> | undefined): number | null {
  if (!e) return null;
  const votos = e.util + e.naoUtil;
  if (!Number.isFinite(votos) || votos <= 0) return null;
  // Nunca percentual negativo/acima de 100 na vitrine pública.
  return Math.min(100, Math.max(0, (e.util / votos) * 100));
}

export function diasDesdeRevisao(e: Pick<EstatArtigo, 'revisadoEm'>, agora: Date = new Date()): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.revisadoEm);
  if (!m) return 0;
  const rev = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime();
  return Math.max(0, Math.round((hoje - rev) / 86_400_000));
}

export interface LinhaGovernanca {
  artigo: Artigo;
  estat: EstatArtigo;
  percentualUtil: number | null;
  diasDesdeRevisao: number;
}

export interface Governanca {
  maisVistos: LinhaGovernanca[];
  menosUteis: LinhaGovernanca[];
  desatualizados: LinhaGovernanca[];
  totalVisualizacoes: number;
  totalVotos: number;
  percentualUtilGeral: number | null;
}

export function governanca(artigos: Artigo[], stats: EstatisticasArtigos, agora: Date = new Date(), limite = 5): Governanca {
  const linhas: LinhaGovernanca[] = artigos.map((artigo) => {
    const estat = garantir(stats, artigo.id, agora);
    return { artigo, estat, percentualUtil: percentualUtil(estat), diasDesdeRevisao: diasDesdeRevisao(estat, agora) };
  });
  const totalVisualizacoes = linhas.reduce((s, l) => s + l.estat.visualizacoes, 0);
  const util = linhas.reduce((s, l) => s + l.estat.util, 0);
  const totalVotos = linhas.reduce((s, l) => s + l.estat.util + l.estat.naoUtil, 0);
  return {
    maisVistos: [...linhas].sort((a, b) => b.estat.visualizacoes - a.estat.visualizacoes).slice(0, limite),
    menosUteis: linhas
      .filter((l) => l.estat.util + l.estat.naoUtil >= MIN_VOTOS_UTILIDADE)
      .sort((a, b) => (a.percentualUtil ?? 0) - (b.percentualUtil ?? 0) || b.estat.naoUtil - a.estat.naoUtil)
      .slice(0, limite),
    desatualizados: linhas
      .filter((l) => l.diasDesdeRevisao > LIMITE_DESATUALIZADO_DIAS)
      .sort((a, b) => b.diasDesdeRevisao - a.diasDesdeRevisao),
    totalVisualizacoes,
    totalVotos,
    percentualUtilGeral: totalVotos ? (util / totalVotos) * 100 : null,
  };
}

// ---------------------------------------------------------------------------
// Rota pública (hash) — funciona no GitHub Pages sem configurar o servidor
// ---------------------------------------------------------------------------

export const ROTA_AJUDA = '#/ajuda';

/** "#/ajuda" → {}; "#/ajuda/kb-wifi" → { artigoId: 'kb-wifi' }; outra coisa → null. */
export function lerRotaAjuda(hash: string): { artigoId?: string } | null {
  if (hash !== ROTA_AJUDA && !hash.startsWith(`${ROTA_AJUDA}/`) && !hash.startsWith(`${ROTA_AJUDA}?`)) return null;
  const resto = hash.slice(ROTA_AJUDA.length).replace(/^\//, '').split('?')[0];
  if (!resto) return {};
  try {
    return { artigoId: decodeURIComponent(resto) };
  } catch {
    return {}; // hash malformado não derruba a central
  }
}

export function hashDoArtigo(id?: string): string {
  return id ? `${ROTA_AJUDA}/${encodeURIComponent(id)}` : ROTA_AJUDA;
}

// ---------------------------------------------------------------------------
// Contexto do artigo que não resolveu → descrição do Novo chamado.
// A central pública guarda o título na aba (sessionStorage); o formulário
// lê uma única vez e apaga. Sem isso, "o técnico já vai saber o que você
// tentou" era promessa vazia.
// ---------------------------------------------------------------------------

export const CHAVE_CONTEXTO_ARTIGO = 'helpdesk-pro-contexto-artigo';

/** Frase que abre a descrição do chamado. Título limitado e sem quebras. */
export function textoContextoArtigo(titulo: string): string {
  const limpo = titulo.replace(/\s+/g, ' ').trim().slice(0, 160);
  return `Tentei o guia '${limpo}' e não resolveu.`;
}

type ArmazenamentoMinimo = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Guarda o artigo tentado para o próximo Novo chamado desta aba. */
export function guardarContextoArtigo(armazenamento: ArmazenamentoMinimo, titulo: string): void {
  try {
    armazenamento.setItem(CHAVE_CONTEXTO_ARTIGO, JSON.stringify({ titulo: titulo.slice(0, 200) }));
  } catch {
    /* armazenamento indisponível: o chamado abre sem o contexto */
  }
}

/** Lê o contexto sem apagar. Dado inválido vira null, sem quebrar. */
export function lerContextoArtigo(armazenamento: ArmazenamentoMinimo): string | null {
  try {
    const bruto = armazenamento.getItem(CHAVE_CONTEXTO_ARTIGO);
    if (!bruto) return null;
    const dados: unknown = JSON.parse(bruto);
    if (!dados || typeof dados !== 'object') return null;
    const titulo = (dados as { titulo?: unknown }).titulo;
    if (typeof titulo !== 'string' || !titulo.trim()) return null;
    return textoContextoArtigo(titulo);
  } catch {
    return null;
  }
}

/** Lê e apaga o contexto (uso único). */
export function consumirContextoArtigo(armazenamento: ArmazenamentoMinimo): string | null {
  const texto = lerContextoArtigo(armazenamento);
  try {
    armazenamento.removeItem(CHAVE_CONTEXTO_ARTIGO);
  } catch {
    /* ignora */
  }
  return texto;
}
