import { describe, expect, it } from 'vitest';
import {
  horasPlantaoPorTecnico,
  novoTurno,
  plantaoExemplo,
  plantonistaDaEquipe,
  plantonistasAgora,
  proximosTurnos,
  tecnicoDoPlantaoPara,
  trocarPlantao,
  turnoAtivo,
  validarTurno,
} from './plantao';
import { EQUIPES_PADRAO } from './equipes';
import type { Chamado } from './domain';

const NOITE = new Date('2026-12-23T21:00:00'); // quarta, 21h: plantão noturno ativo
const DIA = new Date('2026-12-23T10:00:00'); // quarta, 10h: expediente, sem plantão

function chamadoUrgente(parcial: Partial<Chamado>): Chamado {
  return {
    id: 'ch-x',
    codigo: 'CH-9999',
    titulo: 'Servidor fora do ar',
    descricao: 'x',
    categoria: 'Rede',
    prioridade: 'critica',
    status: 'aberto',
    solicitante: 'Fernanda Rocha',
    departamento: 'Financeiro',
    tecnico: null,
    criadoEm: NOITE.toISOString(),
    atualizadoEm: NOITE.toISOString(),
    resolvidoEm: null,
    reaberturas: 0,
    resolucoes: 0,
    comentarios: [],
    historico: [],
    ...parcial,
  };
}

describe('escala de plantão', () => {
  it('à noite há um plantonista por equipe; de dia, ninguém', () => {
    const turnos = plantaoExemplo(NOITE);
    expect(plantonistasAgora(turnos, NOITE)).toHaveLength(3);
    expect(plantonistasAgora(turnos, DIA)).toHaveLength(0);
    expect(plantonistaDaEquipe(turnos, 'eq-infra', NOITE)?.tecnico).toBeTruthy();
    expect(proximosTurnos(turnos, DIA)[0].inicio > DIA.toISOString()).toBe(true);
  });

  it('turno ativo respeita início inclusive e fim exclusive', () => {
    const turno = novoTurno(
      { tecnico: 'João', equipeId: 'eq-n1', inicio: '2026-12-23T18:00:00', fim: '2026-12-24T08:00:00' },
      NOITE,
    );
    expect(turnoAtivo(turno, new Date('2026-12-23T18:00:00'))).toBe(true);
    expect(turnoAtivo(turno, new Date('2026-12-24T08:00:00'))).toBe(false);
  });

  it('valida conflito na mesma equipe e horário inválido', () => {
    const turnos = plantaoExemplo(NOITE);
    const ativo = plantonistasAgora(turnos, NOITE)[0];
    const conflito = novoTurno(
      { tecnico: 'Outra Pessoa', equipeId: ativo.equipeId, inicio: ativo.inicio, fim: ativo.fim },
      NOITE,
    );
    expect(validarTurno(conflito, turnos)).toMatch(/Conflito/);
    expect(validarTurno({ ...conflito, fim: conflito.inicio }, turnos)).toMatch(/terminar depois/);
    // Outra equipe no mesmo horário não é conflito.
    expect(validarTurno({ ...conflito, equipeId: 'eq-outra' }, turnos)).toBeNull();
  });

  it('troca de plantão registra com quem trocou', () => {
    const turnos = plantaoExemplo(NOITE);
    const ativo = plantonistasAgora(turnos, NOITE)[0];
    const trocados = trocarPlantao(turnos, ativo.id, 'Pessoa Sem Turno');
    const depois = trocados.find((t) => t.id === ativo.id)!;
    expect(depois.tecnico).toBe('Pessoa Sem Turno');
    expect(depois.trocadoCom).toBe(ativo.tecnico);
  });

  it('chamado urgente vai para o plantonista da equipe; normal ou já atribuído, não', () => {
    const turnos = plantaoExemplo(NOITE);
    const destino = tecnicoDoPlantaoPara(chamadoUrgente({}), turnos, EQUIPES_PADRAO, [], NOITE);
    expect(destino?.equipeNome).toBe('Infraestrutura'); // categoria Rede
    expect(destino?.tecnico).toBe(plantonistaDaEquipe(turnos, 'eq-infra', NOITE)?.tecnico);
    expect(tecnicoDoPlantaoPara(chamadoUrgente({ prioridade: 'media' }), turnos, EQUIPES_PADRAO, [], NOITE)).toBeNull();
    expect(tecnicoDoPlantaoPara(chamadoUrgente({ tecnico: 'João Prudencio' }), turnos, EQUIPES_PADRAO, [], NOITE)).toBeNull();
    // De dia, sem plantonista, não inventa responsável.
    expect(tecnicoDoPlantaoPara(chamadoUrgente({}), turnos, EQUIPES_PADRAO, [], DIA)).toBeNull();
  });

  it('horas de plantão da semana somam por técnico', () => {
    const carga = horasPlantaoPorTecnico(plantaoExemplo(NOITE), NOITE);
    expect(carga.length).toBeGreaterThan(0);
    for (const c of carga) expect(c.horas).toBeGreaterThan(0);
  });
});
