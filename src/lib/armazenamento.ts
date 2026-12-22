import { filtrosIguais, type FiltroSalvo } from './domain';

const CHAVE_FILTROS = 'helpdesk-pro-filtros-salvos-v1';
const CHAVE_TEMA = 'helpdesk-pro-tema';

export type Tema = 'claro' | 'escuro';

export function carregarFiltrosSalvos(): FiltroSalvo[] {
  try {
    const lista = JSON.parse(localStorage.getItem(CHAVE_FILTROS) ?? '[]') as FiltroSalvo[];
    return Array.isArray(lista) ? lista.filter((f) => f && f.id && f.nome && f.filtros) : [];
  } catch {
    return [];
  }
}

export function gravarFiltrosSalvos(lista: FiltroSalvo[]): void {
  try {
    localStorage.setItem(CHAVE_FILTROS, JSON.stringify(lista));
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

// ---- notificações lidas (por usuário) ---------------------------------------

export function carregarLidas(chave: string): Set<string> {
  try {
    const lista = JSON.parse(localStorage.getItem(chave) ?? '[]') as unknown;
    return new Set(Array.isArray(lista) ? lista.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function gravarLidas(chave: string, ids: string[]): void {
  try {
    localStorage.setItem(chave, JSON.stringify(ids));
  } catch {
    /* ignora */
  }
}
