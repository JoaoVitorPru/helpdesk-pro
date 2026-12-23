import { filtrosIguais, type FiltroSalvo } from './domain';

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

const CHAVE_FILTROS = 'helpdesk-pro-filtros-salvos-v1';
const CHAVE_TEMA = 'helpdesk-pro-tema';

export type Tema = 'claro' | 'escuro';

export function carregarFiltrosSalvos(): FiltroSalvo[] {
  try {
    const lista = JSON.parse(localStorage.getItem(CHAVE_FILTROS) ?? '[]') as FiltroSalvo[];
    return Array.isArray(lista)
      ? lista.filter((f) => f && typeof f.id === 'string' && typeof f.nome === 'string' && f.filtros && typeof f.filtros === 'object')
          .slice(0, 100)
          .map((f) => ({ ...f, nome: f.nome.slice(0, 80), filtros: { ...f.filtros, busca: typeof f.filtros.busca === 'string' ? f.filtros.busca.slice(0, 200) : '' } }))
      : [];
  } catch {
    return [];
  }
}

export function gravarFiltrosSalvos(lista: FiltroSalvo[]): void {
  try {
    const podada = lista.slice(0, 100).map((f) => ({
      ...f, nome: f.nome.slice(0, 80),
      filtros: { ...f.filtros, busca: (f.filtros.busca ?? '').slice(0, 200) },
    }));
    localStorage.setItem(CHAVE_FILTROS, JSON.stringify(podada));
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

// ---- atalhos de uma tecla (WCAG 2.1.4: desligáveis) -------------------------
const CHAVE_ATALHOS = 'helpdesk-pro-atalhos-tecla';
export function atalhosTeclaAtivos(): boolean {
  try { return localStorage.getItem(CHAVE_ATALHOS) !== 'desligados'; } catch { return true; }
}
export function salvarAtalhosTecla(ativos: boolean): void {
  try { localStorage.setItem(CHAVE_ATALHOS, ativos ? 'ligados' : 'desligados'); } catch { /* ignora */ }
}
