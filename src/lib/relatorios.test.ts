import { describe, expect, it } from 'vitest';
import { chamadoTeste, local } from './fabricaTeste';
import { EQUIPES_PADRAO } from './equipes';
import { criarAprovacao } from './aprovacoes';
import { conversaSimulada } from './chat';
import {
  BLOCOS,
  VISOES_PADRAO,
  dataDaAvaliacao,
  explicacaoSlaCumprido,
  intervaloDoPeriodo,
  mesesDoPeriodo,
  numerosDoPainel,
  montarRelatorio,
  relatorioParaCsv,
  rotuloPeriodo,
  validarVisao,
  type DadosRelatorio,
  type VisaoRelatorio,
} from './relatorios';

const agora = local(2026, 3, 20, 15);

function dados(): DadosRelatorio {
  return {
    chamados: [
      chamadoTeste({ codigo: 'CH-1', categoria: 'Rede', prioridade: 'alta', tecnico: 'Rafael', status: 'resolvido', criadoEm: local(2026, 3, 18, 9).toISOString(), resolvidoEm: local(2026, 3, 18, 12).toISOString(), satisfacao: 5 }),
      chamadoTeste({ codigo: 'CH-2', categoria: 'Windows', tecnico: null, criadoEm: local(2026, 3, 19, 9).toISOString() }),
      chamadoTeste({ codigo: 'CH-3', categoria: 'Windows', criadoEm: local(2026, 1, 5, 9).toISOString() }),
    ],
    equipes: EQUIPES_PADRAO,
    atribuicoes: [],
    contratos: [{ id: 'c', cliente: 'Financeiro', horasMes: 10 }],
    apontamentos: [
      { id: 'a', chamadoCodigo: 'CH-1', departamento: 'Financeiro', minutos: 90, tecnico: 'R', em: local(2026, 3, 18, 10).toISOString(), descricao: 'x' },
      { id: 'b', chamadoCodigo: 'CH-3', departamento: 'Marketing', minutos: 30, tecnico: 'R', em: local(2026, 1, 5, 10).toISOString(), descricao: 'x' },
    ],
    aprovacoes: [criarAprovacao('CH-2', 'compra', 'catálogo', agora)],
    conversas: [conversaSimulada(local(2026, 3, 19, 10))],
  };
}

const visao = (p: Partial<VisaoRelatorio>): VisaoRelatorio => ({ id: 'v', nome: 'Teste', blocos: ['resumo'], periodo: 'mes', ...p });

describe('período', () => {
  it('mês corrente e personalizado inclusivo', () => {
    expect(intervaloDoPeriodo({ periodo: 'mes' }, agora).inicio).toEqual(local(2026, 3, 1));
    const i = intervaloDoPeriodo({ periodo: 'personalizado', de: '2026-01-01', ate: '2026-01-31' }, agora);
    expect(i.inicio).toEqual(local(2026, 1, 1));
    // Fim do dia 31 no relógio de São Paulo (23:59 SP = 02:59 UTC do dia 1º).
    expect(i.fim).toEqual(new Date(local(2026, 1, 31, 23, 59).getTime() + 59_999));
    expect(rotuloPeriodo({ periodo: 'personalizado', de: '2026-01-01', ate: '2026-01-31' })).toBe('01/01/2026 a 31/01/2026');
    expect(rotuloPeriodo({ periodo: 'semana' })).toBe('Esta semana');
  });
});

