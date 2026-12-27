// Erro fatal (v8.16, bloco C nº 13): a limpeza apaga só demonstração e
// chaves de tela; outbox, bases de sincronização e espelho da conta real
// sobrevivem — e a tela sabe quantas alterações ainda não subiram.
import { describe, expect, it } from 'vitest';
import { contarPendentesOutbox, destinoDaChave, ehFalhaDeChunk, limparDadosDemonstracao } from './recuperacao';
import { chaveOutbox } from './outbox';
import { chaveOperacao } from './operacao';

function storageFalso(inicial: Record<string, string>) {
  const mapa = new Map(Object.entries(inicial));
  return {
    mapa,
    get length() { return mapa.size; },
    key: (i: number) => [...mapa.keys()][i] ?? null,
    getItem: (k: string) => mapa.get(k) ?? null,
    removeItem: (k: string) => { mapa.delete(k); },
  };
}

const UID = '11111111-2222-3333-4444-555555555555';

describe('limparDadosDemonstracao', () => {
  it('apaga demo e UI; preserva outbox, base-sync, espelho conta:* e o que não é do app', () => {
    const s = storageFalso({
      // apagar: demonstração e preferências de tela
      'helpdesk-pro-chamados-v1': '[]',
      [chaveOperacao('demo', 'macros')]: '[]',
      'helpdesk-pro-usuario': '{}',
      'helpdesk-pro-tema': 'escuro',
      'helpdesk-pro-nav-hubs-v8': '{}',
      'helpdesk-pro-filtros-salvos-v1:demo:tecnico': '[]',
      'helpdesk-pro-chamados-v1:quarentena': 'lixo',
      // preservar: conta real
      [chaveOutbox(`conta:${UID}`)]: JSON.stringify([{ id: 'op-1' }, { id: 'op-2' }]),
      [`helpdesk-pro-base-sync:conta:${UID}`]: '{}',
      [chaveOperacao(`conta:${UID}`, 'macros')]: '[]',
      [`helpdesk-pro-filtros-salvos-v1:conta:${UID}`]: '[]',
      [`helpdesk-pro-notificacoes-lidas:conta:${UID}`]: '[]',
      // fora do app: sessão do Supabase
      'sb-projeto-auth-token': '{"access_token":"x"}',
    });
    const apagadas = limparDadosDemonstracao(s);
    expect(apagadas.sort()).toEqual([
      'helpdesk-pro-chamados-v1',
      'helpdesk-pro-chamados-v1:quarentena',
      'helpdesk-pro-filtros-salvos-v1:demo:tecnico',
      'helpdesk-pro-nav-hubs-v8',
      'helpdesk-pro-tema',
      'helpdesk-pro-usuario',
      'helpdesk-pro-v4:demo:macros',
    ]);
    expect([...s.mapa.keys()].sort()).toEqual([
      `helpdesk-pro-base-sync:conta:${UID}`,
      `helpdesk-pro-filtros-salvos-v1:conta:${UID}`,
      `helpdesk-pro-notificacoes-lidas:conta:${UID}`,
      `helpdesk-pro-outbox:conta:${UID}`,
      `helpdesk-pro-v4:conta:${UID}:macros`,
      'sb-projeto-auth-token',
    ]);
  });

  it('"conta:" só vale como segmento de escopo', () => {
    expect(destinoDaChave('helpdesk-pro-v4:conta:abc:ativos')).toBe('preservar');
    expect(destinoDaChave('helpdesk-pro-descontas:x')).toBe('apagar');
    expect(destinoDaChave('outra-coisa')).toBe('fora');
  });
});

describe('contarPendentesOutbox', () => {
  it('soma as operações de todas as outbox; outbox ilegível não quebra nem conta', () => {
    const s = storageFalso({
      [chaveOutbox(`conta:${UID}`)]: JSON.stringify([{ id: 'a' }, { id: 'b' }, { id: 'c' }]),
      [chaveOutbox('conta:outra')]: '{quebrado',
      'helpdesk-pro-tema': 'claro',
    });
    expect(contarPendentesOutbox(s)).toBe(3);
    expect(contarPendentesOutbox(storageFalso({}))).toBe(0);
  });
});

describe('ehFalhaDeChunk', () => {
  it('reconhece falha de download de tela lazy nos navegadores comuns', () => {
    expect(ehFalhaDeChunk(new TypeError('Failed to fetch dynamically imported module: https://x/assets/Relatorio-abc.js'))).toBe(true);
    expect(ehFalhaDeChunk(new TypeError('error loading dynamically imported module'))).toBe(true);
    expect(ehFalhaDeChunk(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(ehFalhaDeChunk(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true);
  });
  it('erro de renderização comum NÃO é tratado como chunk (sobe para o ErroFatal)', () => {
    expect(ehFalhaDeChunk(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false);
    expect(ehFalhaDeChunk(null)).toBe(false);
    expect(ehFalhaDeChunk('texto')).toBe(false);
  });
});
