import { describe, expect, it } from 'vitest';
import {
  CATEGORIAS,
  FILTROS_VAZIOS,
  aplicarTransicao,
  avaliarChamado,
  buscaGlobal,
  buscarArtigos,
  calcularMetricas,
  chamadosParaCsv,
  estadoSla,
  filtrarChamados,
  filtrarPorPeriodo,
  filtrosIguais,
  filtrosProntos,
  gerarCsv,
  inicioPeriodo,
  mediaSatisfacao,
  normalizarChamado,
  normalizarTexto,
  parsearConteudo,
  podeAvaliar,
  prazoSla,
  progressoSla,
  rankingTecnicos,
  resumoParaCsv,
  sugerirArtigos,
  transicaoValida,
  urlImagemSegura,
  validarImagem,
  type Chamado,
} from './domain';
import { ARTIGOS } from './artigos';
import { chamadosSeed } from './seed';
import { local } from './fabricaTeste';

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
  const agora = local(2026, 12, 22, 15, 30); // horário de São Paulo

  it('calcula o início de hoje, semana (segunda), mês e tudo', () => {
    expect(inicioPeriodo('hoje', agora)).toEqual(local(2026, 12, 22));
    expect(inicioPeriodo('semana', agora)).toEqual(local(2026, 12, 21));
    expect(inicioPeriodo('mes', agora)).toEqual(local(2026, 12, 1));
    expect(inicioPeriodo('tudo', agora)).toBeNull();
  });

  it('domingo pertence à semana que começou na segunda anterior', () => {
    expect(inicioPeriodo('semana', local(2026, 12, 27, 10))).toEqual(local(2026, 12, 21));
  });

  it('filtra chamados criados dentro do período', () => {
    const lista = [
      { ...base, id: 'a', criadoEm: local(2026, 12, 22, 9).toISOString() },
      { ...base, id: 'b', criadoEm: local(2026, 12, 21, 9).toISOString() },
      { ...base, id: 'c', criadoEm: local(2026, 12, 10, 9).toISOString() },
      { ...base, id: 'd', criadoEm: local(2026, 11, 20, 9).toISOString() },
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
      { ...base, id: 'seg', criadoEm: local(2026, 12, 21, 9).toISOString() }, // segunda
      { ...base, id: 'ter1', criadoEm: local(2026, 12, 22, 9).toISOString() }, // terça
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
  const agora = local(2026, 12, 22, 15, 30); // horário de São Paulo
  const resolvidoEm = (id: string, tecnico: string | null, criado: Date, resolvido: Date): Chamado => ({
    ...base,
    id,
    tecnico,
    status: 'fechado',
    criadoEm: criado.toISOString(),
    resolvidoEm: resolvido.toISOString(),
  });
  const lista = [
    resolvidoEm('a', 'Alex Ribeiro', new Date(2026, 11, 22, 8), new Date(2026, 11, 22, 10)),
    resolvidoEm('b', 'Alex Ribeiro', new Date(2026, 11, 10, 8), new Date(2026, 11, 10, 12)),
    resolvidoEm('c', 'Marina Costa', new Date(2026, 11, 22, 8), local(2026, 12, 22, 9)),
    resolvidoEm('d', 'Marina Costa', local(2026, 12, 22, 9), new Date(2026, 11, 22, 13)),
    resolvidoEm('e', null, new Date(2026, 11, 22, 8), local(2026, 12, 22, 9)),
    { ...base, id: 'f', tecnico: 'Rafael Almeida', status: 'aberto' as const },
  ];

  it('conta resoluções do período pela data de resolução', () => {
    expect(rankingTecnicos(lista, 'hoje', agora)).toEqual([
      { tecnico: 'Marina Costa', resolvidos: 2, tempoMedioHoras: 2.5 },
      { tecnico: 'Alex Ribeiro', resolvidos: 1, tempoMedioHoras: 2 },
    ]);
    const tudo = rankingTecnicos(lista, 'tudo', agora);
    // empate em resolvidos: menor tempo médio vem primeiro
    expect(tudo[0]).toEqual({ tecnico: 'Marina Costa', resolvidos: 2, tempoMedioHoras: 2.5 });
    expect(tudo[1]).toEqual({ tecnico: 'Alex Ribeiro', resolvidos: 2, tempoMedioHoras: 3 });
    expect(tudo).toHaveLength(2); // sem técnico e ativo ficam fora
  });
});

const resolvido: Chamado = {
  ...base,
  status: 'resolvido',
  resolvidoEm: '2026-12-22T10:00:00.000Z',
  resolucoes: 1,
};

describe('sugerirArtigos', () => {
  const sugerir = (titulo: string, descricao = '', categoria?: Chamado['categoria']) =>
    sugerirArtigos(ARTIGOS, { titulo, descricao, categoria });

  it('sugere o artigo do Outlook para "Outlook pede senha"', () => {
    const r = sugerir('Outlook pedindo senha toda hora', 'não sincroniza', 'Microsoft 365');
    expect(r[0].id).toBe('kb-outlook-senha');
  });

  it('ignora acentos e maiúsculas', () => {
    expect(sugerir('IMPRESSORA OFFLINE', 'nao imprime nada')[0].id).toBe('kb-impressora-offline');
    expect(sugerir('Wi-Fi caindo toda hora')[0].id).toBe('kb-wifi-caindo');
  });

  it('cobre os temas principais da base', () => {
    expect(sugerir('Conta bloqueada', 'minha senha expirou')[0].id).toBe('kb-senha-ad');
    expect(sugerir('Teams sem áudio', 'ninguém me ouve na reunião')[0].id).toBe('kb-teams-audio');
    expect(sugerir('VPN não conecta')[0].id).toBe('kb-vpn');
    expect(sugerir('OneDrive não sincroniza')[0].id).toBe('kb-onedrive-sync');
    expect(sugerir('Monitor com tela preta')[0].id).toBe('kb-monitor-sem-imagem');
    expect(sugerir('E-mail importante foi para o spam')[0].id).toBe('kb-email-spam');
    expect(sugerir('Computador muito lento e travando')[0].id).toBe('kb-windows-lento');
  });

  it('limita a 3 sugestões e respeita o máximo informado', () => {
    const texto = 'Outlook e Teams e OneDrive e Excel com e-mail lento travando sem sincronizar';
    expect(sugerir(texto).length).toBeLessThanOrEqual(3);
    expect(sugerirArtigos(ARTIGOS, { titulo: texto }, 1)).toHaveLength(1);
  });

  it('não sugere nada para texto sem relação ou vazio', () => {
    expect(sugerir('Preciso trocar a lâmpada queimada do corredor')).toEqual([]);
    expect(sugerir('')).toEqual([]);
    expect(sugerir('   ', '  ')).toEqual([]);
  });

  it('categoria sozinha não gera sugestão', () => {
    expect(sugerir('Preciso de ajuda urgente', '', 'Impressora')).toEqual([]);
  });

  it('não casa "ad" dentro de outras palavras', () => {
    expect(sugerir('Cadastro de adesivos')).toEqual([]);
  });
});

describe('base de conhecimento', () => {
  it('base completa: 40+ artigos com estrutura profissional em todos', () => {
    expect(ARTIGOS.length).toBeGreaterThanOrEqual(40);
    for (const a of ARTIGOS) {
      expect(a.palavrasChave.length).toBeGreaterThanOrEqual(5);
      const blocos = parsearConteudo(a.conteudo);
      expect(blocos.filter((b) => b.tipo === 'passo').length).toBeGreaterThanOrEqual(5);
      const secoes = blocos.filter((b) => b.tipo === 'secao').map((b) => b.rotulo);
      expect(secoes).toEqual(['Sintomas', 'Causa provável', 'Quando escalar']);
    }
    expect(new Set(ARTIGOS.map((a) => a.id)).size).toBe(ARTIGOS.length);
    expect(new Set(ARTIGOS.map((a) => a.titulo)).size).toBe(ARTIGOS.length);
  });

  it('cobre todas as categorias de suporte com pelo menos 2 artigos', () => {
    for (const c of CATEGORIAS.filter((c) => c !== 'Outro')) {
      expect(ARTIGOS.filter((a) => a.categoria === c).length, c).toBeGreaterThanOrEqual(2);
    }
  });

  it('sugestão acerta títulos típicos das categorias novas', () => {
    const casos: [string, string][] = [
      ['Recebi um e-mail suspeito pedindo senha', 'kb-email-phishing'],
      ['Cliquei num link estranho e digitei minha senha', 'kb-clicou-link-suspeito'],
      ['Ramal está mudo, sem tom de discagem', 'kb-ramal-sem-tom'],
      ['ERP muito lento para lançar pedido', 'kb-erp-lento'],
      ['Apaguei um arquivo importante, preciso recuperar', 'kb-recuperar-arquivo'],
      ['Papel atolado na impressora do financeiro', 'kb-papel-atolado'],
      ['Notebook não liga de jeito nenhum', 'kb-notebook-nao-liga'],
      ['Tela azul e o computador reiniciou sozinho', 'kb-tela-azul'],
      ['Caixa de e-mail cheia, não recebo mensagens', 'kb-caixa-email-cheia'],
      ['Troquei de celular e perdi o autenticador', 'kb-mfa-celular-novo'],
    ];
    for (const [titulo, id] of casos) {
      const r = sugerirArtigos(ARTIGOS, { titulo });
      expect(r.map((a) => a.id), titulo).toContain(id);
    }
  });

  it('busca por texto e filtra por categoria', () => {
    expect(buscarArtigos(ARTIGOS, 'vpn').map((a) => a.id)).toContain('kb-vpn');
    expect(buscarArtigos(ARTIGOS, 'IMPRESSÃO')[0].categoria).toBe('Impressora');
    const rede = buscarArtigos(ARTIGOS, '', 'Rede');
    expect(rede.length).toBeGreaterThanOrEqual(2);
    expect(rede.every((a) => a.categoria === 'Rede')).toBe(true);
    expect(buscarArtigos(ARTIGOS, 'zzzz inexistente')).toEqual([]);
  });

  it('parsearConteudo separa parágrafos de passos', () => {
    expect(parsearConteudo('Intro\n1. Primeiro\n2) Segundo\n\n')).toEqual([
      { tipo: 'texto', texto: 'Intro' },
      { tipo: 'passo', texto: 'Primeiro' },
      { tipo: 'passo', texto: 'Segundo' },
    ]);
  });

  it('normalizarTexto remove acentos', () => {
    expect(normalizarTexto('Impressão Ação')).toBe('impressao acao');
  });
});

describe('satisfação', () => {
  it('calcula média e quantidade ignorando chamados sem nota', () => {
    const lista = [
      { ...resolvido, satisfacao: 5 },
      { ...resolvido, id: '2', satisfacao: 4 },
      { ...resolvido, id: '3', satisfacao: null },
      { ...base, id: '4' },
    ];
    expect(mediaSatisfacao(lista)).toEqual({ media: 4.5, avaliacoes: 2 });
    expect(calcularMetricas(lista).satisfacaoMedia).toBe(4.5);
    expect(calcularMetricas(lista).avaliacoes).toBe(2);
  });

  it('sem avaliações a média é null', () => {
    expect(mediaSatisfacao([base, resolvido])).toEqual({ media: null, avaliacoes: 0 });
    expect(calcularMetricas([]).satisfacaoMedia).toBeNull();
  });

  it('ignora notas fora de 1–5 vindas de dados corrompidos', () => {
    expect(mediaSatisfacao([{ ...resolvido, satisfacao: 9 }, { ...resolvido, id: '2', satisfacao: 0 }]).avaliacoes).toBe(0);
  });

  it('avaliarChamado grava nota e histórico sem mutar o original', () => {
    const r = avaliarChamado(resolvido, 4, new Date('2026-12-22T11:00:00Z'));
    expect(r.satisfacao).toBe(4);
    expect(r.historico.at(-1)?.descricao).toContain('4 de 5');
    expect(resolvido.satisfacao).toBeUndefined();
  });

  it('rejeita nota inválida e chamado ainda ativo', () => {
    expect(() => avaliarChamado(resolvido, 0)).toThrow();
    expect(() => avaliarChamado(resolvido, 6)).toThrow();
    expect(() => avaliarChamado(resolvido, 3.5)).toThrow();
    expect(() => avaliarChamado(base, 5)).toThrow(/resolvidos ou fechados/);
  });

  it('só o solicitante avalia, e só depois de encerrado', () => {
    expect(podeAvaliar(resolvido, 'Fernanda Rocha')).toBe(true);
    expect(podeAvaliar(resolvido, 'Alex Ribeiro')).toBe(false);
    expect(podeAvaliar(base, 'Fernanda Rocha')).toBe(false);
  });

  it('o seed traz avaliações variadas apenas nos encerrados', () => {
    const seed = chamadosSeed();
    const notas = seed.filter((c) => c.satisfacao).map((c) => c.satisfacao);
    expect(new Set(notas).size).toBeGreaterThan(2);
    const ativosAvaliados = seed.filter(
      (c) => (c.status === 'aberto' || c.status === 'em_atendimento') && c.satisfacao,
    );
    expect(ativosAvaliados).toEqual([]);
  });
});

describe('filtros: semTecnico, urgentes e responsável', () => {
  const lista: Chamado[] = [
    { ...base, id: 'a', tecnico: null },
    { ...base, id: 'b', tecnico: 'Alex Ribeiro', prioridade: 'critica' },
    { ...base, id: 'c', tecnico: 'Alex Ribeiro', prioridade: 'baixa' },
    { ...base, id: 'd', tecnico: null, status: 'fechado', resolvidoEm: '2026-12-22T09:00:00Z' },
  ];
  const ids = (f: Partial<typeof FILTROS_VAZIOS>) =>
    filtrarChamados(lista, { ...FILTROS_VAZIOS, ...f })
      .map((c) => c.id)
      .sort();

  it('semTecnico mantém só chamados sem técnico', () => {
    expect(ids({ semTecnico: true })).toEqual(['a', 'd']);
    expect(ids({ semTecnico: true, apenasAtivos: true })).toEqual(['a']);
  });

  it('semTecnico ausente (objeto antigo de Filtros) não filtra', () => {
    const { semTecnico: _s, ...antigo } = FILTROS_VAZIOS;
    expect(filtrarChamados(lista, antigo)).toHaveLength(4);
  });

  it('"Meus urgentes" = ativos, alta/crítica, do responsável', () => {
    const [meusUrgentes, semTecnico] = filtrosProntos('Alex Ribeiro');
    expect(meusUrgentes.nome).toBe('Meus urgentes');
    expect(filtrarChamados(lista, meusUrgentes.filtros).map((c) => c.id)).toEqual(['b']);
    expect(semTecnico.nome).toBe('Sem técnico');
    expect(filtrarChamados(lista, semTecnico.filtros).map((c) => c.id)).toEqual(['a']);
  });

  it('responsável casa técnico ou solicitante', () => {
    expect(ids({ responsavel: 'Fernanda Rocha' })).toHaveLength(4);
    expect(ids({ responsavel: 'Outra Pessoa' })).toEqual([]);
  });

  it('filtrosIguais trata campos ausentes como padrão', () => {
    const { semTecnico: _s, urgentes: _u, responsavel: _r, ...antigo } = FILTROS_VAZIOS;
    expect(filtrosIguais(antigo, FILTROS_VAZIOS)).toBe(true);
    expect(filtrosIguais({ ...FILTROS_VAZIOS, semTecnico: true }, FILTROS_VAZIOS)).toBe(false);
  });
});

describe('gerarCsv', () => {
  it('separa por ponto e vírgula e termina linhas com CRLF', () => {
    expect(gerarCsv([['a', 'b'], [1, 2]])).toBe('a;b\r\n1;2');
  });

  it('escapa separador, aspas e quebras de linha', () => {
    expect(gerarCsv([['x;y', 'diz "oi"', 'linha1\nlinha2']])).toBe('"x;y";"diz ""oi""";"linha1\nlinha2"');
  });

  it('trata null/undefined como vazio e preserva zero', () => {
    expect(gerarCsv([[null, undefined, 0, '']])).toBe(';;0;');
  });

  it('neutraliza injeção de fórmula em textos, mas não em números', () => {
    expect(gerarCsv([['=1+1', '+cmd', '-x', '@soma', -5]])).toBe("'=1+1;'+cmd;'-x;'@soma;-5");
  });

  it('aceita outro separador', () => {
    expect(gerarCsv([['a;b', 'c,d']], ',')).toBe('a;b,"c,d"');
  });

  it('chamadosParaCsv gera cabeçalho e uma linha por chamado', () => {
    const csv = chamadosParaCsv(
      [{ ...resolvido, titulo: 'Erro; "grave"', tecnico: 'Marina Costa', satisfacao: 5 }],
      new Date('2026-12-22T12:00:00Z'),
    );
    const [cab, linha, resto] = csv.split('\r\n');
    expect(cab.startsWith('Código;Título;Categoria')).toBe(true);
    expect(linha).toContain('CH-1001');
    expect(linha).toContain('"Erro; ""grave"""');
    expect(linha).toContain('Resolvido');
    expect(linha).toContain('SLA cumprido');
    expect(linha.endsWith(';0;5;')).toBe(true); // + coluna Tags (vazia)
    expect(resto).toBeUndefined();
    expect(chamadosParaCsv([]).split('\r\n')).toHaveLength(1);
  });

  it('resumoParaCsv traz os indicadores do dashboard', () => {
    const m = calcularMetricas([{ ...resolvido, satisfacao: 4 }, base], new Date('2026-12-22T12:00:00Z'));
    const linhas = resumoParaCsv(m).split('\r\n');
    expect(linhas[0]).toBe('Indicador;Valor');
    expect(linhas).toContain('Total de chamados;2');
    expect(linhas).toContain('Satisfação média (1-5);4');
    expect(linhas).toContain('Avaliações;1');
    expect(linhas).toContain('Prioridade Alta;2');
    expect(linhas).toContain('Categoria Microsoft 365;2');
  });
});

describe('progressoSla', () => {
  it('mede a fração do prazo consumida (alta = 8h)', () => {
    expect(progressoSla(base, new Date('2026-12-22T08:00:00Z'))).toBe(0);
    expect(progressoSla(base, new Date('2026-12-22T12:00:00Z'))).toBe(0.5);
    expect(progressoSla(base, new Date('2026-12-22T20:00:00Z'))).toBe(1.5);
  });

  it('nunca é negativo e congela na resolução', () => {
    expect(progressoSla(base, new Date('2026-12-22T07:00:00Z'))).toBe(0);
    expect(progressoSla(resolvido, new Date('2026-12-30T00:00:00Z'))).toBe(0.25);
  });
});

describe('validarImagem', () => {
  it('aceita imagens até 5 MB', () => {
    expect(validarImagem({ type: 'image/png', size: 1024, name: 'a.png' })).toBeNull();
    expect(validarImagem({ type: 'image/jpeg', size: 5 * 1024 * 1024 })).toBeNull();
  });

  it('rejeita arquivos que não são imagem', () => {
    expect(validarImagem({ type: 'application/pdf', size: 10, name: 'x.pdf' })).toMatch(/não é uma imagem/);
    expect(validarImagem({ type: '', size: 10 })).not.toBeNull();
  });

  it('rejeita imagens acima de 5 MB', () => {
    expect(validarImagem({ type: 'image/png', size: 5 * 1024 * 1024 + 1, name: 'grande.png' })).toMatch(/5 MB/);
  });
});

describe('buscaGlobal', () => {
  const chamados = [base, { ...base, id: '2', codigo: 'CH-2002', titulo: 'Teclado quebrado' }];

  it('acha chamados por código ou título e artigos por título/palavra-chave', () => {
    expect(buscaGlobal(chamados, ARTIGOS, 'ch-2002')[0]).toMatchObject({ tipo: 'chamado', id: '2' });
    const outlook = buscaGlobal(chamados, ARTIGOS, 'outlook');
    expect(outlook.some((r) => r.tipo === 'chamado')).toBe(true);
    expect(outlook.filter((r) => r.tipo === 'artigo').length).toBeGreaterThanOrEqual(2);
    expect(buscaGlobal(chamados, ARTIGOS, 'spam')[0]).toMatchObject({ tipo: 'artigo' });
  });

  it('termo vazio não retorna nada e o máximo é respeitado', () => {
    expect(buscaGlobal(chamados, ARTIGOS, '  ')).toEqual([]);
    expect(buscaGlobal(chamados, ARTIGOS, 'e', 3).length).toBeLessThanOrEqual(3);
  });
});

describe('compatibilidade com dados antigos', () => {
  it('normalizarChamado completa campos novos sem perder os existentes', () => {
    const {
      reaberturas: _r,
      resolucoes: _s,
      ...antigo
    } = { ...resolvido, anexos: undefined, satisfacao: undefined } as Chamado;
    const n = normalizarChamado(antigo as Chamado);
    expect(n.reaberturas).toBe(0);
    expect(n.resolucoes).toBe(1);
    expect(n.anexos).toEqual([]);
    expect(n.satisfacao).toBeNull();
    expect(n.titulo).toBe(resolvido.titulo);
  });

  it('descarta nota inválida e completa anexos de comentários', () => {
    const n = normalizarChamado({
      ...base,
      satisfacao: 17,
      comentarios: [{ id: 'c', autor: 'X', papel: 'tecnico', texto: 't', criadoEm: base.criadoEm }],
    });
    expect(n.satisfacao).toBeNull();
    expect(n.comentarios[0].anexos).toEqual([]);
  });
});

describe('segurança de anexos (auditoria 23/12/2026)', () => {
  it('recusa SVG e tipos fora da lista fechada', () => {
    expect(validarImagem({ type: 'image/svg+xml', size: 100, name: 'x.svg' })).not.toBeNull();
    expect(validarImagem({ type: 'text/html', size: 100, name: 'x.html' })).not.toBeNull();
    expect(validarImagem({ type: 'image/png', size: 100, name: 'x.png' })).toBeNull();
    expect(validarImagem({ type: 'image/webp', size: 100, name: 'x.webp' })).toBeNull();
  });

  it('urlImagemSegura só aceita https do Storage, blob e data:image da lista', () => {
    expect(urlImagemSegura('https://exemplo.com/a.png')).toBe('');
    expect(urlImagemSegura('https://x.supabase.co/storage/v1/object/sign/anexos/a.png', 'x.supabase.co')).toContain('x.supabase.co');
    expect(urlImagemSegura('https://x.supabase.co/storage/v1/object/sign/anexos/a.png', 'outro.supabase.co')).toBe('');
    expect(urlImagemSegura('https://x.supabase.co/a.png', 'x.supabase.co')).toBe('');
    expect(urlImagemSegura('https://x.supabase.co/storage/v1/object/sign/anexos/a.png')).toBe('');
    expect(urlImagemSegura('data:image/png;base64,AAA')).toContain('data:image/png');
    expect(urlImagemSegura('javascript:alert(1)')).toBe('');
    expect(urlImagemSegura('data:text/html;base64,PHNjcmlwdD4=')).toBe('');
    expect(urlImagemSegura('data:image/svg+xml;base64,AAA')).toBe('');
    expect(urlImagemSegura('http://exemplo.com/a.png')).toBe('');
  });
});