describe('montarRelatorio', () => {
  it('bloco de vencidos lista cada chamado vencido agora (conteúdo da antiga folha)', () => {
    const r = montarRelatorio(visao({ blocos: ['vencidos'], periodo: 'semana' }), dados(), agora);
    expect(r.secoes[0]!.titulo).toBe('SLA vencidos (lista)');
    expect(r.secoes[0]!.linhas.map((l) => String(l[0]))).toEqual(['CH-3 · Chamado de teste', 'CH-2 · Chamado de teste']);
    expect(relatorioParaCsv(r)).toContain('CH-3');
  });

  it('filtra pelo período e respeita a ordem do catálogo de blocos', () => {
    const r = montarRelatorio(visao({ blocos: ['equipes', 'resumo'] }), dados(), agora);
    expect(r.secoes.map((s) => s.id)).toEqual(['resumo', 'equipes']);
    expect(r.secoes[0]!.linhas[0]).toEqual(['Chamados abertos no período', 2]);
    expect(r.secoes[1]!.linhas).toEqual([
      // Abertos no período: só CH-2. Ativos/vencidos AGORA: CH-2 e CH-3 (aberto em
      // janeiro e ainda parado) — backlog é foto de agora, não some pelo período.
      ['Suporte N1', 1, 2, 2],
      ['Infraestrutura', 1, 0, 0],
      ['Sistemas', 0, 0, 0],
    ]);
  });

  it('horas: apontado no período contra o contrato; cliente sem contrato aparece', () => {
    const r = montarRelatorio(visao({ blocos: ['horas'], periodo: 'tudo' }), dados(), agora);
    expect(r.secoes[0]!.linhas).toEqual([
      // 'tudo': de jan (1º apontamento) a mar = 3 meses de contrato, não "% de 1 mês".
      ['Financeiro', '1 h 30 min', '30 h (10 h/mês × 3 meses)', '5%'],
      ['Marketing', '30 min', 'sem contrato', '—'],
    ]);
  });

  it('aprovações, chat, satisfação e técnicos', () => {
    const r = montarRelatorio(visao({ blocos: ['aprovacoes', 'chat', 'satisfacao', 'tecnicos'] }), dados(), agora);
    const sec = Object.fromEntries(r.secoes.map((s) => [s.id, s.linhas]));
    expect(sec.aprovacoes![0]).toEqual(['Aguardando aprovação', 1]);
    expect(sec.chat).toContainEqual(['Com visitante simulado', 1]);
    expect(sec.satisfacao![0]).toEqual(['Média', '5,0']);
    expect(sec.tecnicos).toEqual([
      ['Rafael', 1, 1],
      ['Sem técnico', 1, 0],
    ]);
  });

  it('todos os blocos montam sem erro mesmo sem dados', () => {
    const vazio: DadosRelatorio = { chamados: [], equipes: [], atribuicoes: [], contratos: [], apontamentos: [], aprovacoes: [], conversas: [] };
    const r = montarRelatorio(visao({ blocos: BLOCOS.map((b) => b.id), periodo: 'tudo' }), vazio, agora);
    expect(r.secoes).toHaveLength(BLOCOS.length);
    expect(r.secoes.find((s) => s.id === 'categorias')!.linhas).toEqual([]);
  });
});

describe('CSV', () => {
  it('título, período e seções separadas; ";" e células vazias tratadas', () => {
    const r = montarRelatorio(visao({ blocos: ['resumo', 'categorias'], periodo: 'personalizado', de: '2030-01-01', ate: '2030-01-02' }), dados(), agora);
    const csv = relatorioParaCsv(r);
    const linhas = csv.split('\r\n');
    expect(linhas[0]).toBe('Teste');
    expect(linhas[1]).toBe('Período: 01/01/2030 a 02/01/2030');
    expect(csv).toContain('Resumo\r\nIndicador;Valor\r\nChamados abertos no período;0');
    expect(csv).toContain('Por categoria\r\nCategoria;Chamados;% do total\r\nNenhum chamado no período.');
  });
});

describe('validarVisao', () => {
  it('nome, blocos, datas e duplicidade', () => {
    expect(validarVisao(visao({ nome: '' }), [])).toMatch(/nome/);
    expect(validarVisao(visao({ blocos: [] }), [])).toMatch(/bloco/);
    expect(validarVisao(visao({ periodo: 'personalizado' }), [])).toMatch(/datas/);
    expect(validarVisao(visao({ periodo: 'personalizado', de: '2026-02-01', ate: '2026-01-01' }), [])).toMatch(/depois/);
    expect(validarVisao(visao({ id: 'novo', nome: 'gestão MENSAL' }), VISOES_PADRAO)).toMatch(/Já existe/);
    expect(validarVisao(visao({}), VISOES_PADRAO)).toBeNull();
  });
});

