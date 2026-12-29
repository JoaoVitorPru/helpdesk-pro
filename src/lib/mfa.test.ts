// MFA TOTP (v8.29, Onda 6): lógica pura + desafioPendente com cliente
// falso. O que continua sem prova aqui é o servidor de verdade (enroll/
// verify contra o Supabase real) — isso é conta real, não unitário.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({
  nivel: { data: { currentLevel: 'aal1', nextLevel: 'aal1' } as unknown, error: null as unknown },
  fatores: { data: { all: [] as unknown[] }, error: null as unknown },
  enroll: { data: null as unknown, error: null as unknown },
  verify: { error: null as unknown },
  unenroll: { error: null as unknown },
  chamadasVerify: [] as unknown[],
}));

vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      mfa: {
        getAuthenticatorAssuranceLevel: async () => estado.nivel,
        listFactors: async () => estado.fatores,
        enroll: async () => estado.enroll,
        challengeAndVerify: async (arg: unknown) => {
          estado.chamadasVerify.push(arg);
          return estado.verify;
        },
        unenroll: async () => estado.unenroll,
      },
    },
  },
  comTimeout: (p: unknown) => Promise.resolve(p),
}));

import {
  codigoTotpValido,
  confirmarCodigoTotp,
  desafioPendente,
  desativarTotp,
  iniciarCadastroTotp,
  limparCodigoTotp,
  listarFatoresTotp,
  precisaDesafioMfa,
  traduzirErroMfa,
} from './mfa';

beforeEach(() => {
  estado.nivel = { data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null };
  estado.fatores = { data: { all: [] }, error: null };
  estado.enroll = { data: null, error: null };
  estado.verify = { error: null };
  estado.unenroll = { error: null };
  estado.chamadasVerify.length = 0;
});

describe('código TOTP', () => {
  it('6 dígitos, aceita espaço ao colar; limpar tira o resto e corta em 6', () => {
    expect(codigoTotpValido('123456')).toBe(true);
    expect(codigoTotpValido('123 456')).toBe(true);
    expect(codigoTotpValido('12345')).toBe(false);
    expect(codigoTotpValido('12345a')).toBe(false);
    expect(limparCodigoTotp(' 12-34.56 78')).toBe('123456');
  });
  it('precisaDesafioMfa só aal1 podendo subir para aal2', () => {
    expect(precisaDesafioMfa('aal1', 'aal2')).toBe(true);
    expect(precisaDesafioMfa('aal2', 'aal2')).toBe(false);
    expect(precisaDesafioMfa('aal1', 'aal1')).toBe(false);
    expect(precisaDesafioMfa(null, null)).toBe(false);
  });
});

describe('traduzirErroMfa', () => {
  it('cada família de erro vira explicação em português', () => {
    expect(traduzirErroMfa('MFA is disabled')).toMatch(/Authentication → MFA/);
    expect(traduzirErroMfa('Invalid TOTP code')).toMatch(/Código não confere/);
    expect(traduzirErroMfa('challenge expired')).toMatch(/expirou/);
    expect(traduzirErroMfa('factor already exists')).toMatch(/Já existe/);
    expect(traduzirErroMfa('insufficient aal2')).toMatch(/confirme o código/);
    expect(traduzirErroMfa('rate limit exceeded')).toMatch(/Muitas tentativas/);
    expect(traduzirErroMfa('qualquer outra coisa')).toMatch(/Não foi possível/);
  });
  it('"invalid challenge" é código errado, não desafio expirado (ordem das regras)', () => {
    expect(traduzirErroMfa('invalid challenge')).toMatch(/Código não confere/);
    expect(traduzirErroMfa('challenge not found')).toMatch(/expirou/);
  });
});

describe('desafioPendente (fail-closed)', () => {
  it('sem fator verificado (aal1→aal1) não há desafio', async () => {
    await expect(desafioPendente()).resolves.toBeNull();
  });
  it('aal1→aal2 com fator verificado devolve o fator', async () => {
    estado.nivel = { data: { currentLevel: 'aal1', nextLevel: 'aal2' }, error: null };
    estado.fatores = {
      data: {
        all: [
          { id: 'f1', factor_type: 'totp', friendly_name: 'Celular', status: 'unverified', created_at: '2026-01-01' },
          { id: 'f2', factor_type: 'totp', friendly_name: 'Autenticador', status: 'verified', created_at: '2026-01-02' },
        ],
      },
      error: null,
    };
    await expect(desafioPendente()).resolves.toEqual({ factorId: 'f2', nome: 'Autenticador' });
  });
  it('aal1→aal2 SEM fator verificado na lista lança — nunca entra sem código', async () => {
    estado.nivel = { data: { currentLevel: 'aal1', nextLevel: 'aal2' }, error: null };
    estado.fatores = { data: { all: [] }, error: null };
    await expect(desafioPendente()).rejects.toThrow(/verificar a sessão|autenticador/i);
  });
  it('erro na checagem de nível lança (fail-closed)', async () => {
    estado.nivel = { data: null, error: { message: 'boom' } };
    await expect(desafioPendente()).rejects.toThrow(/Não foi possível verificar/);
  });
});

describe('listar, cadastrar, confirmar, desativar', () => {
  it('listarFatoresTotp só TOTP, com nome padrão', async () => {
    estado.fatores = {
      data: {
        all: [
          { id: 'f1', factor_type: 'phone', friendly_name: 'SMS', status: 'verified', created_at: '2026-01-01' },
          { id: 'f2', factor_type: 'totp', friendly_name: '', status: 'verified', created_at: '2026-01-02' },
        ],
      },
      error: null,
    };
    await expect(listarFatoresTotp()).resolves.toEqual([
      { id: 'f2', nome: 'Aplicativo autenticador', status: 'verified', criadoEm: '2026-01-02' },
    ]);
  });
  it('QR que não é data URI de imagem não entra (segredo manual continua)', async () => {
    estado.enroll = {
      data: { id: 'f9', totp: { qr_code: 'https://exemplo/qr.svg', secret: 'ABC', uri: 'otpauth://x' } },
      error: null,
    };
    const r = await iniciarCadastroTotp();
    expect(r.qrCode).toBeNull();
    expect(r.segredo).toBe('ABC');
    estado.enroll = {
      data: { id: 'f9', totp: { qr_code: 'data:image/svg+xml;base64,AAA', secret: 'ABC', uri: 'otpauth://x' } },
      error: null,
    };
    await expect(iniciarCadastroTotp()).resolves.toMatchObject({ qrCode: 'data:image/svg+xml;base64,AAA' });
  });
  it('confirmar com código inválido nem chama o servidor', async () => {
    await expect(confirmarCodigoTotp('f1', '123')).rejects.toThrow(/6 dígitos/);
    expect(estado.chamadasVerify).toHaveLength(0);
    await confirmarCodigoTotp('f1', '123 456');
    expect(estado.chamadasVerify).toEqual([{ factorId: 'f1', code: '123456' }]);
  });
  it('erro ao desativar vira mensagem traduzida', async () => {
    estado.unenroll = { error: { message: 'insufficient aal2' } };
    await expect(desativarTotp('f1')).rejects.toThrow(/confirme o código/);
  });
});
