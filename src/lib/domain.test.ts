import { describe, expect, it } from 'vitest';
import {
  aplicarTransicao,
  calcularMetricas,
  estadoSla,
  filtrarChamados,
  prazoSla,
  transicaoValida,
  type Chamado,
} from './domain';

const base: Chamado = {
  id: '1',
  codigo: 'CH-1001',
  titulo: 'Outlook não sincroniza',
  descricao: 'Pede senha toda hora',
  categoria: 'Microsoft 365',
  prioridade: 'alta',
  status: 'aberto',
  solicitante: 'Fernanda Rocha',
  departamento: 'Financeiro',
  tecnico: null,
  criadoEm: '2026-12-22T08:00:00.000Z',
  atualizadoEm: '2026-12-22T08:00:00.000Z',
  resolvidoEm: null,
  comentarios: [],
  historico: [],
};

describe('SLA', () => {
  it('calcula o prazo pela prioridade (alta = 8h)', () => {
    expect(prazoSla(base).toISOString()).toBe('2026-12-22T16:00:00.000Z');
  });

  it('crítica vence em 4h e baixa em 72h', () => {
    expect(prazoSla({ ...base, prioridade: 'critica' }).toISOString()).toBe(
      '2026-12-22T12:00:00.000Z',
    );
    expect(prazoSla({ ...base, prioridade: 'baixa' }).toISOString()).toBe(
      '2026-12-25T08:00:00.000Z',
    );
  });

  it('marca dentro, risco (>=75%) e vencido', () => {
    expect(estadoSla(base, new Date('2026-12-22T10:00:00Z'))).toBe('dentro');
    expect(estadoSla(base, new Date('2026-12-22T14:30:00Z'))).toBe('risco');
    expect(estadoSla(base, new Date('2026-12-22T17:00:00Z'))).toBe('vencido');
  });

  it('encerrado dentro do prazo é cumprido; fora é estourado', () => {
    const noPrazo = { ...base, status: 'resolvido' as const, resolvidoEm: '2026-12-22T12:00:00Z' };
    const fora = { ...base, status: 'fechado' as const, resolvidoEm: '2026-12-23T12:00:00Z' };
    expect(estadoSla(noPrazo)).toBe('cumprido');
    expect(estadoSla(fora)).toBe('estourado');
  });
});

describe('transições de status', () => {
  it('aceita o fluxo aberto → em atendimento → resolvido → fechado', () => {
    expect(transicaoValida('aberto', 'em_atendimento')).toBe(true);
    expect(transicaoValida('em_atendimento', 'resolvido')).toBe(true);
    expect(transicaoValida('resolvido', 'fechado')).toBe(true);
  });

  it('rejeita pular etapas e sair de fechado para resolvido', () => {
    expect(transicaoValida('aberto', 'resolvido')).toBe(false);
    expect(transicaoValida('fechado', 'resolvido')).toBe(false);
    expect(() => aplicarTransicao(base, 'resolvido')).toThrow();
  });

  it('registra resolvidoEm e histórico ao resolver; reabrir limpa', () => {
    const emAtendimento = aplicarTransicao(base, 'em_atendimento', new Date('2026-12-22T09:00:00Z'));
    const resolvido = aplicarTransicao(emAtendimento, 'resolvido', new Date('2026-12-22T11:00:00Z'));
    expect(resolvido.resolvidoEm).toBe('2026-12-22T11:00:00.000Z');
    expect(resolvido.historico).toHaveLength(2);
    const reaberto = aplicarTransicao(resolvido, 'em_atendimento', new Date('2026-12-22T12:00:00Z'));
    expect(reaberto.resolvidoEm).toBeNull();
  });

  it('não muta o chamado original', () => {
    aplicarTransicao(base, 'em_atendimento');
    expect(base.status).toBe('aberto');
  });
});

describe('métricas', () => {
  const resolvido: Chamado = {
    ...base,
    id: '2',
    status: 'resolvido',
    criadoEm: '2026-12-20T08:00:00.000Z',
    resolvidoEm: '2026-12-20T12:00:00.000Z',
  };
  const vencido: Chamado = {
    ...base,
    id: '3',
    prioridade: 'critica',
    categoria: 'Rede',
    criadoEm: '2026-12-21T08:00:00.000Z',
  };

  it('conta status, SLA e tempo médio', () => {
    const m = calcularMetricas([base, resolvido, vencido], new Date('2026-12-22T10:00:00Z'));
    expect(m.total).toBe(3);
    expect(m.abertos).toBe(2);
    expect(m.resolvidos).toBe(1);
    expect(m.ativos).toBe(2);
    expect(m.slaVencidos).toBe(1);
    expect(m.tempoMedioResolucaoHoras).toBe(4);
    expect(m.percentualSlaCumprido).toBe(100);
    expect(m.porPrioridade.critica).toBe(1);
    expect(m.porCategoria.Rede).toBe(1);
  });

  it('sem chamados resolvidos, médias são nulas', () => {
    const m = calcularMetricas([base]);
    expect(m.tempoMedioResolucaoHoras).toBeNull();
    expect(m.percentualSlaCumprido).toBeNull();
  });
});

describe('filtros', () => {
  const outro: Chamado = {
    ...base,
    id: '9',
    codigo: 'CH-1009',
    titulo: 'Impressora atolando',
    categoria: 'Impressora',
    prioridade: 'baixa',
    status: 'fechado',
    solicitante: 'Carlos Mendes',
  };
  const lista = [outro, base];
  const semFiltro = {
    busca: '',
    status: 'todos' as const,
    prioridade: 'todas' as const,
    categoria: 'todas' as const,
    apenasAtivos: false,
  };

  it('busca por título, código e solicitante', () => {
    expect(filtrarChamados(lista, { ...semFiltro, busca: 'impressora' })).toHaveLength(1);
    expect(filtrarChamados(lista, { ...semFiltro, busca: 'CH-1001' })).toHaveLength(1);
    expect(filtrarChamados(lista, { ...semFiltro, busca: 'fernanda' })).toHaveLength(1);
  });

  it('filtra por status/prioridade e apenas ativos', () => {
    expect(filtrarChamados(lista, { ...semFiltro, status: 'fechado' })).toHaveLength(1);
    expect(filtrarChamados(lista, { ...semFiltro, apenasAtivos: true })).toHaveLength(1);
    expect(filtrarChamados(lista, { ...semFiltro, prioridade: 'alta' })[0].id).toBe('1');
  });

  it('ativos vêm antes de encerrados', () => {
    expect(filtrarChamados(lista, semFiltro)[0].status).toBe('aberto');
  });
});
