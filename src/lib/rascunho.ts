// Rascunhos de texto (novo chamado, comentário, pedido do catálogo, chat)
// guardados no sessionStorage da aba. A chave leva ESCOPO + PESSOA: na mesma
// aba, quem entra depois não herda o que outra pessoa digitou. sair() apaga
// todos (limparRascunhos). Chaves antigas, sem dono, nunca são lidas: são
// apagadas na abertura do app (apagarRascunhosLegados).

import type { Escopo } from './operacao';

export const PREFIXO_RASCUNHO = 'helpdesk-pro-rascunho:';

/** Chaves das versões até 8.15.1, sem escopo nem pessoa. */
const LEGADO_EXATO = ['helpdesk-pro-rascunho-novo'];
const LEGADO_PREFIXO = 'helpdesk-pro-rascunho-comentario-';

export type TipoRascunho = 'novo' | 'comentario' | 'servico' | 'chat';

/** Dono do rascunho: escopo de dados + pessoa (id quando há; na demo, o nome). */
export function donoDoRascunho(escopo: Escopo, usuario: { id?: string; nome: string }): string {
  return `${escopo}|${usuario.id ?? usuario.nome}`;
}

/** Chave completa. `alvo` separa rascunhos do mesmo tipo (id do chamado, do serviço…). */
export function chaveRascunho(dono: string, tipo: TipoRascunho, alvo?: string): string {
  const base = `${PREFIXO_RASCUNHO}${encodeURIComponent(dono)}:${tipo}`;
  return alvo ? `${base}:${encodeURIComponent(alvo)}` : base;
}

type Armazenamento = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

function seguro(): Armazenamento | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

/** Lê um rascunho JSON. Dono vazio (sem pessoa) nunca lê nada. */
export function lerRascunho<T>(chave: string, armazenamento: Armazenamento | null = seguro()): T | null {
  if (!armazenamento || !chave.startsWith(PREFIXO_RASCUNHO)) return null;
  try {
    const bruto = armazenamento.getItem(chave);
    return bruto ? (JSON.parse(bruto) as T) : null;
  } catch {
    return null;
  }
}

/** Grava (ou apaga, com null) um rascunho. Falha de armazenamento é ignorada. */
export function gravarRascunho(chave: string, valor: unknown, armazenamento: Armazenamento | null = seguro()): void {
  if (!armazenamento || !chave.startsWith(PREFIXO_RASCUNHO)) return;
  try {
    if (valor === null || valor === undefined) armazenamento.removeItem(chave);
    else armazenamento.setItem(chave, JSON.stringify(valor));
  } catch {
    /* cheio ou bloqueado: o texto continua na tela */
  }
}

function chaves(armazenamento: Armazenamento): string[] {
  const lista: string[] = [];
  for (let i = 0; i < armazenamento.length; i++) {
    const k = armazenamento.key(i);
    if (k) lista.push(k);
  }
  return lista;
}

const ehLegada = (k: string) => LEGADO_EXATO.includes(k) || k.startsWith(LEGADO_PREFIXO);

/** Apaga as chaves antigas sem dono: ninguém deve herdar esse texto. */
export function apagarRascunhosLegados(armazenamento: Armazenamento | null = seguro()): void {
  if (!armazenamento) return;
  try {
    for (const k of chaves(armazenamento)) if (ehLegada(k)) armazenamento.removeItem(k);
  } catch {
    /* ignora */
  }
}

/** Sair da conta: apaga todos os rascunhos desta aba (de qualquer pessoa) e os legados. */
export function limparRascunhos(armazenamento: Armazenamento | null = seguro()): void {
  if (!armazenamento) return;
  try {
    for (const k of chaves(armazenamento)) {
      if (k.startsWith(PREFIXO_RASCUNHO) || ehLegada(k)) armazenamento.removeItem(k);
    }
  } catch {
    /* ignora */
  }
}
