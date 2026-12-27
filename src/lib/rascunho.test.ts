import { describe, expect, it } from 'vitest';
import {
  PREFIXO_RASCUNHO,
  apagarRascunhosLegados,
  chaveRascunho,
  donoDoRascunho,
  gravarRascunho,
  lerRascunho,
  limparRascunhos,
} from './rascunho';

/** Storage em memória com a mesma interface do sessionStorage. */
function memoria(inicial: Record<string, string> = {}) {
  const m = new Map(Object.entries(inicial));
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    mapa: m,
  };
}

describe('chave de rascunho com escopo + pessoa', () => {
  it('pessoas diferentes na demo têm chaves diferentes', () => {
    const a = chaveRascunho(donoDoRascunho('demo', { nome: 'Fernanda Rocha' }), 'novo');
    const b = chaveRascunho(donoDoRascunho('demo', { nome: 'Alex Ribeiro' }), 'novo');
    expect(a).not.toBe(b);
    expect(a.startsWith(PREFIXO_RASCUNHO)).toBe(true);
  });

  it('mesma pessoa em escopos diferentes (demo × conta real) não compartilha', () => {
    const demo = donoDoRascunho('demo', { nome: 'João' });
    const conta = donoDoRascunho('conta:uuid-1', { id: 'uuid-1', nome: 'João' });
    expect(chaveRascunho(demo, 'novo')).not.toBe(chaveRascunho(conta, 'novo'));
    expect(conta).toContain('uuid-1');
  });

  it('alvo separa rascunhos do mesmo tipo (um por chamado/serviço)', () => {
    const dono = donoDoRascunho('demo', { nome: 'Fernanda Rocha' });
    expect(chaveRascunho(dono, 'comentario', 'c1')).not.toBe(chaveRascunho(dono, 'comentario', 'c2'));
    expect(chaveRascunho(dono, 'servico', 'sv-senha')).not.toBe(chaveRascunho(dono, 'comentario', 'sv-senha'));
  });

  it('caractere especial no nome não cria colisão entre tipo e alvo', () => {
    const k1 = chaveRascunho('demo|a:novo', 'chat');
    const k2 = chaveRascunho('demo|a', 'novo', 'chat');
    expect(k1).not.toBe(k2);
  });
});

describe('ler/gravar/limpar', () => {
  it('grava, lê e apaga com null', () => {
    const s = memoria();
    const k = chaveRascunho('demo|Fernanda', 'novo');
    gravarRascunho(k, { titulo: 'oi' }, s);
    expect(lerRascunho<{ titulo: string }>(k, s)).toEqual({ titulo: 'oi' });
    gravarRascunho(k, null, s);
    expect(lerRascunho(k, s)).toBeNull();
  });

  it('nunca lê a chave legada sem dono', () => {
    const s = memoria({ 'helpdesk-pro-rascunho-novo': JSON.stringify({ titulo: 'de outra pessoa' }) });
    expect(lerRascunho('helpdesk-pro-rascunho-novo', s)).toBeNull();
  });

  it('JSON corrompido vira null (não quebra a tela)', () => {
    const k = chaveRascunho('demo|x', 'novo');
    expect(lerRascunho(k, memoria({ [k]: '{' }))).toBeNull();
  });

  it('migração: apaga as chaves legadas e mantém as novas', () => {
    const nova = chaveRascunho('demo|x', 'novo');
    const s = memoria({
      'helpdesk-pro-rascunho-novo': '{}',
      'helpdesk-pro-rascunho-comentario-c1': 'texto',
      [nova]: '{}',
      'helpdesk-pro-demo-nesta-aba': '1',
    });
    apagarRascunhosLegados(s);
    expect([...s.mapa.keys()].sort()).toEqual([nova, 'helpdesk-pro-demo-nesta-aba'].sort());
  });

  it('sair: limpa rascunhos de todas as pessoas e os legados, nada mais', () => {
    const s = memoria({
      [chaveRascunho('demo|a', 'novo')]: '{}',
      [chaveRascunho('demo|b', 'chat')]: '"oi"',
      'helpdesk-pro-rascunho-comentario-c1': 'x',
      'outra-coisa': '1',
    });
    limparRascunhos(s);
    expect([...s.mapa.keys()]).toEqual(['outra-coisa']);
  });

  it('storage que lança erro não derruba quem chama', () => {
    const quebrado = {
      length: 0,
      key: () => null,
      getItem: () => { throw new Error('x'); },
      setItem: () => { throw new Error('cheio'); },
      removeItem: () => { throw new Error('x'); },
    };
    const k = chaveRascunho('demo|x', 'novo');
    expect(() => gravarRascunho(k, { a: 1 }, quebrado)).not.toThrow();
    expect(lerRascunho(k, quebrado)).toBeNull();
  });
});
