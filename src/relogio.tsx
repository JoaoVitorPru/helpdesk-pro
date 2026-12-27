// Relógio do SLA fora da raiz (v8.17). Antes, um setInterval de 60 s no App
// trocava `agora` em estado e re-renderizava a árvore inteira a cada minuto.
// Agora o tique vive aqui: só quem mostra prazo/SLA assina (useAgora /
// comRelogio) e re-renderiza; os efeitos de regra/escalonamento/lembrete
// que precisam rodar a cada minuto assinam via useEfeitoPorMinuto — rodam
// no mesmo ritmo de antes, sem re-renderizar a tela.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type ComponentType,
  type DependencyList,
} from 'react';

export const INTERVALO_RELOGIO_MS = 60_000;

let atual = new Date();
const ouvintes = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function tique(): void {
  atual = new Date();
  for (const ouvinte of [...ouvintes]) ouvinte();
}

/** Assina o tique de 60 s. O primeiro assinante liga o relógio (e acerta a hora). */
export function assinarRelogio(ouvinte: () => void): () => void {
  if (!timer) {
    atual = new Date();
    timer = setInterval(tique, INTERVALO_RELOGIO_MS);
  }
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
    if (!ouvintes.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Hora do último tique (sem assinar: não re-renderiza ninguém). */
export const agoraDoRelogio = (): Date => atual;

/** Hora atual que re-renderiza SÓ o componente que chama, a cada minuto. */
export function useAgora(): Date {
  return useSyncExternalStore(assinarRelogio, agoraDoRelogio, agoraDoRelogio);
}

/**
 * Envolve uma tela que recebe `agora` por prop: o invólucro assina o relógio
 * e repassa a hora. A raiz renderiza `<TelaR …/>` sem `agora`; o tique
 * re-renderiza só esta tela, com as props do último render da raiz.
 */
export function comRelogio<P extends { agora: Date }>(Componente: ComponentType<P>): ComponentType<Omit<P, 'agora'>> {
  function ComRelogio(props: Omit<P, 'agora'>) {
    const agora = useAgora();
    return <Componente {...(props as P)} agora={agora} />;
  }
  ComRelogio.displayName = `ComRelogio(${Componente.displayName ?? Componente.name ?? 'Tela'})`;
  return ComRelogio;
}

/**
 * Efeito que roda quando `deps` mudam E a cada tique do relógio (como o
 * antigo `[..., agora]`), recebendo a hora do tique — sem estado na raiz.
 * Mesma semântica de limpeza: cada nova rodada (por deps ou por tique)
 * limpa a anterior; desmontar limpa a última.
 */
export function useEfeitoPorMinuto(efeito: (agora: Date) => void | (() => void), deps: DependencyList): void {
  const efeitoRef = useRef(efeito);
  useLayoutEffect(() => {
    efeitoRef.current = efeito;
  });
  const limpeza = useRef<(() => void) | void>(undefined);
  const rodar = useCallback(() => {
    const anterior = limpeza.current;
    limpeza.current = undefined;
    if (anterior) anterior();
    limpeza.current = efeitoRef.current(agoraDoRelogio());
  }, []);
  // Assina ANTES da primeira rodada: o primeiro assinante acerta a hora.
  useEffect(() => {
    const parar = assinarRelogio(rodar);
    return () => {
      parar();
      const anterior = limpeza.current;
      limpeza.current = undefined;
      if (anterior) anterior();
    };
  }, [rodar]);
  useEffect(() => {
    rodar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
