// Fábrica de chamados para os testes unitários (não é importada pelo app).
import type { Chamado, Comentario } from './domain';

let seq = 0;

export function chamadoTeste(parcial: Partial<Chamado> = {}): Chamado {
  seq++;
  return {
    id: `c${seq}`,
    codigo: `CH-${1000 + seq}`,
    titulo: 'Chamado de teste',
    descricao: '',
    categoria: 'Outro',
    prioridade: 'media',
    status: 'aberto',
    solicitante: 'Ana Souza',
    departamento: 'Financeiro',
    tecnico: null,
    criadoEm: '2026-01-01T10:00:00.000Z',
    atualizadoEm: '2026-01-01T10:00:00.000Z',
    resolvidoEm: null,
    reaberturas: 0,
    resolucoes: 0,
    comentarios: [],
    historico: [],
    satisfacao: null,
    ...parcial,
  };
}

export function comentarioTeste(parcial: Partial<Comentario> = {}): Comentario {
  seq++;
  return {
    id: `cm${seq}`,
    autor: 'Carlos Mendes',
    papel: 'tecnico',
    texto: 'Olá!',
    criadoEm: '2026-01-01T11:00:00.000Z',
    anexos: [],
    ...parcial,
  };
}

/** Data local (mês 1–12) — evita depender do fuso da máquina que roda os testes. */
export function local(ano: number, mes: number, dia: number, hora = 0, minuto = 0): Date {
  return new Date(ano, mes - 1, dia, hora, minuto);
}
