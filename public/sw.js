/* HelpDesk Pro — service worker do PWA.
 * Estratégia: app shell em cache (abre offline), assets do próprio domínio
 * com stale-while-revalidate e navegação com fallback para o index em cache.
 * Chamadas ao Supabase (outro domínio) nunca são cacheadas: dado de chamado
 * não pode ficar velho nem vazar para o cache do navegador. */
const VERSAO = 'helpdesk-pro-v4';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icones/icone-192.png',
  './icones/icone-512.png',
  './icones/apple-touch-icon.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(VERSAO)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((chaves) =>
        Promise.all(chaves.filter((c) => c !== VERSAO).map((c) => caches.delete(c))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (evento.request.mode === 'navigate') {
    evento.respondWith(
      fetch(evento.request)
        .then((resposta) => {
          const copia = resposta.clone();
          caches.open(VERSAO).then((cache) => cache.put('./index.html', copia));
          return resposta;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  evento.respondWith(
    caches.match(evento.request).then((emCache) => {
      const rede = fetch(evento.request)
        .then((resposta) => {
          if (resposta.ok) {
            const copia = resposta.clone();
            caches.open(VERSAO).then((cache) => cache.put(evento.request, copia));
          }
          return resposta;
        })
        .catch(() => emCache);
      return emCache || rede;
    }),
  );
});
