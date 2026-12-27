import { filtrosIguais, type FiltroSalvo, type OrdemFila } from './domain';

/** Avisos de dado local corrompido guardado em quarentena (App exibe). */
const avisos: string[] = [];
export function avisosQuarentena(): string[] { return [...avisos]; }
/**
 * Dado salvo inválido não some em silêncio nem é sobrescrito pelo padrão:
 * o conteúdo original vai para `<chave>:quarentena` e um aviso é registrado.
 */
/** Teto da quarentena: duplicar 2 MB corrompidos consumia o espaço da recuperação. */
export const MAX_QUARENTENA = 256 * 1024;
export function quarentenar(chave: string, bruto: string): void {
  try {
    const destino = `${chave}:quarentena`;
    // Já há quarentena desta chave: não sobrescreve nem duplica.
    if (localStorage.getItem(destino) === null) {
      const guardado = bruto.length > MAX_QUARENTENA
        ? `${bruto.slice(0, MAX_QUARENTENA)}\n…[quarentena truncada: original tinha ${bruto.length} caracteres]`
        : bruto;
      localStorage.setItem(destino, guardado);
    }
  } catch { /* sem espaço: pelo menos avisa */ }
  const aviso = `Um cadastro salvo neste navegador estava corrompido (${chave}) e foi guardado em quarentena em vez de ser apagado. Restaure um backup se faltar algo.`;
  if (!avisos.includes(aviso)) avisos.push(aviso);
}

const CHAVE_FILTROS_LEGADA = 'helpdesk-pro-filtros-salvos-v1';
const CHAVE_TEMA = 'helpdesk-pro-tema';

/** Usuário da demonstração salvo neste navegador (App grava; central lê). */
export const CHAVE_USUARIO_DEMO = 'helpdesk-pro-usuario';

/**
 * Escopo pessoal de um dado guardado neste navegador: conta real pelo id,
 * demonstração pelo cargo do perfil de exemplo (único entre os perfis e
 * estável quando a pessoa renomeia o perfil) e público sem login.
 * Dado pessoal NUNCA usa chave global: filtro/voto de uma pessoa não pode
 * aparecer — nem subir para o banco — na conta de outra.
 */
export type EscopoPessoa = string;
export function escopoDaPessoa(
  usuario: { id?: string | null; nome?: string; cargo?: string } | null | undefined,
): EscopoPessoa {
  if (!usuario) return 'publico';
  if (usuario.id) return `conta:${usuario.id}`;
  return `demo:${usuario.cargo ?? usuario.nome ?? 'anonimo'}`;
}

export const chaveFiltrosSalvos = (escopo: EscopoPessoa): string =>
  `${CHAVE_FILTROS_LEGADA}:${escopo}`;

export type Tema = 'claro' | 'escuro';

export function carregarFiltrosSalvos(escopo: EscopoPessoa): FiltroSalvo[] {
  try {
    const chave = chaveFiltrosSalvos(escopo);
    let bruto = localStorage.getItem(chave);
    if (bruto === null && escopo.startsWith('demo:')) {
      // Migração da chave global antiga: a origem é desconhecida, então ela
      // só é adotada pela demonstração (dado de exemplo, só neste navegador).
      // A conta real NUNCA importa a chave global — os filtros dela voltam
      // do banco na sincronização.
      const legado = localStorage.getItem(CHAVE_FILTROS_LEGADA);
      if (legado !== null) {
        localStorage.setItem(chave, legado);
        localStorage.removeItem(CHAVE_FILTROS_LEGADA);
        bruto = legado;
      }
    }
    const lista = JSON.parse(bruto ?? '[]') as FiltroSalvo[];
    return Array.isArray(lista)
      ? lista.filter((f) => f && typeof f.id === 'string' && typeof f.nome === 'string' && f.filtros && typeof f.filtros === 'object')
          .slice(0, 100)
          .map((f) => ({ ...f, nome: f.nome.slice(0, 80), filtros: { ...f.filtros, busca: typeof f.filtros.busca === 'string' ? f.filtros.busca.slice(0, 200) : '' } }))
      : [];
  } catch {
    return [];
  }
}

export function gravarFiltrosSalvos(escopo: EscopoPessoa, lista: FiltroSalvo[]): void {
  try {
    const podada = lista.slice(0, 100).map((f) => ({
      ...f, nome: f.nome.slice(0, 80),
      filtros: { ...f.filtros, busca: (f.filtros.busca ?? '').slice(0, 200) },
    }));
    localStorage.setItem(chaveFiltrosSalvos(escopo), JSON.stringify(podada));
  } catch {
    /* sem espaço: ignora */
  }
}

export function filtroJaSalvo(lista: FiltroSalvo[], filtros: FiltroSalvo['filtros']): FiltroSalvo | undefined {
  return lista.find((f) => filtrosIguais(f.filtros, filtros));
}

/** Tema salvo; na primeira visita respeita prefers-color-scheme. */
export function temaInicial(): Tema {
  try {
    const salvo = localStorage.getItem(CHAVE_TEMA);
    if (salvo === 'claro' || salvo === 'escuro') return salvo;
  } catch {
    /* ignora */
  }
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
    ? 'escuro'
    : 'claro';
}

export function salvarTema(tema: Tema): void {
  try {
    localStorage.setItem(CHAVE_TEMA, tema);
  } catch {
    /* ignora */
  }
}

