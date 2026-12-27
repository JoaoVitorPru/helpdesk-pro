import { Component, type ReactNode } from 'react';
import { MarcaIcone } from './componentes';
import { contarPendentesOutbox, ehFalhaDeChunk, limparDadosDemonstracao } from './lib/recuperacao';

function pendentesNaOutbox(): number {
  try {
    return contarPendentesOutbox(localStorage);
  } catch {
    return 0;
  }
}

/**
 * Última linha de defesa: se algo derrubar a renderização, a pessoa vê uma
 * saída em vez de tela branca. Recarregar não apaga nada; limpar apaga só a
 * demonstração e preferências de tela — alterações da conta real que ainda
 * não subiram (outbox), bases de sincronização e o espelho da conta ficam.
 */
export class ErroFatal extends Component<{ children: ReactNode }, { quebrou: boolean; pendentes: number }> {
  state = { quebrou: false, pendentes: 0 };
  static getDerivedStateFromError() {
    return { quebrou: true, pendentes: pendentesNaOutbox() };
  }
  render() {
    if (!this.state.quebrou) return this.props.children;
    const { pendentes } = this.state;
    return (
      <main className="erro-fatal" data-testid="erro-fatal" style={{ maxWidth: 560, margin: '10vh auto', padding: 24, lineHeight: 1.55 }}>
        <MarcaIcone />
        <h1>Algo deu errado ao abrir o HelpDesk Pro</h1>
        <p>Recarregar a página costuma resolver. Recarregar não apaga nada.</p>
        {pendentes > 0 && (
          <p role="status" data-testid="erro-fatal-pendentes">
            {pendentes === 1
              ? 'Há 1 alteração da conta real que ainda não foi enviada ao servidor. Ela continua guardada neste navegador e sobe quando o app abrir de novo com conexão.'
              : `Há ${pendentes} alterações da conta real que ainda não foram enviadas ao servidor. Elas continuam guardadas neste navegador e sobem quando o app abrir de novo com conexão.`}
          </p>
        )}
        <p>
          <button type="button" className="botao-primario" onClick={() => location.reload()}>
            Recarregar
          </button>
        </p>
        <details style={{ marginTop: 24 }}>
          <summary>O erro volta sempre que abro?</summary>
          <p>
            Um dado da demonstração guardado neste navegador pode estar inválido. Limpar apaga os chamados
            de exemplo e as preferências de tela (tema, visões) deste navegador. Ficam guardados: as
            alterações da conta real ainda não enviadas, a cópia local da conta real e a sua sessão.
            Nada é apagado no servidor.
          </p>
          <button
            type="button"
            className="botao-secundario"
            onClick={() => {
              try {
                limparDadosDemonstracao(localStorage);
              } catch {
                /* segue para recarregar */
              }
              location.reload();
            }}
          >
            Limpar dados da demonstração e recarregar
          </button>
        </details>
      </main>
    );
  }
}

/**
 * Em volta das telas (Suspense das telas lazy): falha ao baixar o pedaço de
 * uma tela (deploy novo, rede caiu) mostra "Recarregar" no lugar da tela e o
 * resto do app (menu, conta) continua. Qualquer outro erro sobe para o
 * ErroFatal — não se esconde bug de renderização aqui.
 */
export class ErroTela extends Component<{ chave: string; children: ReactNode }, { erro: unknown; chave: string }> {
  state: { erro: unknown; chave: string } = { erro: null, chave: this.props.chave };
  static getDerivedStateFromError(erro: unknown) {
    return { erro };
  }
  static getDerivedStateFromProps(props: { chave: string }, state: { erro: unknown; chave: string }) {
    // Trocou de tela: tenta de novo (o pedaço da outra tela pode existir).
    return props.chave !== state.chave ? { erro: null, chave: props.chave } : null;
  }
  render() {
    const { erro } = this.state;
    if (!erro) return this.props.children;
    if (!ehFalhaDeChunk(erro)) throw erro;
    return (
      <section className="aviso-erro" role="alert" data-testid="erro-tela">
        <p>
          Esta tela não abriu: a conexão caiu ou saiu uma versão nova do HelpDesk Pro. Recarregue para
          continuar.
        </p>
        <button type="button" className="botao-primario" onClick={() => location.reload()}>
          Recarregar
        </button>
      </section>
    );
  }
}
