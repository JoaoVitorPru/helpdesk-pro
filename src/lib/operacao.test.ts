import { beforeEach, describe, expect, it, vi } from 'vitest';
import { novoRegistro } from './auditoria';
import { ID_REGRA_ESCALONAMENTO } from './regras';
import {
  LIMITE_LOG,
  auditarNoStorage,
  carregarEstatisticas,
  carregarOperacao,
  chaveOperacao,
  restaurarOperacao,
  salvarEstatisticas,
  salvarParte,
} from './operacao';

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
    expect(carregarOperacao('conta', agora).ativos).toEqual([]);
  });

  it('demo e conta não se misturam', () => {
    salvarParte('demo', 'macros', []);
    expect(carregarOperacao('demo', agora).macros).toEqual([]);
    expect(carregarOperacao('conta', agora).macros.length).toBeGreaterThan(0);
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
    const muitos = Array.from({ length: LIMITE_LOG + 50 }, (_, i) => ({ id: String(i) }));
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
