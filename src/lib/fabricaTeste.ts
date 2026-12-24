// Fábrica de chamados para os testes unitários (não é importada pelo app).
import type { Chamado, Comentario } from './domain';
import { instanteDeParedeSp } from './expediente';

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

/** Horário de parede de São Paulo (mês 1–12) — o expediente vale nesse fuso,
 *  então os testes falam a língua dele e não dependem da máquina. */
export function local(ano: number, mes: number, dia: number, hora = 0, minuto = 0): Date {
  return instanteDeParedeSp(ano, mes, dia, hora, minuto);
}
