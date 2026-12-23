import { describe, expect, it } from 'vitest';
import {
  dominioDoEmail,
  dominioPermitido,
  montarOpcoesOAuth,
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
});
