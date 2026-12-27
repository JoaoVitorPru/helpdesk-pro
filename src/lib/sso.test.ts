import { describe, expect, it, vi } from 'vitest';
import {
  consultarProvedoresSso,
  detectarProvedoresSso,
  dominioDoEmail,
  dominioPermitido,
  montarOpcoesOAuth,
  provedoresHabilitadosNaConfig,
  provedorSugerido,
  traduzirErroSso,
} from './sso';

describe('login corporativo (SSO)', () => {
  it('extrai domínio e sugere provedor só quando o domínio denuncia', () => {
    expect(dominioDoEmail(' Fernanda@Vetor.com.br ')).toBe('vetor.com.br');
    expect(dominioDoEmail('sem-arroba')).toBe('');
    expect(provedorSugerido('alguem@gmail.com')).toBe('google');
    expect(provedorSugerido('alguem@outlook.com')).toBe('microsoft');
    expect(provedorSugerido('fernanda@vetor.com.br')).toBeNull();
  });

  it('restrição por domínio: lista vazia libera, lista preenchida filtra', () => {
    expect(dominioPermitido('a@qualquer.com', [])).toBe(true);
    expect(dominioPermitido('a@vetor.com.br', ['vetor.com.br'])).toBe(true);
    expect(dominioPermitido('a@outra.com', ['@vetor.com.br'])).toBe(false);
  });

  it('opções OAuth: Microsoft vira azure no Supabase e pede escopo de e-mail', () => {
    const ms = montarOpcoesOAuth('microsoft', 'https://exemplo.app/');
    expect(ms.provider).toBe('azure');
    expect(ms.options.scopes).toMatch(/email/);
    const gg = montarOpcoesOAuth('google', 'https://exemplo.app/');
    expect(gg.provider).toBe('google');
    expect(gg.options.redirectTo).toBe('https://exemplo.app/');
  });

  it('erro de provedor não habilitado vira explicação acionável', () => {
    expect(traduzirErroSso('Provider is not enabled', 'google')).toMatch(/ativar o provedor/);
    expect(traduzirErroSso('outro erro cru do servidor', 'google')).not.toContain('cru do servidor');
  });

  // Defeito de 27/12/2026: botão corporativo visível com provedor desligado
  // jogava a pessoa no JSON cru do Supabase. A tela agora só mostra botão
  // de provedor que o /auth/v1/settings confirma habilitado.
  it('config do Auth: só provedor com external=true entra; resto falha fechado', () => {
    expect(provedoresHabilitadosNaConfig({ external: { google: false, azure: false, email: true } })).toEqual([]);
    expect(provedoresHabilitadosNaConfig({ external: { google: true, azure: false } })).toEqual(['google']);
    expect(provedoresHabilitadosNaConfig({ external: { google: true, azure: true } })).toEqual(['google', 'microsoft']);
    expect(provedoresHabilitadosNaConfig({ external: { google: 'true' } })).toEqual([]);
    expect(provedoresHabilitadosNaConfig({})).toEqual([]);
    expect(provedoresHabilitadosNaConfig(null)).toEqual([]);
    expect(provedoresHabilitadosNaConfig('google')).toEqual([]);
  });

  it('detecção pergunta ao /auth/v1/settings com a anon key e devolve os habilitados', async () => {
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ external: { google: true, azure: false } }), { status: 200 }),
    );
    const r = await detectarProvedoresSso({
      urlSupabase: 'https://projeto-a.supabase.co',
      chaveSupabase: 'anon-a',
      fetchFn,
    });
    expect(r).toEqual(['google']);
    expect(fetchFn).toHaveBeenCalledWith(
      'https://projeto-a.supabase.co/auth/v1/settings',
      expect.objectContaining({ headers: { apikey: 'anon-a' } }),
    );
  });

  it('detecção falha fechado: HTTP de erro, rede fora e sem configuração devolvem []', async () => {
    await expect(
      detectarProvedoresSso({
        urlSupabase: 'https://projeto-b.supabase.co',
        chaveSupabase: 'anon-b',
        fetchFn: async () => new Response('{}', { status: 500 }),
      }),
    ).resolves.toEqual([]);
    await expect(
      detectarProvedoresSso({
        urlSupabase: 'https://projeto-c.supabase.co',
        chaveSupabase: 'anon-c',
        fetchFn: async () => {
          throw new Error('offline');
        },
      }),
    ).resolves.toEqual([]);
    await expect(detectarProvedoresSso({ urlSupabase: undefined, chaveSupabase: undefined })).resolves.toEqual([]);
  });

  it('consulta separa confirmado de indisponível (rede fora não é provedor desligado)', async () => {
    await expect(
      consultarProvedoresSso({
        urlSupabase: 'https://projeto-d.supabase.co',
        chaveSupabase: 'anon-d',
        fetchFn: async () => new Response(JSON.stringify({ external: { google: false, azure: false } }), { status: 200 }),
      }),
    ).resolves.toEqual({ estado: 'confirmado', habilitados: [] });
    await expect(
      consultarProvedoresSso({
        urlSupabase: 'https://projeto-e.supabase.co',
        chaveSupabase: 'anon-e',
        fetchFn: async () => {
          throw new Error('offline');
        },
      }),
    ).resolves.toEqual({ estado: 'indisponivel' });
  });

  it('timeout aborta a consulta e devolve indisponível', async () => {
    const fetchFn = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('abortado')));
        }),
    );
    await expect(
      consultarProvedoresSso({
        urlSupabase: 'https://projeto-f.supabase.co',
        chaveSupabase: 'anon-f',
        fetchFn,
        timeoutMs: 10,
      }),
    ).resolves.toEqual({ estado: 'indisponivel' });
  });

  it('cache guarda confirmado, não guarda falha, e forcar ignora o cache', async () => {
    let chamadas = 0;
    const fetchFn = vi.fn(async () => {
      chamadas++;
      if (chamadas === 1) throw new Error('falha passageira');
      return new Response(
        JSON.stringify({ external: { google: chamadas >= 3, azure: false } }),
        { status: 200 },
      );
    });
    const opcoes = { urlSupabase: 'https://projeto-g.supabase.co', chaveSupabase: 'anon-g', fetchFn };
    // Falha não fica no cache: a próxima pergunta tenta de novo.
    await expect(detectarProvedoresSso(opcoes)).resolves.toEqual([]);
    await expect(detectarProvedoresSso(opcoes)).resolves.toEqual([]);
    expect(chamadas).toBe(2);
    // Confirmado fica no cache (sem nova requisição)...
    await expect(detectarProvedoresSso(opcoes)).resolves.toEqual([]);
    expect(chamadas).toBe(2);
    // ...e forcar revalida de verdade (provedor ligou depois).
    await expect(detectarProvedoresSso({ ...opcoes, forcar: true })).resolves.toEqual(['google']);
    expect(chamadas).toBe(3);
  });
});
