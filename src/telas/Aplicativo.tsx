import { useState } from 'react';
import { Bell, BellRing, CheckCircle2, Download, Smartphone } from 'lucide-react';
import {
  ATALHOS_APP,
  CHECKLIST_APP,
  ROTULO_ESTADO_APP,
  notificarLocal,
  permissaoNotificacaoAtual,
} from '../lib/aplicativo';
import { useInstalacaoPwa } from '../hooks';

export function TelaAplicativo({ onAviso }: { onAviso: (mensagem: string) => void }) {
  const instalacao = useInstalacaoPwa();
  const [permissao, setPermissao] = useState(permissaoNotificacaoAtual);

  async function pedirPermissao() {
    if (typeof Notification === 'undefined') return;
    const resultado = await Notification.requestPermission();
    setPermissao(resultado);
    onAviso(
      resultado === 'granted'
        ? 'Notificações permitidas neste aparelho.'
        : 'Permissão não concedida. Você pode liberar depois nas configurações do navegador.',
    );
  }

  async function testarNotificacao() {
    const ok = await notificarLocal('HelpDesk Pro', 'Notificação local funcionando neste aparelho.');
    onAviso(ok ? 'Notificação enviada para este aparelho.' : 'Não foi possível notificar: confira a permissão.');
  }

  const estadoInstalacao =
    instalacao.estado === 'instalado'
      ? 'Você já está usando o app instalado neste aparelho.'
      : instalacao.estado === 'pronto'
        ? 'Este aparelho pode instalar agora, com um toque.'
        : instalacao.estado === 'ios'
          ? 'No iPhone/iPad a instalação é pelo Safari: Compartilhar → Adicionar à Tela de Início.'
          : 'Este navegador não ofereceu a instalação agora. No Chrome/Android e no desktop, o botão aparece quando o navegador libera; no iPhone, use o Safari.';

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Aplicativo instalável</h1>
          <p className="texto-suave">
            O HelpDesk Pro é um <strong>PWA</strong>: instala na tela inicial, abre em tela cheia com
            ícone e atalhos próprios e funciona sem internet para a central de ajuda e a
            demonstração — sem loja, sem custo. Abaixo, o que está pronto hoje e o que só loja
            resolve, sem promessa vazia.
          </p>
        </div>
      </header>

      <div className="grade-aplicativo">
        <section className="painel" aria-labelledby="titulo-instalar-app">
          <h2 id="titulo-instalar-app">
            <Smartphone size={16} className="icone" aria-hidden="true" /> Instalar neste aparelho
          </h2>
          <p className="texto-suave">{estadoInstalacao}</p>
          {instalacao.estado === 'pronto' && (
            <button
              className="botao-primario"
              onClick={() => void instalacao.instalar().then((ok) => ok && onAviso('HelpDesk Pro instalado. Bom trabalho!'))}
            >
              <Download size={16} className="icone" aria-hidden="true" /> Instalar app
            </button>
          )}
          {instalacao.estado === 'ios' && (
            <ol className="passos-instalar">
              <li>
                Toque no botão <strong>Compartilhar</strong> do Safari (o quadrado com a seta para cima).
              </li>
              <li>
                Role e toque em <strong>Adicionar à Tela de Início</strong>.
              </li>
              <li>
                Confirme em <strong>Adicionar</strong>. O HelpDesk Pro abre em tela cheia, igual a um app.
              </li>
            </ol>
          )}
          {instalacao.estado === 'instalado' && (
            <p>
              <CheckCircle2 size={16} className="icone" aria-hidden="true" /> Instalado e rodando como app.
            </p>
          )}
          <h3>Atalhos do ícone</h3>
          <p className="texto-suave">Segure o ícone do app instalado (Android/desktop) para ir direto:</p>
          <ul className="lista-atalhos-app">
            {ATALHOS_APP.map((a) => (
              <li key={a.url}>
                <span>
                  <strong>{a.nome}</strong> — {a.descricao}
                </span>
                <code>{a.url}</code>
              </li>
            ))}
          </ul>
        </section>

        <section className="painel" aria-labelledby="titulo-notificacoes-app">
          <h2 id="titulo-notificacoes-app">
            <Bell size={16} className="icone" aria-hidden="true" /> Notificação neste aparelho
          </h2>
          <p className="texto-suave">
            Com a sua permissão, o app mostra <strong>notificação local</strong> (gerada no próprio
            aparelho, sem servidor) quando algo importante acontece com a página em segundo plano.
            Push de verdade — servidor acordando o aparelho com o app fechado — exige serviço de
            push e chaves próprias, e não está ligado.
          </p>
          <p>
            Estado atual:{' '}
            <strong>
              {permissao === 'granted'
                ? 'permitido'
                : permissao === 'denied'
                  ? 'bloqueado no navegador'
                  : permissao === 'indisponivel'
                    ? 'não suportado neste navegador'
                    : 'ainda não perguntado'}
            </strong>
          </p>
          <div className="itil-acoes">
            {permissao === 'default' && (
              <button className="botao-primario" onClick={() => void pedirPermissao()}>
                <Bell size={16} className="icone" aria-hidden="true" /> Permitir notificações
              </button>
            )}
            {permissao === 'granted' && (
              <button className="botao-secundario" onClick={() => void testarNotificacao()}>
                <BellRing size={16} className="icone" aria-hidden="true" /> Testar notificação
              </button>
            )}
          </div>
          <h3>Sem internet</h3>
          <p className="texto-suave">
            O app instalado abre offline: a central de ajuda (45 guias) e a demonstração ficam no
            aparelho. Chamados da conta real vivem no Supabase e nunca são guardados em cache —
            sem internet, eles simplesmente não carregam, em vez de mostrar dado velho.
          </p>
        </section>
      </div>

      <section className="painel" aria-labelledby="titulo-checklist-app">
        <h2 id="titulo-checklist-app">O que tem hoje — e o caminho para as lojas</h2>
        <ul className="lista-checklist-app">
          {CHECKLIST_APP.map((item) => (
            <li key={item.rotulo}>
              <span className="item-texto">
                <strong>{item.rotulo}</strong>
                <small>{item.detalhe}</small>
              </span>
              <span className={`badge badge-app-${item.estado}`}>{ROTULO_ESTADO_APP[item.estado]}</span>
            </li>
          ))}
        </ul>
        <p className="texto-suave">
          Resumo honesto: <strong>instalável hoje</strong> em qualquer aparelho, sem custo. Loja é
          outro projeto — conta de desenvolvedor paga, empacotamento (TWA/Capacitor) e revisão — e
          nada aqui promete publicação.
        </p>
      </section>
    </>
  );
}
