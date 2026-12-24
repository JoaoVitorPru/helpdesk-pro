// HelpDesk Pro — widget de chat embutível (onda 4, v8.4).
// Uso: <script src="https://SEU-ENDERECO/widget.js" data-helpdesk="https://SEU-ENDERECO" async></script>
// Desenha o botão "Falar com a TI" e abre o chat da central (#/widget) num
// iframe. Sem serviço de terceiro, sem rastreamento: só esta origem.
(function () {
  'use strict';
  var script = document.currentScript;
  var base = (script && script.getAttribute('data-helpdesk')) || '';
  if (!base && script && script.src) base = script.src.replace(/\/widget\.js.*$/, '');
  base = base.replace(/\/+$/, '');
  if (!base || document.getElementById('helpdesk-pro-widget')) return;

  var botao = document.createElement('button');
  botao.id = 'helpdesk-pro-widget';
  botao.type = 'button';
  botao.textContent = 'Falar com a TI';
  botao.setAttribute('aria-label', 'Abrir o chat com a TI');
  botao.style.cssText =
    'position:fixed;right:16px;bottom:16px;z-index:2147483000;padding:12px 18px;' +
    'border:0;border-radius:999px;background:#0c6b58;color:#fff;font:600 15px system-ui,sans-serif;' +
    'box-shadow:0 4px 16px rgba(0,0,0,.25);cursor:pointer';

  var caixa = document.createElement('div');
  caixa.style.cssText =
    'position:fixed;right:16px;bottom:76px;z-index:2147483000;width:min(380px,calc(100vw - 32px));' +
    'height:min(560px,calc(100vh - 110px));display:none;border-radius:12px;overflow:hidden;' +
    'box-shadow:0 12px 40px rgba(0,0,0,.3);background:#fff';

  var iframe = document.createElement('iframe');
  iframe.src = base + '/#/widget';
  iframe.title = 'Chat com a TI — HelpDesk Pro';
  iframe.style.cssText = 'width:100%;height:100%;border:0';
  iframe.setAttribute('loading', 'lazy');
  // Sem allow-top-navigation: o chat embutido não redireciona a página
  // hospedeira. allow-same-origin é preciso para o chat guardar a conversa
  // no navegador (origem do HelpDesk, não a do site que embute).
  iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
  caixa.appendChild(iframe);

  var aberto = false;
  botao.addEventListener('click', function () {
    aberto = !aberto;
    caixa.style.display = aberto ? 'block' : 'none';
    botao.textContent = aberto ? 'Fechar chat' : 'Falar com a TI';
    botao.setAttribute('aria-expanded', String(aberto));
  });

  function montar() {
    document.body.appendChild(caixa);
    document.body.appendChild(botao);
  }
  if (document.body) montar();
  else document.addEventListener('DOMContentLoaded', montar);
})();
