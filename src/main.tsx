import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './index.css'
import './recursos.css'
import './onda2.css'
import './onda3.css'
import './onda4.css'
import App from './App.tsx'
import { ErroFatal } from './ErroFatal.tsx'

// PWA: registra o service worker só em produção (em dev ele atrapalharia o HMR).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((registro) => {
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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErroFatal>
      <App />
    </ErroFatal>
  </StrictMode>,
)
