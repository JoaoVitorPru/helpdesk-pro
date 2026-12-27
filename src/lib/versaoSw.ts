// Versão do service worker por build (v8.16, bloco C nº 14). Usado pelo
// plugin do vite.config.ts e pelos testes. O fonte continua em public/sw.js
// com um marcador; o build grava dist/sw.js com a versão deste build.
//
// Por que importa: o navegador só instala SW novo quando os BYTES do sw.js
// mudam. Com a versão fixa ('helpdesk-pro-v7.3.0'), deploy novo não mudava o
// sw.js → `updatefound` nunca disparava (sem aviso de nova versão), o cache
// nunca trocava de nome e o activate nunca apagava o cache antigo.
//
// Sem dependência de Node: roda no config do Vite, no Vitest e no navegador.

/** Valor do marcador em public/sw.js (só vale fora do build, ex.: dev). */
export const MARCADOR_VERSAO_SW = 'helpdesk-pro-dev';

const LINHA_VERSAO = /const VERSAO = '([^']*)';/g;

/** FNV-1a de 32 bits com semente — hash curto e estável (não é segurança). */
function fnv1a(texto: string, semente: number): number {
  let h = semente >>> 0;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Impressão digital do build: 16 hex de dois FNV-1a com sementes distintas. */
export function hashDoBuild(partes: string[]): string {
  const texto = partes.join('\n');
  return [fnv1a(texto, 0x811c9dc5), fnv1a(texto, 0x01234567)].map((h) => h.toString(16).padStart(8, '0')).join('');
}

/**
 * Versão do SW: versão do package.json + hash dos arquivos do build (os
 * nomes de JS/CSS já carregam o hash do conteúdo) + o próprio fonte do SW.
 * Mudou qualquer chunk, o CSS ou o SW → versão nova.
 */
export function calcularVersaoSw(versaoPacote: string, arquivosBuild: string[], fonteSw: string): string {
  const arquivos = [...arquivosBuild].sort();
  return `helpdesk-pro-v${versaoPacote}-${hashDoBuild([versaoPacote, ...arquivos, fonteSw])}`;
}

/** Troca o marcador pela versão. Falha alto se o marcador sumir (versão fixa de novo, em silêncio, nunca). */
export function injetarVersaoSw(fonteSw: string, versao: string): string {
  const achados = [...fonteSw.matchAll(LINHA_VERSAO)];
  if (achados.length !== 1 || achados[0][1] !== MARCADOR_VERSAO_SW)
    throw new Error(`public/sw.js precisa ter exatamente uma linha "const VERSAO = '${MARCADOR_VERSAO_SW}';" para o build injetar a versão.`);
  if (!/^helpdesk-pro-[\w.-]+$/.test(versao)) throw new Error(`Versão de SW inválida: ${versao}`);
  return fonteSw.replace(LINHA_VERSAO, `const VERSAO = '${versao}';`);
}

/** Lê a versão gravada num sw.js (null se não achar). */
export function lerVersaoSw(fonteSw: string): string | null {
  const achados = [...fonteSw.matchAll(LINHA_VERSAO)];
  return achados.length === 1 ? achados[0][1] : null;
}
