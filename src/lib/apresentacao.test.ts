import { describe, expect, it } from 'vitest';
import {
  CHAVE_APRESENTACAO,
  deveMostrarApresentacao,
  jaViuApresentacao,
  marcarApresentacaoVista,
} from './apresentacao';

const base = { logado: false, jaViu: false, hash: '', fluxoEmail: false };

describe('deveMostrarApresentacao', () => {
  it('primeira visita à raiz, sem conta: mostra os slides', () => {
    expect(deveMostrarApresentacao(base)).toBe(true);
    expect(deveMostrarApresentacao({ ...base, hash: '#' })).toBe(true);
    expect(deveMostrarApresentacao({ ...base, hash: '#/' })).toBe(true);
  });

  it('quem já viu ou já está logado nunca vê de novo', () => {
    expect(deveMostrarApresentacao({ ...base, jaViu: true })).toBe(false);
    expect(deveMostrarApresentacao({ ...base, logado: true })).toBe(false);
  });

  it('fluxo de e-mail vai direto, sem slide no meio', () => {
    expect(deveMostrarApresentacao({ ...base, fluxoEmail: true })).toBe(false);
    expect(deveMostrarApresentacao({ ...base, hash: '#error=access_denied' })).toBe(false);
    expect(deveMostrarApresentacao({ ...base, hash: '#access_token=abc' })).toBe(false);
    expect(deveMostrarApresentacao({ ...base, hash: '#/confirmar?token_hash=x' })).toBe(false);
  });

  it('rota profunda (ajuda, status, widget) não ganha apresentação', () => {
    expect(deveMostrarApresentacao({ ...base, hash: '#/ajuda' })).toBe(false);
    expect(deveMostrarApresentacao({ ...base, hash: '#/status' })).toBe(false);
    expect(deveMostrarApresentacao({ ...base, hash: '#/widget' })).toBe(false);
  });
});

describe('lembrar que já viu', () => {
  it('marca e lê na mesma chave', () => {
    const dados = new Map<string, string>();
    const storage = {
      getItem: (k: string) => dados.get(k) ?? null,
      setItem: (k: string, v: string) => void dados.set(k, v),
    };
    expect(jaViuApresentacao(storage)).toBe(false);
    marcarApresentacaoVista(storage);
    expect(dados.has(CHAVE_APRESENTACAO)).toBe(true);
    expect(jaViuApresentacao(storage)).toBe(true);
  });

  it('armazenamento inacessível não prende ninguém nos slides', () => {
    const quebrado = {
      getItem: () => { throw new Error('negado'); },
      setItem: () => { throw new Error('negado'); },
    };
    expect(jaViuApresentacao(quebrado)).toBe(true);
    expect(() => marcarApresentacaoVista(quebrado)).not.toThrow();
  });
});
