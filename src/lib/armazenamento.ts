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
