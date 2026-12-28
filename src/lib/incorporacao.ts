// Incorporação em iframe (clickjacking) — Onda 4 do sprint, v8.27.
//
// O app inteiro nunca abre embutido em outro site. A única página feita
// para embutir é widget.html: entrada própria (src/widget.tsx) que só
// renderiza o chat público, sem login, sem roteador e sem cliente
// Supabase. Antes a exceção era o hash #/widget, mas hash não chega ao
// servidor (o nginx do Docker não conseguia liberar só o widget) e um
// site que embutia /#/widget podia trocar o hash para #/ sem recarregar
// e ver o app inteiro dentro do iframe — a trava rodava uma vez só.
//
// Caminhos aceitos: /widget.html (Docker/raiz) e /<base>/widget.html
// (GitHub Pages serve em /helpdesk-pro/). Um segmento de base no máximo:
// /x/widget.html não é a página do widget.

export function ehPaginaWidget(pathname: string): boolean {
  return /^\/(?:[^/]+\/)?widget\.html$/.test(pathname);
}

export function bloquearIncorporacao({
  embutido,
  pathname,
}: {
  embutido: boolean;
  pathname: string;
}): boolean {
  return embutido && !ehPaginaWidget(pathname);
}
