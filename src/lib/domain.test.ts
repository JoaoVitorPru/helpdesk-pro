import { describe, expect, it } from 'vitest';
import {
  aplicarTransicao,
  calcularMetricas,
  estadoSla,
  filtrarChamados,
  filtrarPorPeriodo,
  inicioPeriodo,
  prazoSla,
  rankingTecnicos,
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
  reaberturas: 0,
  resolucoes: 0,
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

describe('período', () => {
  // 2026-12-22 é terça-feira; semana começa na segunda 2026-12-21.
  const agora = new Date(2026, 11, 22, 15, 30);

  it('calcula o início de hoje, semana (segunda), mês e tudo', () => {
    expect(inicioPeriodo('hoje', agora)).toEqual(new Date(2026, 11, 22));
    expect(inicioPeriodo('semana', agora)).toEqual(new Date(2026, 11, 21));
    expect(inicioPeriodo('mes', agora)).toEqual(new Date(2026, 11, 1));
    expect(inicioPeriodo('tudo', agora)).toBeNull();
  });

  it('domingo pertence à semana que começou na segunda anterior', () => {
    expect(inicioPeriodo('semana', new Date(2026, 11, 27, 10))).toEqual(new Date(2026, 11, 21));
  });

  it('filtra chamados criados dentro do período', () => {
    const lista = [
      { ...base, id: 'a', criadoEm: new Date(2026, 11, 22, 9).toISOString() },
      { ...base, id: 'b', criadoEm: new Date(2026, 11, 21, 9).toISOString() },
      { ...base, id: 'c', criadoEm: new Date(2026, 11, 10, 9).toISOString() },
      { ...base, id: 'd', criadoEm: new Date(2026, 10, 20, 9).toISOString() },
    ];
    expect(filtrarPorPeriodo(lista, 'hoje', agora).map((c) => c.id)).toEqual(['a']);
    expect(filtrarPorPeriodo(lista, 'semana', agora).map((c) => c.id)).toEqual(['a', 'b']);
    expect(filtrarPorPeriodo(lista, 'mes', agora).map((c) => c.id)).toEqual(['a', 'b', 'c']);
    expect(filtrarPorPeriodo(lista, 'tudo', agora)).toHaveLength(4);
  });
});

describe('reaberturas e novas métricas', () => {
  it('conta resoluções e reaberturas nas transições', () => {
    const emAtendimento = aplicarTransicao(base, 'em_atendimento');
    const resolvido = aplicarTransicao(emAtendimento, 'resolvido');
    expect(resolvido.resolucoes).toBe(1);
    expect(resolvido.reaberturas).toBe(0);
    const reaberto = aplicarTransicao(resolvido, 'em_atendimento');
    expect(reaberto.reaberturas).toBe(1);
    const resolvidoDeNovo = aplicarTransicao(reaberto, 'resolvido');
    expect(resolvidoDeNovo.resolucoes).toBe(2);
    const fechado = aplicarTransicao(resolvidoDeNovo, 'fechado');
    expect(fechado.reaberturas).toBe(1);
    const reabertoDoFechado = aplicarTransicao(fechado, 'aberto');
    expect(reabertoDoFechado.reaberturas).toBe(2);
  });

  it('calcula a taxa de reabertura e retorna null sem resoluções', () => {
    const lista = [
      { ...base, id: 'a', reaberturas: 1, resolucoes: 2 },
      { ...base, id: 'b', reaberturas: 0, resolucoes: 2 },
    ];
    const m = calcularMetricas(lista);
    expect(m.reaberturas).toBe(1);
    expect(m.resolucoes).toBe(4);
    expect(m.taxaReaberturaPercentual).toBe(25);
    expect(calcularMetricas([base]).taxaReaberturaPercentual).toBeNull();
  });

  it('conta chamados por dia da semana com segunda primeiro', () => {
    const lista = [
      { ...base, id: 'seg', criadoEm: new Date(2026, 11, 21, 9).toISOString() }, // segunda
      { ...base, id: 'ter1', criadoEm: new Date(2026, 11, 22, 9).toISOString() }, // terça
      { ...base, id: 'ter2', criadoEm: new Date(2026, 11, 22, 14).toISOString() },
      { ...base, id: 'dom', criadoEm: new Date(2026, 11, 27, 9).toISOString() }, // domingo
    ];
    expect(calcularMetricas(lista).porDiaSemana).toEqual([1, 2, 0, 0, 0, 0, 1]);
  });

  it('tempo médio por categoria ordena da maior média e ignora ativos', () => {
    const lista: Chamado[] = [
      {
        ...base, id: 'a', categoria: 'Rede', status: 'fechado',
        criadoEm: '2026-12-20T08:00:00.000Z', resolvidoEm: '2026-12-20T18:00:00.000Z',
      },
      {
        ...base, id: 'b', categoria: 'Impressora', status: 'resolvido',
        criadoEm: '2026-12-20T08:00:00.000Z', resolvidoEm: '2026-12-20T10:00:00.000Z',
      },
      {
        ...base, id: 'c', categoria: 'Impressora', status: 'fechado',
        criadoEm: '2026-12-20T08:00:00.000Z', resolvidoEm: '2026-12-20T14:00:00.000Z',
      },
      { ...base, id: 'd', categoria: 'Hardware', status: 'aberto' },
    ];
    expect(calcularMetricas(lista).tempoMedioPorCategoria).toEqual([
      { categoria: 'Rede', quantidade: 1, mediaHoras: 10 },
      { categoria: 'Impressora', quantidade: 2, mediaHoras: 4 },
    ]);
  });
});

describe('ranking de técnicos', () => {
  const agora = new Date(2026, 11, 22, 15, 30);
  const resolvidoEm = (id: string, tecnico: string | null, criado: Date, resolvido: Date): Chamado => ({
    ...base,
    id,
    tecnico,
    status: 'fechado',
    criadoEm: criado.toISOString(),
    resolvidoEm: resolvido.toISOString(),
  });
  const lista = [
    resolvidoEm('a', 'João Prudencio', new Date(2026, 11, 22, 8), new Date(2026, 11, 22, 10)),
    resolvidoEm('b', 'João Prudencio', new Date(2026, 11, 10, 8), new Date(2026, 11, 10, 12)),
    resolvidoEm('c', 'Marina Costa', new Date(2026, 11, 22, 8), new Date(2026, 11, 22, 9)),
    resolvidoEm('d', 'Marina Costa', new Date(2026, 11, 22, 9), new Date(2026, 11, 22, 13)),
    resolvidoEm('e', null, new Date(2026, 11, 22, 8), new Date(2026, 11, 22, 9)),
    { ...base, id: 'f', tecnico: 'Rafael Almeida', status: 'aberto' as const },
  ];

  it('conta resoluções do período pela data de resolução', () => {
    expect(rankingTecnicos(lista, 'hoje', agora)).toEqual([
      { tecnico: 'Marina Costa', resolvidos: 2, tempoMedioHoras: 2.5 },
      { tecnico: 'João Prudencio', resolvidos: 1, tempoMedioHoras: 2 },
    ]);
    const tudo = rankingTecnicos(lista, 'tudo', agora);
    // empate em resolvidos: menor tempo médio vem primeiro
    expect(tudo[0]).toEqual({ tecnico: 'Marina Costa', resolvidos: 2, tempoMedioHoras: 2.5 });
    expect(tudo[1]).toEqual({ tecnico: 'João Prudencio', resolvidos: 2, tempoMedioHoras: 3 });
    expect(tudo).toHaveLength(2); // sem técnico e ativo ficam fora
  });
});
