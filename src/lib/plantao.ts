// Escala de plantão (onda 4) — regras puras, sem dependência de UI.
//
// Quem está de plantão agora, quem é o próximo, troca de plantão entre
// técnicos e a atribuição automática: chamado urgente (crítica, ou alta sem
// técnico) nasce com o plantonista da equipe responsável.

import type { Chamado } from './domain';
import { equipeDoChamado, type AtribuicaoEquipe, type Equipe } from './equipes';

export interface TurnoPlantao {
  id: string;
  tecnico: string;
  equipeId: string;
  /** Início e fim do turno (ISO). */
  inicio: string;
  fim: string;
  observacao: string;
  /** Preenchido quando o turno foi assumido por troca. */
  trocadoCom?: string | null;
}

export function turnoAtivo(turno: TurnoPlantao, agora: Date = new Date()): boolean {
  const t = agora.getTime();
  return new Date(turno.inicio).getTime() <= t && t < new Date(turno.fim).getTime();
}

/** Plantonistas agora (um por equipe, normalmente). */
export function plantonistasAgora(turnos: TurnoPlantao[], agora: Date = new Date()): TurnoPlantao[] {
  return turnos.filter((t) => turnoAtivo(t, agora)).sort((a, b) => a.equipeId.localeCompare(b.equipeId));
}

/** Plantonista de uma equipe agora (null = ninguém escalado neste momento). */
export function plantonistaDaEquipe(turnos: TurnoPlantao[], equipeId: string, agora: Date = new Date()): TurnoPlantao | null {
  return turnos.find((t) => t.equipeId === equipeId && turnoAtivo(t, agora)) ?? null;
}

/** Próximos turnos a partir de agora, em ordem. */
export function proximosTurnos(turnos: TurnoPlantao[], agora: Date = new Date(), limite = 14): TurnoPlantao[] {
  return turnos
    .filter((t) => new Date(t.fim).getTime() > agora.getTime())
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
    .slice(0, limite);
}

/** Turnos que se sobrepõem ao informado na mesma equipe (conflito de escala). */
export function conflitosPlantao(turno: Pick<TurnoPlantao, 'id' | 'equipeId' | 'inicio' | 'fim'>, turnos: TurnoPlantao[]): TurnoPlantao[] {
  const inicio = new Date(turno.inicio).getTime();
  const fim = new Date(turno.fim).getTime();
  return turnos.filter((t) => {
    if (t.id === turno.id || t.equipeId !== turno.equipeId) return false;
    return inicio < new Date(t.fim).getTime() && new Date(t.inicio).getTime() < fim;
  });
}

export function validarTurno(turno: Pick<TurnoPlantao, 'id' | 'equipeId' | 'inicio' | 'fim' | 'tecnico'>, turnos: TurnoPlantao[]): string | null {
  if (!turno.tecnico.trim()) return 'Escolha o técnico do plantão.';
  if (new Date(turno.fim) <= new Date(turno.inicio)) return 'O plantão precisa terminar depois de começar.';
  const conflito = conflitosPlantao(turno, turnos)[0];
  if (conflito)
    return `Conflito: ${conflito.tecnico} já está de plantão nesta equipe nesse horário. Troque o plantão ou ajuste o horário.`;
  return null;
}

