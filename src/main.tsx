import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/figtree'
import './index.css'
import './recursos.css'
import './onda2.css'
import './onda3.css'
import './onda4.css'
import './onda1.css'
import './v82.css'
import './v83.css'
import './v84.css'
import './v85.css'
import './design.css'
import App from './App.tsx'
import { ErroFatal } from './ErroFatal.tsx'

// PWA: registra o service worker só em produção (em dev ele atrapalharia o HMR).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((registro) => {
        // Aba aberta por dias também descobre deploy novo: confere a cada
        // hora e quando a pessoa volta para a aba (o navegador sozinho só
        // confere em navegação).
        const conferir = () => void registro.update().catch(() => undefined);
        setInterval(conferir, 60 * 60_000);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') conferir();
        });
        registro.addEventListener('updatefound', () => {
          const novo = registro.installing;
          novo?.addEventListener('statechange', () => {
            if (novo.state === 'installed' && navigator.serviceWorker.controller)
              window.dispatchEvent(new CustomEvent('helpdesk-nova-versao'));
          });
        });
      })
      .catch(() => undefined)
  })
}

// Clickjacking (demo no GitHub Pages não manda X-Frame-Options): se o app
// abrir embutido em outro site, avisa e bloqueia a interação. Paliativo —
// a defesa completa é host com headers (o nginx do Docker já manda DENY).
// Exceção única: a página do widget (#/widget) é feita para embutir em outro
// site — ela não tem login nem ações de conta, só o chat público. Todo o
// resto continua bloqueado em iframe (clickjacking).
const rotaWidget = window.location.hash === '#/widget' || window.location.hash.startsWith('#/widget?');
if (window.top !== window.self && !rotaWidget) {
  const aviso = document.createElement('main');
  aviso.style.cssText = 'font-family:system-ui,sans-serif;padding:32px;max-width:560px;margin:0 auto';
  const titulo = document.createElement('h1');
  titulo.textContent = 'HelpDesk Pro';
  const texto = document.createElement('p');
  texto.textContent =
    'Por segurança, o HelpDesk Pro não funciona embutido em outro site. Abra o endereço oficial diretamente no navegador.';
  aviso.append(titulo, texto);
  document.body.replaceChildren(aviso);
} else {
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErroFatal>
      <App />
    </ErroFatal>
  </StrictMode>,
)
}
