import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FILTROS_VAZIOS, type FiltroSalvo } from './domain';
import {
  carregarFiltrosSalvos,
  carregarVotosAjuda,
  chaveFiltrosSalvos,
  chaveVotosAjuda,
  escopoDaPessoa,
  gravarFiltrosSalvos,
  gravarVotosAjuda,
} from './armazenamento';

function storageEmMemoria(): Storage {
  const mapa = new Map<string, string>();
  return {
    get length() { return mapa.size; },
    clear: () => mapa.clear(),
    getItem: (k) => mapa.get(k) ?? null,
    key: (i) => [...mapa.keys()][i] ?? null,
    removeItem: (k) => { mapa.delete(k); },
    setItem: (k, v) => { mapa.set(k, String(v)); },
  } as Storage;
}

const filtro = (nome: string): FiltroSalvo => ({
  id: `fs-${nome}`,
  nome,
  filtros: { ...FILTROS_VAZIOS, busca: nome },
});

beforeEach(() => {
  vi.stubGlobal('localStorage', storageEmMemoria());
});

describe('escopoDaPessoa', () => {
  it('conta real pelo id, demo pelo cargo (estável ao renomear), público sem login', () => {
    expect(escopoDaPessoa({ id: 'uuid-1', nome: 'Ana' })).toBe('conta:uuid-1');
    expect(escopoDaPessoa({ nome: 'Beatriz Santos', cargo: 'atendente' })).toBe('demo:atendente');
    expect(escopoDaPessoa({ nome: 'Beatriz Renomeada', cargo: 'atendente' })).toBe('demo:atendente');
    expect(escopoDaPessoa(null)).toBe('publico');
  });
});

describe('filtros salvos por escopo+pessoa', () => {
  it('filtro de uma pessoa não aparece para outra nem para a demo', () => {
    gravarFiltrosSalvos('conta:uuid-1', [filtro('meus')]);
    expect(carregarFiltrosSalvos('conta:uuid-1').map((f) => f.nome)).toEqual(['meus']);
    expect(carregarFiltrosSalvos('conta:uuid-2')).toEqual([]);
    expect(carregarFiltrosSalvos('demo:admin')).toEqual([]);
  });

  it('chave global antiga só é adotada pela demonstração, nunca pela conta real', () => {
    localStorage.setItem(
      'helpdesk-pro-filtros-salvos-v1',
      JSON.stringify([filtro('legado')]),
    );
    // Conta real primeiro: não importa o legado (nem o apaga).
    expect(carregarFiltrosSalvos('conta:uuid-1')).toEqual([]);
    expect(localStorage.getItem('helpdesk-pro-filtros-salvos-v1')).not.toBeNull();
    // Demonstração adota e a chave global some.
    expect(carregarFiltrosSalvos('demo:admin').map((f) => f.nome)).toEqual(['legado']);
    expect(localStorage.getItem('helpdesk-pro-filtros-salvos-v1')).toBeNull();
    expect(localStorage.getItem(chaveFiltrosSalvos('demo:admin'))).not.toBeNull();
  });
});

describe('votos da central de ajuda por escopo+pessoa', () => {
  it('voto de uma conta não bloqueia outra pessoa nem o público', () => {
    gravarVotosAjuda('conta:uuid-1', { 'art-1': 'sim' });
    expect(carregarVotosAjuda('conta:uuid-1')).toEqual({ 'art-1': 'sim' });
    expect(carregarVotosAjuda('conta:uuid-2')).toEqual({});
    expect(carregarVotosAjuda('demo:atendente')).toEqual({});
    expect(carregarVotosAjuda('publico')).toEqual({});
    expect(localStorage.getItem(chaveVotosAjuda('conta:uuid-1'))).not.toBeNull();
  });

  it('voto legado global fica com o público; conta/demo não herdam', () => {
    localStorage.setItem('helpdesk-pro-ajuda-votos', JSON.stringify(['art-1', 'art-2']));
    localStorage.setItem('helpdesk-pro-ajuda-votos:art-1', 'sim');
    localStorage.setItem('helpdesk-pro-ajuda-votos:art-2', 'nao');
    expect(carregarVotosAjuda('conta:uuid-1')).toEqual({});
    expect(carregarVotosAjuda('publico')).toEqual({ 'art-1': 'sim', 'art-2': 'nao' });
    expect(localStorage.getItem('helpdesk-pro-ajuda-votos')).toBeNull();
    expect(localStorage.getItem('helpdesk-pro-ajuda-votos:art-1')).toBeNull();
  });
});
