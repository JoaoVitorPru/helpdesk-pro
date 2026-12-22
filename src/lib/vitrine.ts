// Números da tela de login, calculados dos chamados (seed/demo).
import { calcularMetricas, type Chamado } from './domain';

export interface NumerosVitrine {
  /** Chamados resolvidos ou fechados. */
  resolvidos: number;
  /** % dos encerrados dentro do SLA (arredondado), null se nenhum encerrado. */
  slaCumprido: number | null;
  /** Satisfação média 1–5 com uma casa, null se ninguém avaliou. */
  satisfacao: number | null;
  avaliacoes: number;
}

export function numerosVitrine(chamados: Chamado[], agora: Date = new Date()): NumerosVitrine {
  const m = calcularMetricas(chamados, agora);
  return {
    resolvidos: m.resolvidos + m.fechados,
    slaCumprido: m.percentualSlaCumprido === null ? null : Math.round(m.percentualSlaCumprido),
    satisfacao: m.satisfacaoMedia === null ? null : Math.round(m.satisfacaoMedia * 10) / 10,
    avaliacoes: m.avaliacoes,
  };
}
