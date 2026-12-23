import { Component, type ReactNode } from 'react';

/**
 * Última linha de defesa: se um dado restaurado/armazenado derrubar a
 * renderização, a pessoa vê uma saída (limpar dados locais e recarregar)
 * em vez de tela branca persistente a cada abertura.
 */
export class ErroFatal extends Component<{ children: ReactNode }, { quebrou: boolean }> {
  state = { quebrou: false };
  static getDerivedStateFromError() {
    return { quebrou: true };
  }
  render() {
    if (!this.state.quebrou) return this.props.children;
    return (
      <main style={{ maxWidth: 560, margin: '10vh auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
        <h1>Algo quebrou ao abrir o HelpDesk Pro</h1>
        <p>
          Provavelmente um dado guardado neste navegador está inválido. Limpar os dados locais
          restaura os exemplos da demonstração. A conta real (Supabase) não é afetada.
        </p>
        <button
          type="button"
          onClick={() => {
            try {
              const chaves: string[] = [];
              for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k?.startsWith('helpdesk-pro')) chaves.push(k);
              }
              chaves.forEach((k) => localStorage.removeItem(k));
            } catch {
              /* segue para recarregar */
            }
            location.reload();
          }}
        >
          Limpar dados locais e recarregar
        </button>
      </main>
    );
  }
}
