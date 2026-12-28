// Página pública do widget de chat (v8.27 — Onda 4 do sprint).
//
// Vive em arquivo próprio de propósito: é a única página feita para abrir
// embutida em outro site (widget.html), então ela NÃO pode importar
// roteador, conta real nem cliente Supabase. Se importasse, o site que
// embute poderia montar widget.html#access_token=… e plantar uma sessão.
// Aqui só entra o chat local sem login (lib/chat + armazenamento local).
import { useEffect } from 'react';
import { MarcaIcone } from '../componentes';
import { WidgetChat, useConversasPublicas } from './Chat';

export function PaginaWidget() {
  const [conversas, atualizar] = useConversasPublicas();
  useEffect(() => {
    document.title = 'Falar com a TI · HelpDesk Pro';
    return () => {
      document.title = 'HelpDesk Pro';
    };
  }, []);
  // Embutido em outro site, o navegador separa o armazenamento do iframe:
  // a conversa não aparece para o técnico "no mesmo navegador". O texto
  // diz isso em vez de prometer o que não acontece.
  const embutido = window.top !== window.self;
  return (
    <main className="pagina-widget">
      <h1>
        <MarcaIcone /> Falar com a TI
      </h1>
      <p className="texto-suave">
        {embutido
          ? 'Demonstração sem login: esta conversa fica guardada neste navegador, separada do site que você está visitando, e não chega a uma fila real. Quem entra na conta do HelpDesk Pro conversa de verdade, entre aparelhos, pelo chat do app.'
          : 'Demonstração sem login: a conversa fica neste navegador e só aparece para o técnico que abrir a demonstração no mesmo navegador. Quem entra na conta conversa de verdade, entre aparelhos, pelo chat do app.'}
      </p>
      <WidgetChat
        conversas={conversas}
        onAtualizar={atualizar}
        origem="widget"
        demo
        avisoEscopo={
          embutido
            ? 'Sem login, a conversa fica neste navegador, separada do site que embute o widget — ela não entra numa fila real nem vira chamado sozinha. Quem entra na conta usa o chat no banco, entre aparelhos. Nenhum serviço de terceiro é fingido aqui.'
            : 'Sem login, a conversa fica neste navegador e aparece para o técnico que abrir a demonstração no mesmo navegador (outra aba). Quem entra na conta conversa entre aparelhos pelo chat no banco — nenhum serviço de terceiro é fingido aqui.'
        }
      />
    </main>
  );
}
