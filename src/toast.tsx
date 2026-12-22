import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

type TipoToast = 'sucesso' | 'info' | 'erro';
interface Toast {
  id: number;
  texto: string;
  tipo: TipoToast;
}

type Notificar = (texto: string, tipo?: TipoToast) => void;

const ContextoToast = createContext<Notificar>(() => undefined);

export function useToast(): Notificar {
  return useContext(ContextoToast);
}

export function ProvedorToast({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const proximo = useRef(1);

  const notificar = useCallback<Notificar>((texto, tipo = 'sucesso') => {
    const id = proximo.current++;
    setToasts((l) => [...l.slice(-3), { id, texto, tipo }]);
    setTimeout(() => setToasts((l) => l.filter((t) => t.id !== id)), tipo === 'erro' ? 6500 : 3800);
  }, []);

  const valor = useMemo(() => notificar, [notificar]);

  return (
    <ContextoToast.Provider value={valor}>
      {children}
      <div className="toasts" role="status" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tipo}`} role={t.tipo === 'erro' ? 'alert' : undefined}>
            <span>{t.texto}</span>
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