export function novoTurno(
  dados: { tecnico: string; equipeId: string; inicio: string; fim: string; observacao?: string },
  agora: Date = new Date(),
): TurnoPlantao {
  return {
    id: `pl-${agora.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    tecnico: dados.tecnico,
    equipeId: dados.equipeId,
    inicio: dados.inicio,
    fim: dados.fim,
    observacao: dados.observacao ?? '',
    trocadoCom: null,
  };
}

/** Troca de plantão: outra pessoa assume o turno; fica registrado com quem trocou. */
export function trocarPlantao(turnos: TurnoPlantao[], turnoId: string, novoTecnico: string): TurnoPlantao[] {
  return turnos.map((t) =>
    t.id === turnoId && t.tecnico !== novoTecnico
      ? { ...t, trocadoCom: t.tecnico, tecnico: novoTecnico }
      : t,
  );
}

/**
 * Para quem vai um chamado urgente recém-criado: o plantonista da equipe do
 * chamado; sem plantonista na equipe, qualquer plantonista agora; sem
 * ninguém de plantão, null (fica na fila, sem inventar responsável).
 * Só vale para prioridade crítica/alta e chamado ainda sem técnico.
 */
export function tecnicoDoPlantaoPara(
  chamado: Pick<Chamado, 'id' | 'categoria' | 'prioridade' | 'tecnico'>,
  turnos: TurnoPlantao[],
  equipes: Equipe[],
  atribuicoes: AtribuicaoEquipe[],
  agora: Date = new Date(),
): { tecnico: string; equipeNome: string } | null {
  if (chamado.tecnico) return null;
  if (chamado.prioridade !== 'critica' && chamado.prioridade !== 'alta') return null;
  const equipe = equipeDoChamado(chamado, equipes, atribuicoes);
  const daEquipe = equipe ? plantonistaDaEquipe(turnos, equipe.id, agora) : null;
  if (daEquipe && equipe) return { tecnico: daEquipe.tecnico, equipeNome: equipe.nome };
  const qualquer = plantonistasAgora(turnos, agora)[0];
  if (qualquer) {
    const nome = equipes.find((e) => e.id === qualquer.equipeId)?.nome ?? 'plantão';
    return { tecnico: qualquer.tecnico, equipeNome: nome };
  }
  return null;
}

/** Carga de plantão por técnico nos próximos 7 dias (horas escaladas). */
export function horasPlantaoPorTecnico(turnos: TurnoPlantao[], agora: Date = new Date()): { tecnico: string; horas: number; turnos: number }[] {
  const limite = agora.getTime() + 7 * 24 * 60 * 60 * 1000;
  const mapa = new Map<string, { horas: number; turnos: number }>();
  for (const t of turnos) {
    const inicio = Math.max(new Date(t.inicio).getTime(), agora.getTime());
    const fim = Math.min(new Date(t.fim).getTime(), limite);
    if (fim <= inicio) continue;
    const atual = mapa.get(t.tecnico) ?? { horas: 0, turnos: 0 };
    atual.horas += (fim - inicio) / 3_600_000;
    atual.turnos += 1;
    mapa.set(t.tecnico, atual);
  }
  return [...mapa.entries()]
    .map(([tecnico, v]) => ({ tecnico, horas: Math.round(v.horas * 10) / 10, turnos: v.turnos }))
    .sort((a, b) => b.horas - a.horas);
}

/**
 * Escala de exemplo viva: começa ontem e cobre 7 dias, um plantonista por
 * equipe por dia (18h–8h, fora do expediente), rodando entre os técnicos.
 * O turno de "agora" existe sempre que a demo é aberta fora do expediente;
 * em horário comercial, o próximo turno é o de hoje à noite — a tela mostra
 * os dois casos com honestidade.
 */
export function plantaoExemplo(agora: Date = new Date()): TurnoPlantao[] {
  const rodizio: Record<string, string[]> = {
    'eq-n1': ['João Prudencio', 'Beatriz Santos'],
    'eq-infra': ['Rafael Almeida', 'João Prudencio'],
    'eq-sistemas': ['Marina Costa', 'Beatriz Santos'],
  };
  const turnos: TurnoPlantao[] = [];
  for (let dia = -1; dia < 7; dia++) {
    for (const [equipeId, pessoas] of Object.entries(rodizio)) {
      const inicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + dia, 18, 0, 0, 0);
      const fim = new Date(inicio.getTime() + 14 * 60 * 60 * 1000); // 18h → 8h
      turnos.push({
        id: `pl-ex-${equipeId}-${dia + 1}`,
        tecnico: pessoas[((dia % pessoas.length) + pessoas.length) % pessoas.length],
        equipeId,
        inicio: inicio.toISOString(),
        fim: fim.toISOString(),
        observacao: dia === 0 ? 'Plantão noturno (18h–8h)' : '',
        trocadoCom: null,
      });
    }
  }
  return turnos;
}
