import { beforeEach, describe, expect, it, vi } from 'vitest';
import { novoRegistro } from './auditoria';
import { ID_REGRA_ESCALONAMENTO } from './regras';
import {
  LIMITE_LOG,
  auditarNoStorage,
  carregarOperacao,
  carregarParte,
  chaveOperacao,
  lerParteDaChave,
  restaurarOperacao,
  escopoDaConta,
  salvarParte,
} from './operacao';
import { carregarEstatisticas, salvarEstatisticas } from './estatisticasAjuda';

function storageEmMemoria(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

const agora = new Date(2026, 11, 23, 10);

beforeEach(() => {
  vi.stubGlobal('localStorage', storageEmMemoria());
});

describe('carregarOperacao', () => {
  it('demo começa com dados de exemplo; conta real começa sem equipamentos fictícios', () => {
    const demo = carregarOperacao('demo', agora);
    expect(demo.ativos.length).toBeGreaterThan(0);
    expect(demo.caixa).toHaveLength(5);
    expect(demo.politica.modo).toBe('corrido');
    expect(carregarOperacao(escopoDaConta('u1'), agora).ativos).toEqual([]);
  });

  it('demo e conta não se misturam', () => {
    salvarParte('demo', 'macros', []);
    expect(carregarOperacao('demo', agora).macros).toEqual([]);
    expect(carregarOperacao(escopoDaConta('u1'), agora).macros.length).toBeGreaterThan(0);
  });

  it('dado corrompido cai no padrão', () => {
    localStorage.setItem(chaveOperacao('demo', 'regras'), '{quebrado');
    localStorage.setItem(chaveOperacao('demo', 'politica'), JSON.stringify({ modo: 'outro' }));
    const op = carregarOperacao('demo', agora);
    expect(op.regras.length).toBeGreaterThan(1);
    expect(op.politica.modo).toBe('corrido');
  });

  it('a regra de sistema (escalonamento) é sempre recolocada', () => {
    salvarParte('demo', 'regras', []);
    expect(carregarOperacao('demo', agora).regras.map((r) => r.id)).toEqual([ID_REGRA_ESCALONAMENTO]);
  });
});

describe('salvar e restaurar', () => {
  it('logs são limitados', () => {
    const muitos = Array.from({ length: LIMITE_LOG + 50 }, (_, i) => ({
      id: String(i), regraId: 'r', regraNome: 'R', gatilho: 'sem_resposta', chamadoId: 'c1', chamadoCodigo: 'CH-1', em: '2026-12-23T10:00:00.000Z', efeitos: [], ignoradas: [],
    }));
    salvarParte('demo', 'execucoes', muitos as never);
    expect(carregarOperacao('demo', agora).execucoes).toHaveLength(LIMITE_LOG);
  });

  it('restaurar volta ao exemplo', () => {
    salvarParte('demo', 'ativos', []);
    expect(restaurarOperacao('demo', agora).ativos.length).toBeGreaterThan(0);
  });

  it('auditarNoStorage acumula com o mais novo primeiro', () => {
    const a = novoRegistro('sistema', 'automacao.executar', 'CH-1', '', agora);
    const b = novoRegistro('sistema', 'automacao.executar', 'CH-2', '', agora);
    auditarNoStorage('demo', [a]);
    const lista = auditarNoStorage('demo', [b]);
    expect(lista.map((r) => r.alvo)).toEqual(['CH-2', 'CH-1']);
  });

  it('estatísticas da central de ajuda persistem', () => {
    const s = carregarEstatisticas(agora);
    const id = Object.keys(s)[0];
    salvarEstatisticas({ ...s, [id]: { ...s[id], visualizacoes: 999 } });
    expect(carregarEstatisticas(agora)[id].visualizacoes).toBe(999);
  });
});

describe('Onda 2 (5.0) na persistência por escopo', () => {
  it('demo traz equipes com membros, contratos, horas e uma conversa simulada; conta começa limpa', () => {
    const demo = carregarOperacao('demo', agora);
    expect(demo.equipes.map((e) => e.nome)).toEqual(['Suporte N1', 'Infraestrutura', 'Sistemas', 'Recursos Humanos', 'Estrutura e salas', 'Financeiro']);
    expect(demo.equipes[0]!.membros.length).toBeGreaterThan(0);
    expect(demo.contratos.length).toBeGreaterThan(0);
    expect(demo.apontamentos.length).toBeGreaterThan(0);
    expect(demo.conversas).toHaveLength(1);
    expect(demo.conversas[0]!.origem).toBe('simulada');
    expect(demo.visoesRelatorio.length).toBeGreaterThan(0);
    const conta = carregarOperacao(escopoDaConta('u1'), agora);
    expect(conta.equipes.every((e) => e.membros.length === 0)).toBe(true);
    expect(conta.contratos).toEqual([]);
    expect(conta.apontamentos).toEqual([]);
    expect(conta.conversas).toEqual([]);
    expect(conta.aprovacoes).toEqual([]);
  });

  it('carregarParte lê só uma parte, com padrão quando vazio', () => {
    expect(carregarParte('demo', 'aprovacoes', agora)).toEqual([]);
    salvarParte('demo', 'aprovacoes', [{ chamadoCodigo: 'CH-1', tipo: 'acesso', etapas: [{ nome: 'Gestor', estado: 'pendente' }], criadaEm: '2026-12-23T10:00:00.000Z', origem: 'manual' }]);
    expect(carregarParte('demo', 'aprovacoes', agora)).toHaveLength(1);
  });

  it('lerParteDaChave reconhece só chaves deste escopo e valores válidos (sincronização entre abas)', () => {
    const chave = chaveOperacao('demo', 'conversas');
    expect(lerParteDaChave('demo', chave, '[]')).toEqual({ parte: 'conversas', valor: [] });
    expect(lerParteDaChave(escopoDaConta('u1'), chave, '[]')).toBeNull();
    expect(lerParteDaChave('demo', chave, '{quebrado')).toBeNull();
    expect(lerParteDaChave('demo', chave, '{}')).toBeNull();
    expect(lerParteDaChave('demo', 'outra-chave', '[]')).toBeNull();
  });
});
