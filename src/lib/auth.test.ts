// auth.ts com cliente Supabase falso: degraus de leitura do perfil
// (v19 → v6 → básico), conta inativa e tradução de erros sem enumerar
// contas. Nada fala com rede nem com a conta real.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';

const estado = vi.hoisted(() => ({
  // respostas por trecho das colunas pedidas ao select de perfis
  perfilPorColunas: new Map<string, { data: unknown; error: unknown }>(),
  contaAtiva: { data: true as unknown, error: null as unknown },
  erroLogin: null as { message: string } | null,
  consultas: [] as string[],
}));

vi.mock('./supabase', () => {
  const from = (tabela: string) => {
    const b: Record<string, unknown> = {};
    let colunas = '';
    Object.assign(b, {
      select: (sel: string) => { colunas = sel; return b; },
      eq: () => b,
      abortSignal: () => b,
      maybeSingle: async () => {
        estado.consultas.push(`${tabela}:${colunas}`);
        return estado.perfilPorColunas.get(colunas) ?? { data: null, error: { message: 'column does not exist' } };
      },
    });
    return b;
  };
  return {
    supabase: {
      from,
      rpc: () => ({ abortSignal: async () => estado.contaAtiva }),
      auth: {
        signInWithPassword: async () => ({ error: estado.erroLogin }),
      },
      storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'https://x/y' }, error: null }) }) },
    },
    comTimeout: (p: unknown) =>
      Promise.resolve(typeof p === 'function' ? (p as (s: AbortSignal) => unknown)(new AbortController().signal) : p),
  };
});

import { entrar, usuarioDaSessao } from './auth';

const sessao = {
  user: { id: 'u1', email: 'ana@empresa.com', user_metadata: { nome: 'Nome do cadastro', departamento: 'Financeiro' } },
} as unknown as Session;

const COMPLETO = 'nome, papel, departamento, cargo, empresa_id, avatar_caminho';
const SEM_FOTO = 'nome, papel, departamento, cargo, empresa_id';
const BASICO = 'nome, papel, departamento';

beforeEach(() => {
  estado.perfilPorColunas.clear();
  estado.contaAtiva = { data: true, error: null };
  estado.erroLogin = null;
  estado.consultas.length = 0;
});

describe('usuarioDaSessao', () => {
  it('perfil completo (v19): papel/cargo/empresa vêm da tabela, não do metadado', async () => {
    estado.perfilPorColunas.set(COMPLETO, {
      data: { nome: 'Ana Técnica', papel: 'tecnico', departamento: 'TI', cargo: 'tecnico_senior', empresa_id: null, avatar_caminho: null },
      error: null,
    });
    const u = await usuarioDaSessao(sessao);
    expect(u).toMatchObject({ nome: 'Ana Técnica', papel: 'tecnico', cargo: 'tecnico_senior', ativo: true });
    expect(estado.consultas).toEqual([`perfis:${COMPLETO}`]);
  });

  it('sem v19 cai para o degrau sem foto; sem v6, para o básico (login não trava)', async () => {
    estado.perfilPorColunas.set(SEM_FOTO, {
      data: { nome: 'Ana', papel: 'solicitante', departamento: 'Financeiro', cargo: 'solicitante', empresa_id: 'emp-1' },
      error: null,
    });
    const u = await usuarioDaSessao(sessao);
    expect(u).toMatchObject({ papel: 'solicitante', empresaId: 'emp-1' });
    expect(estado.consultas).toEqual([`perfis:${COMPLETO}`, `perfis:${SEM_FOTO}`]);

    estado.consultas.length = 0;
    estado.perfilPorColunas.clear();
    estado.perfilPorColunas.set(BASICO, {
      data: { nome: 'Ana', papel: 'tecnico', departamento: 'TI' },
      error: null,
    });
    const u2 = await usuarioDaSessao(sessao);
    expect(u2).toMatchObject({ nome: 'Ana', papel: 'tecnico', cargo: undefined, empresaId: null });
    expect(estado.consultas).toHaveLength(3);
  });

  it('sem linha de perfil: solicitante pelo metadado, nunca técnico', async () => {
    const u = await usuarioDaSessao(sessao);
    expect(u.papel).toBe('solicitante');
    expect(u.nome).toBe('Nome do cadastro');
  });

  it('conta_ativa=false marca inativa; RPC ausente mantém ativa (RLS manda)', async () => {
    estado.perfilPorColunas.set(COMPLETO, {
      data: { nome: 'Ana', papel: 'tecnico', departamento: 'TI', cargo: 'tecnico', empresa_id: null, avatar_caminho: null },
      error: null,
    });
    estado.contaAtiva = { data: false, error: null };
    expect((await usuarioDaSessao(sessao)).ativo).toBe(false);
    estado.contaAtiva = { data: null, error: { message: 'function conta_ativa does not exist' } };
    expect((await usuarioDaSessao(sessao)).ativo).toBe(true);
  });
});

describe('entrar: tradução de erros', () => {
  it('credencial inválida e e-mail não confirmado têm a MESMA mensagem (sem oráculo)', async () => {
    estado.erroLogin = { message: 'Invalid login credentials' };
    await expect(entrar('ana@empresa.com', 'x')).rejects.toThrow('E-mail ou senha incorretos.');
    estado.erroLogin = { message: 'Email not confirmed' };
    await expect(entrar('ana@empresa.com', 'x')).rejects.toThrow('E-mail ou senha incorretos.');
  });

  it('rate limit e erro desconhecido viram texto simples, sem mensagem crua', async () => {
    estado.erroLogin = { message: 'rate limit exceeded' };
    await expect(entrar('ana@empresa.com', 'x')).rejects.toThrow(/Muitas tentativas/);
    estado.erroLogin = { message: 'pq: relation "perfis" does not exist at character 42' };
    await expect(entrar('ana@empresa.com', 'x')).rejects.toThrow('Não foi possível concluir. Confira a conexão e tente de novo.');
  });
});
