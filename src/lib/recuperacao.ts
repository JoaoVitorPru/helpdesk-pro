// Recuperação de erro fatal (v8.16, bloco C nº 13). Lógica pura usada por
// src/ErroFatal.tsx: o que a limpeza pode apagar, o que nunca apaga e quantas
// alterações da conta real ainda não subiram.
//
// Nunca apaga:
// - outbox da conta real (helpdesk-pro-outbox:<escopo>): edição ainda não
//   enviada ao servidor — apagar aqui perdia o trabalho em silêncio;
// - bases da sincronização (helpdesk-pro-base-sync:<escopo>): sem elas a
//   próxima sincronização não sabe o que mudou desde a última;
// - qualquer chave com escopo `conta:<id>` (espelho dos cadastros da conta
//   real, filtros/lidas pessoais da conta real);
// - o que não é do HelpDesk Pro (ex.: sessão do Supabase, sb-*-auth-token).
// Rascunhos de texto ficam no sessionStorage e não são tocados.
//
// Apaga: dados da demonstração e chaves de tela (tema, visões, recolhidos).

import { chaveOutbox } from './outbox';
import { CHAVE_APRESENTACAO } from './apresentacao';

export const PREFIXO_APP = 'helpdesk-pro';
const PREFIXO_OUTBOX = chaveOutbox('');
const PREFIXO_BASE_SYNC = 'helpdesk-pro-base-sync:';

type Leitura = Pick<Storage, 'getItem' | 'key' | 'length'>;
type Escrita = Leitura & Pick<Storage, 'removeItem'>;

export type DestinoChave = 'preservar' | 'apagar' | 'fora';

export function destinoDaChave(chave: string): DestinoChave {
  if (!chave.startsWith(PREFIXO_APP)) return 'fora';
  if (chave.startsWith(PREFIXO_OUTBOX) || chave.startsWith(PREFIXO_BASE_SYNC)) return 'preservar';
  // "Já viu a apresentação" não é dado da demonstração: limpar a demo
  // não faz os slides de boas-vindas voltarem para quem já usa.
  if (chave === CHAVE_APRESENTACAO) return 'preservar';
  // `conta:` como segmento (prefixo:conta:<id>…), não como pedaço de palavra.
  if (/(^|:)conta:/.test(chave)) return 'preservar';
  return 'apagar';
}

function chaves(storage: Leitura): string[] {
  const lista: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k !== null) lista.push(k);
  }
  return lista;
}

/** Quantas alterações da conta real estão na outbox, ainda sem subir ao servidor. */
export function contarPendentesOutbox(storage: Leitura): number {
  let total = 0;
  for (const k of chaves(storage)) {
    if (!k.startsWith(PREFIXO_OUTBOX)) continue;
    try {
      const lista = JSON.parse(storage.getItem(k) ?? '[]') as unknown;
      if (Array.isArray(lista)) total += lista.length;
    } catch {
      /* outbox ilegível: não conta, mas também não é apagada */
    }
  }
  return total;
}

/** Apaga só dados da demonstração e chaves de tela. Devolve as chaves apagadas. */
export function limparDadosDemonstracao(storage: Escrita): string[] {
  const apagar = chaves(storage).filter((k) => destinoDaChave(k) === 'apagar');
  for (const k of apagar) {
    try {
      storage.removeItem(k);
    } catch {
      /* segue com as outras */
    }
  }
  return apagar;
}

/** O erro é falha ao baixar o pedaço (chunk) de uma tela? (deploy novo, rede caiu) */
export function ehFalhaDeChunk(erro: unknown): boolean {
  if (!erro || typeof erro !== 'object') return false;
  const e = erro as { name?: unknown; message?: unknown };
  if (e.name === 'ChunkLoadError') return true;
  const m = typeof e.message === 'string' ? e.message : '';
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload CSS|Loading chunk [\w-]+ failed/i.test(m);
}
