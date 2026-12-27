import { useEffect, useState } from 'react';

/**
 * Anima um número de onde estava até `alvo` (ease-out). Com prefers-reduced-motion,
 * devolve o valor final direto.
 */
export function useContagem(alvo: number): number {
  // Sem count-up em métrica: animar passando por valores falsos faz quem lê
  // rápido (ou usa leitor de tela) receber número errado (rodada 3 nº 36).
  return Number.isFinite(alvo) ? alvo : 0;
}

/** true depois que a página rolou mais que `limite` px. */
export function useRolouAlem(limite = 600): boolean {
  const [passou, setPassou] = useState(false);
  useEffect(() => {
    const aoRolar = () => setPassou(window.scrollY > limite);
    aoRolar();
    window.addEventListener('scroll', aoRolar, { passive: true });
    return () => window.removeEventListener('scroll', aoRolar);
  }, [limite]);
  return passou;
}

interface EventoAntesDeInstalar extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type EstadoInstalacao = 'instalado' | 'pronto' | 'ios' | 'indisponivel';

function jaInstalado(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

function ehIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

/**
 * Instalação do PWA: 'pronto' quando o navegador oferece o prompt nativo
 * (Chrome/Android), 'ios' quando é iPhone/iPad (instalação manual pelo
 * Compartilhar), 'instalado' se já roda como app e 'indisponivel' no resto.
 */
export function useInstalacaoPwa(): { estado: EstadoInstalacao; instalar: () => Promise<boolean> } {
  const [evento, setEvento] = useState<EventoAntesDeInstalar | null>(null);
  const [instalado, setInstalado] = useState(jaInstalado);

  useEffect(() => {
    const aoOferecer = (e: Event) => {
      e.preventDefault();
      setEvento(e as EventoAntesDeInstalar);
    };
    const aoInstalar = () => {
      setInstalado(true);
      setEvento(null);
    };
    window.addEventListener('beforeinstallprompt', aoOferecer);
    window.addEventListener('appinstalled', aoInstalar);
    return () => {
      window.removeEventListener('beforeinstallprompt', aoOferecer);
      window.removeEventListener('appinstalled', aoInstalar);
    };
  }, []);

  const estado: EstadoInstalacao = instalado
    ? 'instalado'
    : evento
      ? 'pronto'
      : ehIos()
        ? 'ios'
        : 'indisponivel';

  async function instalar(): Promise<boolean> {
    if (!evento) return false;
    await evento.prompt();
    const escolha = await evento.userChoice;
    setEvento(null);
    if (escolha.outcome === 'accepted') setInstalado(true);
    return escolha.outcome === 'accepted';
  }

  return { estado, instalar };
}