describe('cada bloco pelo seu fato (datas cruzando o mês)', () => {
  // Agora: 15/jan/2027. Período "mês" = janeiro.
  const agoraJan = local(2027, 1, 15, 12);
  const dezResolvidoJan = chamadoTeste({
    codigo: 'CH-DJ', tecnico: 'Rafael', status: 'resolvido', prioridade: 'baixa',
    criadoEm: local(2026, 12, 31, 9).toISOString(), resolvidoEm: local(2027, 1, 2, 9).toISOString(), satisfacao: 2, // 48 h: no prazo (baixa, 72 h)
    historico: [{ id: 'av', descricao: 'Atendimento avaliado pelo solicitante: 2 de 5 (Ruim)', criadoEm: local(2027, 1, 4, 10).toISOString() }],
  });
  const janAberto = chamadoTeste({ codigo: 'CH-JA', criadoEm: local(2027, 1, 10, 9).toISOString() });
  const janAguardando = chamadoTeste({ codigo: 'CH-JW', status: 'aguardando_solicitante', criadoEm: local(2027, 1, 12, 9).toISOString(), pausasSla: [{ inicio: local(2027, 1, 12, 10).toISOString(), fim: null }] });
  const janEmAtend = chamadoTeste({ codigo: 'CH-JE', status: 'em_atendimento', criadoEm: local(2027, 1, 14, 9).toISOString() });
  const janFechado = chamadoTeste({ codigo: 'CH-JF', status: 'fechado', criadoEm: local(2027, 1, 2, 9).toISOString(), resolvidoEm: null });
  // Aberto em novembro e ainda parado: backlog de agora.
  const novParado = chamadoTeste({ codigo: 'CH-NP', criadoEm: local(2026, 11, 5, 9).toISOString() });
  const d = (): DadosRelatorio => ({
    chamados: [dezResolvidoJan, janAberto, janAguardando, janEmAtend, janFechado, novParado],
    equipes: [], atribuicoes: [], contratos: [], apontamentos: [], aprovacoes: [], conversas: [],
  });

  it('criado em dezembro e resolvido em janeiro conta como resolvido em janeiro (não em dezembro)', () => {
    const jan = montarRelatorio(visao({ blocos: ['resumo', 'tecnicos', 'sla'] }), d(), agoraJan);
    const resumo = Object.fromEntries(jan.secoes[0].linhas.map((l) => [l[0], l[1]]));
    expect(resumo['Resolvidos no período (pela data da resolução)']).toBe(1);
    expect(jan.secoes.find((x) => x.id === 'tecnicos')!.linhas).toContainEqual(['Rafael', 0, 1]);
    const sla = Object.fromEntries(jan.secoes.find((x) => x.id === 'sla')!.linhas.map((l) => [l[0], l[1]]));
    expect(sla['Resolvidos no prazo (no período)']).toBe(1);
    // Dezembro (personalizado): abriu ali, mas a resolução não é de dezembro.
    const dez = montarRelatorio(visao({ blocos: ['resumo'], periodo: 'personalizado', de: '2026-12-01', ate: '2026-12-31' }), d(), agoraJan);
    const rDez = Object.fromEntries(dez.secoes[0].linhas.map((l) => [l[0], l[1]]));
    expect(rDez['Chamados abertos no período']).toBe(1);
    expect(rDez['Resolvidos no período (pela data da resolução)']).toBe(0);
  });

  it('resumo: as linhas de status (com "Aguardando solicitante") fecham a soma com o total', () => {
    const r = montarRelatorio(visao({ blocos: ['resumo'] }), d(), agoraJan);
    const linhas = Object.fromEntries(r.secoes[0].linhas.map((l) => [l[0], l[1]]));
    expect(linhas['Aguardando solicitante']).toBe(1);
    const soma = ['Abertos', 'Em atendimento', 'Aguardando solicitante', 'Resolvidos', 'Fechados'].reduce((t, k) => t + Number(linhas[k]), 0);
    expect(soma).toBe(linhas['Chamados abertos no período']);
    expect(linhas['Chamados abertos no período']).toBe(4);
    expect(Object.keys(linhas)).toContain('Tempo médio de resolução (inclui espera do solicitante)');
  });

  it('satisfação pela data da avaliação; sem evento, cai na data de resolução', () => {
    expect(dataDaAvaliacao(dezResolvidoJan)).toBe(local(2027, 1, 4, 10).toISOString());
    const semEvento = { ...dezResolvidoJan, historico: [] };
    expect(dataDaAvaliacao(semEvento)).toBe(dezResolvidoJan.resolvidoEm);
    expect(dataDaAvaliacao({ ...dezResolvidoJan, satisfacao: null })).toBeNull();
    const jan = montarRelatorio(visao({ blocos: ['satisfacao'] }), d(), agoraJan);
    expect(jan.secoes[0].linhas[0]).toEqual(['Média', '2,0']);
  });

  it('backlog é foto de agora: o parado desde novembro aparece em janeiro', () => {
    const r = montarRelatorio(visao({ blocos: ['sla'] }), d(), agoraJan);
    const sla = Object.fromEntries(r.secoes[0].linhas.map((l) => [l[0], l[1]]));
    expect(sla['Vencidos (ativos agora)']).toBeGreaterThanOrEqual(2); // CH-NP e CH-JA (média, abertos há dias)
  });

  it('painel Hoje: vencido de ontem conta em "vencidos agora" mesmo no período "Hoje"', () => {
    const ontem = chamadoTeste({ criadoEm: new Date(agoraJan.getTime() - 30 * 3_600_000).toISOString() });
    const n = numerosDoPainel([ontem], 'hoje', agoraJan);
    expect(n.criados.total).toBe(0);
    expect(n.agora.slaVencidos).toBe(1);
    expect(n.agora.ativos).toBe(1);
  });

  it('title do SLA cumprido é a mesma conta (fechado sem resolução fora do denominador)', () => {
    const n = numerosDoPainel(d().chamados, 'mes', agoraJan);
    expect(n.resolvidos.slaCumpridos).toBe(1);
    expect(n.resolvidos.slaEncerrados).toBe(1);
    expect(n.resolvidos.percentualSlaCumprido).toBe(100);
    expect(explicacaoSlaCumprido(n.resolvidos)).toBe('1 resolvidos no prazo ÷ 1 resolvidos no período (fechado sem resolução não entra na conta)');
    // O fechado sem resolução existe no período, mas não entra na conta.
    expect(n.criados.fechados).toBe(1);
  });
});

