/* HelpDesk Pro — service worker do PWA.
 * Estratégia: app shell em cache (abre offline), todos os chunks do build
 * pré-cacheados na instalação (central de ajuda e telas funcionam sem rede
 * depois da primeira visita) e assets do próprio domínio com
 * stale-while-revalidate. Chamadas ao Supabase (outro domínio) nunca são
 * cacheadas: dado de chamado não pode ficar velho nem vazar para o cache. */
// Versão por build: o vite.config.ts (plugin pwa-build) troca o marcador
// abaixo em dist/sw.js por `helpdesk-pro-v<package.json>-<hash do build>`.
// Deploy novo = bytes novos = o navegador instala o SW novo, o activate
// apaga o cache antigo e o app avisa "Nova versão". NÃO fixe uma versão aqui.
const VERSAO = 'helpdesk-pro-v8.30.0-0d780b4b3a955581';
const PREFIXO_CACHE = 'helpdesk-pro-';
/* Teto de entradas do cache desta versão (pré-cache + runtime): asset novo
 * pedido no runtime não faz o cache crescer sem limite dentro da versão. */
const MAX_ENTRADAS_CACHE = 300;

/** Apaga as entradas mais antigas além do teto, nunca o shell. */
async function aparar(cache) {
  const chaves = await cache.keys();
  const excesso = chaves.length - MAX_ENTRADAS_CACHE;
  if (excesso <= 0) return;
  const removiveis = chaves.filter((r) => r.url.includes('/assets/'));
  await Promise.all(removiveis.slice(0, excesso).map((r) => cache.delete(r)));
}
const SHELL = [
  './',
  './index.html',
  './widget.html',
  './manifest.webmanifest',
  './tema.js',
  './icones/icone-192.png',
  './icones/icone-512.png',
  './icones/icone-maskable-512.png',
  './icones/apple-touch-icon.png',
];

/** Descobre e pré-cacheia os assets do build (JS/CSS, inclusive telas lazy). */
async function precachearBuild(cache) {
  try {
    // Manifesto gerado no build (vite.config.ts): todos os chunks lazy.
    const manifesto = await (await fetch('./precache.json')).json().catch(() => null);
    if (manifesto && Array.isArray(manifesto.arquivos)) {
      await Promise.allSettled(manifesto.arquivos.map((u) => cache.add(u)));
      return;
    }
    const html = await (await fetch('./index.html')).text();
    const urls = new Set();
    for (const m of html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)) urls.add(m[1]);
    await Promise.all([...urls].map((u) => cache.add(u).catch(() => undefined)));
    // Os chunks das telas (lazy) são citados dentro do JS principal.
    const principal = [...urls].find((u) => u.endsWith('.js'));
    if (principal) {
      const js = await (await fetch(principal)).text();
      const chunks = new Set();
      for (const m of js.matchAll(/assets\/[\w.-]+\.(?:js|css)/g)) chunks.add(`./${m[0]}`);
      await Promise.all([...chunks].map((u) => cache.add(u).catch(() => undefined)));
    }
  } catch {
    /* sem rede na instalação: o runtime cache cobre nas próximas visitas */
  }
}

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    (async () => {
      const cache = await caches.open(VERSAO);
      const resultados = await Promise.allSettled(SHELL.map((u) => cache.add(u)));
      await precachearBuild(cache);
      const chaves = await cache.keys();
      const temShell = chaves.some((r) => r.url.endsWith('/index.html') || r.url.endsWith('/'));
      // Pré-cache vazio/sem shell NÃO assume: mantém o SW e o cache bons
      // anteriores (antes apagava tudo e o PWA abria em branco offline).
      if (!temShell || resultados.every((r) => r.status === 'rejected')) {
        await caches.delete(VERSAO);
        throw new Error('pré-cache vazio: instalação cancelada, versão anterior mantida');
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    (async () => {
      const atual = await caches.open(VERSAO);
      const chavesAtual = await atual.keys();
      // Só apaga caches antigos se o novo tem shell de verdade.
      if (chavesAtual.length > 0) {
        const chaves = await caches.keys();
        await Promise.all(chaves.filter((c) => c.startsWith(PREFIXO_CACHE) && c !== VERSAO).map((c) => caches.delete(c)));
      }
      await self.clients.claim();
    })(),
  );
});


