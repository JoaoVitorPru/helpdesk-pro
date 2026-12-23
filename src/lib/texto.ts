// Texto seguro: limpeza de caracteres invisíveis perigosos e corte sem
// quebrar emoji/acentos. Usado em toda fronteira de escrita (UI, backup,
// storage, e-mail, Supabase) — título/nome com bidi (U+202E, "trojan
// source" visual) ou zero-width não pode virar spoofing na fila/CSV.

/**
 * Remove controles C0/C1 (menos \n e \t), bidi (U+202A–202E, U+2066–2069,
 * U+200E/200F), zero-width space (U+200B), BOM, tag chars invisíveis
 * (U+E0000–E007F) e surrogates soltos. Preserva ZWJ/ZWNJ (U+200C/200D):
 * são legítimos em emoji composto (👨‍👩‍👧) e em escrita persa/árabe.
 */
export function limparTextoSeguro(texto: string): string {
  if (typeof texto !== 'string') return '';
  let saida = '';
  for (const ch of texto) {
    const c = ch.codePointAt(0) ?? 0;
    if (c === 0xfeff || c === 0x200b || c === 0x200e || c === 0x200f) continue;
    if (c >= 0x202a && c <= 0x202e) continue;
    if (c >= 0x2066 && c <= 0x2069) continue;
    if (c >= 0xe0000 && c <= 0xe007f) continue;
    if ((c < 0x20 && ch !== '\n' && ch !== '\t') || (c >= 0x7f && c <= 0x9f)) continue;
    // Surrogate solto (metade de emoji cortada) quebra Postgres/UTF-8 estrito.
    if (c >= 0xd800 && c <= 0xdfff) continue;
    saida += ch;
  }
  return saida;
}

/**
 * Corta em no máximo `max` caracteres sem partir um code point ao meio
 * (slice cego deixava surrogate solto no fim, ex.: título de e-mail com
 * emoji na fronteira dos 200 chars).
 */
export function cortarTexto(texto: string, max: number): string {
  if (typeof texto !== 'string') return '';
  if (texto.length <= max) return limparSurrogatesSoltos(texto);
  let saida = '';
  for (const ch of texto) {
    if (saida.length + ch.length > max) break;
    saida += ch;
  }
  return saida;
}

function limparSurrogatesSoltos(texto: string): string {
  let saida = '';
  for (const ch of texto) {
    const c = ch.codePointAt(0) ?? 0;
    if (c >= 0xd800 && c <= 0xdfff) continue;
    saida += ch;
  }
  return saida;
}

/** Limpa invisíveis perigosos e corta no teto do campo, numa passada só. */
export function textoDeCampo(texto: string, max: number): string {
  return cortarTexto(limparTextoSeguro(texto), max);
}
