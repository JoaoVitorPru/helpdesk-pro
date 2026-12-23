import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

type TipoToast = 'sucesso' | 'info' | 'erro';
interface Toast {
  id: number;
  texto: string;
  tipo: TipoToast;
  acao?: { rotulo: string; onClick: () => void };
}

type Notificar = (texto: string, tipo?: TipoToast, acao?: { rotulo: string; onClick: () => void }) => void;

const ContextoToast = createContext<Notificar>(() => undefined);

export function useToast(): Notificar {
  return useContext(ContextoToast);
}

export function ProvedorToast({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const proximo = useRef(1);

  const notificar = useCallback<Notificar>((texto, tipo = 'sucesso', acao) => {
    const id = proximo.current++;
    setToasts((l) => [...l.slice(-3), { id, texto, tipo, acao }]);
    // Dispensa curta (3 s); erro fica 6 s; com ação (Desfazer), 10 s para a pessoa decidir.
    setTimeout(() => setToasts((l) => l.filter((t) => t.id !== id)), acao ? 10_000 : tipo === 'erro' ? 6000 : 3000);
  }, []);

  const valor = useMemo(() => notificar, [notificar]);

  return (
    <ContextoToast.Provider value={valor}>
      {children}
      <div className="toasts" role="status" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tipo}`} role={t.tipo === 'erro' ? 'alert' : undefined}>
            <span>{t.texto}</span>
            {t.acao && (
              <button
                type="button"
                className="toast-acao"
                onClick={() => {
                  setToasts((l) => l.filter((x) => x.id !== t.id));
                  t.acao?.onClick();
                }}
              >
                {t.acao.rotulo}
              </button>
            )}
            <button
              type="button"
              aria-label="Fechar aviso"
              onClick={() => setToasts((l) => l.filter((x) => x.id !== t.id))}
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </ContextoToast.Provider>
  );
}