/** O content-type combina com a extensão pedida? (anti cache poisoning) */
function tipoCompativel(caminho, tipo) {
  const t = tipo.toLowerCase();
  if (caminho.endsWith('.js')) return t.includes('javascript') || t.includes('ecmascript');
  if (caminho.endsWith('.css')) return t.includes('text/css');
  if (caminho.endsWith('.png')) return t.includes('image/png');
  if (caminho.endsWith('.webmanifest')) return t.includes('json') || t.includes('manifest');
  if (caminho.endsWith('.woff2')) return t.includes('font') || t.includes('octet-stream');
  if (caminho.endsWith('.html')) return t.includes('text/html');
  return true;
}

self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (evento.request.mode === 'navigate') {
    // Só a navegação da RAIZ do app (dentro do escopo do SW) pode virar
    // shell offline. Outra página HTML da mesma origem (app irmão em
    // self-host na raiz, página gerada por usuário) sobrescrevia o
    // index.html em cache e o PWA abria essa página offline
    // (cache poisoning, rodada 3 nº 8).
    const escopo = new URL(self.registration.scope).pathname;
    const ehRaizDoApp = url.pathname === escopo || url.pathname === `${escopo}index.html`;
    const ehWidget = url.pathname === `${escopo}widget.html`;
    evento.respondWith(
      fetch(evento.request)
        .then((resposta) => {
          // Só HTML válido da raiz vira shell offline: 404/500/captive
          // portal gravado aqui envenenava o PWA.
          if (ehRaizDoApp && resposta.ok && (resposta.headers.get('content-type') || '').includes('text/html')) {
            const copia = resposta.clone();
            caches.open(VERSAO).then((cache) => cache.put('./index.html', copia)).catch(() => undefined);
          }
          return resposta;
        })
        .catch(async () => {
          // Offline: cada página volta a si mesma, nunca o app no lugar
          // de outra (widget.html offline devolvendo o index abria o app
          // inteiro dentro do iframe de outro site — v8.27).
          if (ehRaizDoApp) return caches.match('./index.html');
          if (ehWidget) {
            const guardado = await caches.match('./widget.html');
            if (guardado) return guardado;
          }
          return new Response('Sem conexão agora. Tente de novo quando a internet voltar.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }),
    );
    return;
  }

  // Runtime cache restrito a assets do build e shell: qualquer outro GET
  // same-origin (ex.: API proxiada um dia) não entra no cache.
  const caminho = url.pathname;
  if (!caminho.includes('/assets/') && !/\/(index\.html|manifest\.webmanifest|sw\.js)$/.test(caminho) && !caminho.includes('/icones/')) return;

  // Chave sem query: ?v=1, ?v=2… não enche o cache com cópias infinitas.
  const chaveCache = url.origin + url.pathname;
  evento.respondWith(
    caches.match(chaveCache).then((emCache) => {
      const rede = fetch(evento.request)
        .then((resposta) => {
          // Content-type precisa casar com a extensão: fallback SPA
          // (200 text/html p/ asset inexistente) gravado sob a chave do
          // asset envenenava o runtime cache (rodada 3 nº 8).
          if (resposta.ok && tipoCompativel(caminho, resposta.headers.get('content-type') || '')) {
            const copia = resposta.clone();
            caches.open(VERSAO).then((cache) => cache.put(chaveCache, copia).then(() => aparar(cache))).catch(() => undefined);
          }
          return resposta;
        })
        .catch(() => emCache);
      return emCache || rede;
    }),
  );
});

/* Clique na notificação local: foca o app aberto ou abre um novo. */
self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      for (const janela of janelas) {
        if ('focus' in janela) return janela.focus();
      }
      return self.clients.openWindow('./');
    }),
  );
});