describe('horas por contrato proporcionais ao período', () => {
  it('mês = 1; personalizado de 2 meses = 2; nunca >100% por artefato de período', () => {
    expect(mesesDoPeriodo(intervaloDoPeriodo({ periodo: 'mes' }, agora), null, agora)).toBeCloseTo(1, 3);
    expect(mesesDoPeriodo(intervaloDoPeriodo({ periodo: 'personalizado', de: '2026-01-01', ate: '2026-02-28' }, agora), null, agora)).toBeCloseTo(2, 3);
    expect(mesesDoPeriodo({ inicio: null, fim: null }, null, agora)).toBeNull();
    // 10 h/mês e 8 h apontadas por mês durante 3 meses: 80%, não 240%.
    const aps = [1, 2, 3].map((mes) => ({ id: `a${mes}`, chamadoCodigo: 'CH-1', departamento: 'Financeiro', contratoId: 'c', minutos: 480, tecnico: 'R', em: local(2026, mes, 10, 10).toISOString(), descricao: 'x' }));
    const r = montarRelatorio(visao({ blocos: ['horas'], periodo: 'tudo' }), { ...dados(), apontamentos: aps }, agora);
    expect(r.secoes[0].cabecalho).toEqual(['Cliente', 'Apontado no período', 'Contratado no período', '% do contratado']);
    expect(r.secoes[0].linhas[0]).toEqual(['Financeiro', '24 h', '30 h (10 h/mês × 3 meses)', '80%']);
  });
});
