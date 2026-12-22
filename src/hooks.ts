import { useEffect, useRef, useState } from 'react';
import { prefereMenosMovimento } from './lib/util';

/**
 * Anima um número de onde estava até `alvo` (ease-out). Com prefers-reduced-motion,
 * devolve o valor final direto.
 */
export function useContagem(alvo: number, duracaoMs = 700): number {
  const [valor, setValor] = useState(() => (prefereMenosMovimento() ? alvo : 0));
  const atual = useRef(valor);

  useEffect(() => {
    const de = atual.current;
    if (prefereMenosMovimento() || de === alvo) {
      atual.current = alvo;
      const id = requestAnimationFrame(() => setValor(alvo));
      return () => cancelAnimationFrame(id);
    }
    const inicio = performance.now();
    let id = 0;
    const passo = (t: number) => {
      const p = Math.min(1, (t - inicio) / duracaoMs);
      const v = de + (alvo - de) * (1 - (1 - p) ** 3);
      atual.current = v;
      setValor(p >= 1 ? alvo : v);
      if (p < 1) id = requestAnimationFrame(passo);
    };
    id = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(id);
  }, [alvo, duracaoMs]);

  return valor;
}

/**
 * true durante `ms` depois que `chave` muda (e na montagem). Serve para mostrar um
 * skeleton breve ao trocar de tela; some sozinho, sem depender de nada externo.
 */
export function useEsqueletoBreve(chave: string, ms = 420): boolean {
  const [concluida, setConcluida] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setConcluida(chave), prefereMenosMovimento() ? Math.min(ms, 200) : ms);
    return () => clearTimeout(t);
  }, [chave, ms]);
  return concluida !== chave;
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
