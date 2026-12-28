// Entrada própria do widget embutível (widget.html) — v8.27.
//
// Separada do main.tsx de propósito: aqui não entra roteador (trocar o
// hash não abre o app), não entra conta real/Supabase (hash com token não
// planta sessão) e não se registra service worker dentro do iframe de
// outro site. Só o chat público sem login, com a identidade aprovada.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/figtree';
import './index.css';
import './recursos.css';
import './onda2.css';
import './onda3.css';
import './onda4.css';
import './onda1.css';
import './v82.css';
import './v83.css';
import './v84.css';
import './v85.css';
import './design.css';
import { ErroFatal } from './ErroFatal.tsx';
import { PaginaWidget } from './telas/WidgetPublico.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErroFatal>
      <PaginaWidget />
    </ErroFatal>
  </StrictMode>,
);
