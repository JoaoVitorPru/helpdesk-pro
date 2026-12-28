#!/usr/bin/env node
// Orçamento de bundle: mede o chunk principal (JS de entrada) e o CSS principal
// em dist/assets, cru e gzip (zlib, nível 9 — o mesmo que `gzip -c`), imprime
// uma tabela e sai com código 1 se algum passar do teto.
//
// Uso: npm run build && npm run orcamento:bundle
//
// Os tetos abaixo são o tamanho ALCANÇADO na v8.16.x (depois de tirar
// supabase-js, seed, artigos e o motor de sincronização do chunk principal)
// mais ~5% de folga. Antes dessa onda o principal tinha 1.031.531 B crus /
// ~308,6 kB gzip. Se o teto estourar, o certo é descobrir o que entrou no
// principal (import estático novo de algo pesado?) — não subir o número às
// cegas. Se o aumento for legítimo, suba o teto aqui com um comentário do porquê.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const TETOS = {
  // bytes — alcançado na Onda 2: JS 642.563 cru / 203.859 gzip;
  // CSS 168.515 cru / 30.573 gzip. Teto = alcançado + ~5%.
  // 8.21: teto do CSS +300 B gzip pela cena 3D dos slides de
  // boas-vindas (celular flutuando pedido pelo dono), feita só com
  // CSS/SVG no código, sem biblioteca; o JS segue 210,0/214,0 kB.
  // 8.22: teto do CSS +100 B gzip pelo layout de iPhone do celular
  // da cena (Dynamic Island, botões laterais, barra de status, home
  // indicator) e pelo arrasto interativo, depois de enxugar a cena
  // de +133 B para +31 B sobre o teto anterior; JS 211,0/214,0 kB.
  // 8.23: teto do CSS +200 B gzip pelo cartão de arquivo dos anexos
  // PDF/log (ícone, nome/tamanho, ação abrir/baixar), depois de
  // enxugar o bloco novo; o cru segue dentro dos 177,0 kB.
  // 8.26: teto do CSS +3,0 kB cru / +700 B gzip pela tela Novo
  // chamado no celular pedida pelo dono com print do iPhone (foco
  // suave só no campo, impacto numa linha, barra de ações grudada e
  // barra inferior que some ao digitar), só CSS, sem biblioteca.
  // 8.26.1: teto do JS cru +1,5 kB pelo lib/erros.ts no chunk principal
  // (tradução de erro de rede + retry idempotente, correção do "Load
  // failed" no iPhone do dono); o gzip segue dentro dos 214,0 kB.
  // 8.27: segunda entrada (widget.html) divide o JS inicial em entrada +
  // chunk compartilhado; o código do app é o mesmo, mas somar dois gzip
  // perde o dicionário compartilhado (+~2,4 kB gzip medidos). Teto do JS
  // +4,5 kB cru / +4,0 kB gzip só por essa divisão — a ferramenta passou
  // a somar entrada + modulepreloads do index.html, não um arquivo só.
  js: { cru: 680_000, gzip: 218_000 },
  css: { cru: 180_000, gzip: 33_400 },
};

const dist = join(process.cwd(), 'dist');
const assets = join(dist, 'assets');
if (!existsSync(assets)) {
  process.stderr.write('dist/assets não existe — rode `npm run build` antes.\n');
  process.exit(2);
}

// O JS inicial é o que o index.html carrega na abertura: a entrada
// (script) + os modulepreloads dela. Desde a 8.27 são dois arquivos
// (entrada do app + chunk compartilhado com o widget.html); medir um só
// escondia metade. CSS é o link de folha do index.html.
function iniciais(ext) {
  const html = existsSync(join(dist, 'index.html')) ? readFileSync(join(dist, 'index.html'), 'utf8') : '';
  const nomes = new Set();
  if (ext === 'js') {
    for (const m of html.matchAll(/(?:src|href)="[^"]*assets\/([^"]+\.js)"/g)) nomes.add(m[1]);
  } else {
    for (const m of html.matchAll(/href="[^"]*assets\/([^"]+\.css)"/g)) nomes.add(m[1]);
  }
  return [...nomes].filter((n) => existsSync(join(assets, n)));
}

const kb = (b) => `${(b / 1000).toFixed(1).replace('.', ',')} kB`;
const linhas = [];
let estourou = false;
for (const tipo of ['js', 'css']) {
  const nomes = iniciais(tipo);
  if (nomes.length === 0) {
    process.stderr.write(`Não achei o ${tipo.toUpperCase()} inicial em dist/assets.\n`);
    process.exit(2);
  }
  const nome = nomes.join(' + ');
  const cru = nomes.reduce((soma, n) => soma + readFileSync(join(assets, n)).length, 0);
  const gz = nomes.reduce((soma, n) => soma + gzipSync(readFileSync(join(assets, n)), { level: 9 }).length, 0);
  const teto = TETOS[tipo];
  const ok = cru <= teto.cru && gz <= teto.gzip;
  if (!ok) estourou = true;
  linhas.push([tipo.toUpperCase(), nome, `${cru} B (${kb(cru)})`, `${gz} B (${kb(gz)})`, `${kb(teto.cru)} / ${kb(teto.gzip)}`, ok ? 'ok' : 'ESTOUROU']);
}

const cab = ['Tipo', 'Arquivo', 'Cru', 'Gzip', 'Teto cru / gzip', 'Situação'];
const larg = cab.map((c, i) => Math.max(c.length, ...linhas.map((l) => l[i].length)));
const fmt = (l) => l.map((c, i) => c.padEnd(larg[i])).join('  ');
process.stdout.write(`${fmt(cab)}\n${larg.map((n) => '-'.repeat(n)).join('  ')}\n${linhas.map(fmt).join('\n')}\n`);
if (estourou) {
  process.stderr.write('\nOrçamento de bundle estourado. Veja o comentário em tools/orcamento-bundle.mjs.\n');
  process.exit(1);
}