// ---- visão da fila (lista ou quadro) ----------------------------------------

const CHAVE_VISAO = 'helpdesk-pro-visao-chamados';

export type VisaoChamados = 'lista' | 'quadro';

export function carregarVisao(): VisaoChamados {
  try {
    return localStorage.getItem(CHAVE_VISAO) === 'quadro' ? 'quadro' : 'lista';
  } catch {
    return 'lista';
  }
}

export function salvarVisao(visao: VisaoChamados): void {
  try {
    localStorage.setItem(CHAVE_VISAO, visao);
  } catch {
    /* ignora */
  }
}

// ---- ordem da fila (por pessoa) ---------------------------------------------
// Preferência de tela, por pessoa (mesmo escopo dos filtros salvos), só neste
// navegador: não sobe para o banco.

const CHAVE_ORDEM_FILA = 'helpdesk-pro-ordem-fila-v1';
const ORDENS_VALIDAS: OrdemFila[] = ['sla', 'antigos', 'novos', 'prioridade', 'atualizados'];

export function carregarOrdemFila(escopo: EscopoPessoa): OrdemFila {
  try {
    const v = localStorage.getItem(`${CHAVE_ORDEM_FILA}:${escopo}`);
    return ORDENS_VALIDAS.includes(v as OrdemFila) ? (v as OrdemFila) : 'sla';
  } catch {
    return 'sla';
  }
}

export function gravarOrdemFila(escopo: EscopoPessoa, ordem: OrdemFila): void {
  try {
    localStorage.setItem(`${CHAVE_ORDEM_FILA}:${escopo}`, ordem);
  } catch {
    /* ignora: só não lembra a escolha */
  }
}

// ---- notificações lidas (por usuário) ---------------------------------------

export function carregarLidas(chave: string): Set<string> {
  try {
    const lista = JSON.parse(localStorage.getItem(chave) ?? '[]') as unknown;
    return new Set(Array.isArray(lista) ? lista.filter((x): x is string => typeof x === 'string').slice(-1_000) : []);
  } catch {
    return new Set();
  }
}

export function gravarLidas(chave: string, ids: string[]): void {
  try {
    localStorage.setItem(chave, JSON.stringify(ids.slice(-1_000)));
  } catch {
    /* ignora */
  }
}

// ---- votos da central de ajuda (por escopo+pessoa) --------------------------
// Antes a chave era global: votar na demo/conta de uma pessoa bloqueava o
// voto de todo mundo neste navegador. Agora cada escopo tem a sua; o
// anônimo público continua votando uma vez por artigo neste navegador.

const CHAVE_VOTOS_LEGADA = 'helpdesk-pro-ajuda-votos';
export const chaveVotosAjuda = (escopo: EscopoPessoa): string =>
  `${CHAVE_VOTOS_LEGADA}:${escopo}`;

export type VotosAjuda = Record<string, 'sim' | 'nao'>;

export function carregarVotosAjuda(escopo: EscopoPessoa): VotosAjuda {
  try {
    const chave = chaveVotosAjuda(escopo);
    const bruto = localStorage.getItem(chave);
    if (bruto !== null) {
      const obj = JSON.parse(bruto) as unknown;
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
      return Object.fromEntries(
        Object.entries(obj as Record<string, unknown>)
          .filter(([, v]) => v === 'sim' || v === 'nao')
          .slice(0, 1_000),
      ) as VotosAjuda;
    }
    if (escopo !== 'publico') return {}; // conta/demo nunca herdam a chave global
    // Migração: o voto antigo era do navegador inteiro; ele fica com o
    // escopo público (quem votou sem login) e sai das chaves legadas.
    const ids = JSON.parse(localStorage.getItem(CHAVE_VOTOS_LEGADA) ?? '[]') as unknown;
    if (!Array.isArray(ids)) return {};
    const votos: VotosAjuda = {};
    for (const id of ids.filter((x): x is string => typeof x === 'string').slice(0, 1_000)) {
      const dado = localStorage.getItem(`${CHAVE_VOTOS_LEGADA}:${id}`);
      votos[id] = dado === 'nao' ? 'nao' : 'sim';
      localStorage.removeItem(`${CHAVE_VOTOS_LEGADA}:${id}`);
    }
    localStorage.removeItem(CHAVE_VOTOS_LEGADA);
    if (Object.keys(votos).length) gravarVotosAjuda(escopo, votos);
    return votos;
  } catch {
    return {};
  }
}

export function gravarVotosAjuda(escopo: EscopoPessoa, votos: VotosAjuda): void {
  try {
    localStorage.setItem(chaveVotosAjuda(escopo), JSON.stringify(votos));
  } catch {
    /* sem espaço: ignora */
  }
}

// ---- atalhos de uma tecla (WCAG 2.1.4: desligáveis) -------------------------
const CHAVE_ATALHOS = 'helpdesk-pro-atalhos-tecla';
export function atalhosTeclaAtivos(): boolean {
  try { return localStorage.getItem(CHAVE_ATALHOS) !== 'desligados'; } catch { return true; }
}
export function salvarAtalhosTecla(ativos: boolean): void {
  try { localStorage.setItem(CHAVE_ATALHOS, ativos ? 'ligados' : 'desligados'); } catch { /* ignora */ }
}
