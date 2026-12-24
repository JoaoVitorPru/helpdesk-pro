import { describe, expect, it } from 'vitest';
import { chamadoTeste, local } from './fabricaTeste';
import { EQUIPES_PADRAO } from './equipes';
import { criarAprovacao } from './aprovacoes';
import { conversaSimulada } from './chat';
import {
  BLOCOS,
  VISOES_PADRAO,
  intervaloDoPeriodo,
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
  it('filtra pelo período e respeita a ordem do catálogo de blocos', () => {
    const r = montarRelatorio(visao({ blocos: ['equipes', 'resumo'] }), dados(), agora);
    expect(r.secoes.map((s) => s.id)).toEqual(['resumo', 'equipes']);
    expect(r.secoes[0]!.linhas[0]).toEqual(['Chamados no período', 2]);
    expect(r.secoes[1]!.linhas).toEqual([
      ['Suporte N1', 1, 1, 1], // CH-2 (média, 24 h) aberto há 30 h: vencido
      ['Infraestrutura', 1, 0, 0],
      ['Sistemas', 0, 0, 0],
    ]);
  });

  it('horas: apontado no período contra o contrato; cliente sem contrato aparece', () => {
    const r = montarRelatorio(visao({ blocos: ['horas'], periodo: 'tudo' }), dados(), agora);
    expect(r.secoes[0]!.linhas).toEqual([
      ['Financeiro', '1 h 30 min', '10 h/mês', '15%'],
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
    expect(csv).toContain('Resumo\r\nIndicador;Valor\r\nChamados no período;0');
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
