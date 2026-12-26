import { describe, expect, it } from 'vitest';
import confirmar from '../../supabase/email-templates/confirmar-conta.html?raw';
import convite from '../../supabase/email-templates/convite.html?raw';
import linkMagico from '../../supabase/email-templates/link-magico.html?raw';
import reauth from '../../supabase/email-templates/reautenticacao.html?raw';
import recuperar from '../../supabase/email-templates/recuperar-senha.html?raw';
import trocar from '../../supabase/email-templates/trocar-email.html?raw';
import {
  VALIDADE_LINK_EMAIL,
  VALIDADE_LINK_EMAIL_SEGUNDOS,
  avaliarSenha,
  ehRotaConfirmar,
  identidadeDoToken,
  lerRetornoAuth,
  lerRetornoImplicit,
  lerRotaConfirmar,
  linkPedeSenha,
  rotuloConfirmacao,
  tituloConfirmacao,
  type TipoLinkEmail,
} from './fluxo-auth';

const TIPOS: TipoLinkEmail[] = ['invite', 'signup', 'email', 'email_change', 'recovery', 'magiclink'];

describe('retorno implícito do link do painel (convite/confirmação)', () => {
  it.each(TIPOS)('aceita type=%s com access_token e refresh_token', (tipo) => {
    const r = lerRetornoImplicit(`#access_token=aaa&refresh_token=bbb&type=${tipo}&expires_in=3600`);
    expect(r).toEqual({ tipoLink: tipo, accessToken: 'aaa', refreshToken: 'bbb' });
  });

  it('recusa sem refresh_token, sem type conhecido e rota normal do app', () => {
    expect(lerRetornoImplicit('#access_token=aaa&type=invite')).toBeNull();
    expect(lerRetornoImplicit('#access_token=aaa&refresh_token=bbb')).toBeNull();
    expect(lerRetornoImplicit('#access_token=aaa&refresh_token=bbb&type=desconhecido')).toBeNull();
    expect(lerRetornoImplicit('#/dashboard')).toBeNull();
    expect(lerRetornoImplicit('')).toBeNull();
  });

  it('convite e recuperação pedem senha; os demais entram direto', () => {
    expect(linkPedeSenha('invite')).toBe(true);
    expect(linkPedeSenha('recovery')).toBe(true);
    for (const tipo of TIPOS.filter((t) => t !== 'invite' && t !== 'recovery')) {
      expect(linkPedeSenha(tipo)).toBe(false);
    }
  });

  it('identidade do token é só para exibir/comparar (sub + email)', () => {
    const payload = btoa(JSON.stringify({ sub: 'user-1', email: 'pessoa@empresa.com.br' }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    expect(identidadeDoToken(`cabecalho.${payload}.assinatura`)).toEqual({
      id: 'user-1',
      email: 'pessoa@empresa.com.br',
    });
    expect(identidadeDoToken('lixo')).toEqual({ id: null, email: null });
  });
});

describe('rota própria dos templates novos (#/confirmar com token_hash)', () => {
  it.each(TIPOS)('lê token_hash + type=%s', (tipo) => {
    expect(lerRotaConfirmar(`#/confirmar?token_hash=hash123&type=${tipo}`)).toEqual({
      tokenHash: 'hash123',
      tipoLink: tipo,
    });
  });

  it('link cortado/sem token não conclui, mas é reconhecido como rota de confirmação', () => {
    expect(lerRotaConfirmar('#/confirmar')).toBeNull();
    expect(lerRotaConfirmar('#/confirmar?type=invite')).toBeNull();
    expect(lerRotaConfirmar('#/confirmar?token_hash=x&type=desconhecido')).toBeNull();
    expect(ehRotaConfirmar('#/confirmar')).toBe(true);
    expect(ehRotaConfirmar('#/confirmar?token_hash=x')).toBe(true);
    expect(ehRotaConfirmar('#/chamados')).toBe(false);
  });

  it('cada tipo tem título e botão humanos', () => {
    for (const tipo of TIPOS) {
      expect(tituloConfirmacao(tipo).length).toBeGreaterThan(3);
      expect(rotuloConfirmacao(tipo).length).toBeGreaterThan(3);
    }
    expect(rotuloConfirmacao('invite')).toContain('criar senha');
  });
});

describe('retorno de erro do link de e-mail', () => {
  it('link expirado vira tela clara com ação de reenviar e regra do link mais novo', () => {
    const r = lerRetornoAuth('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid');
    expect(r?.titulo).toBe('Este link expirou');
    expect(r?.acao).toBe('reenviar-confirmacao');
    expect(r?.texto).toContain('só o link mais novo vale');
    expect(r?.texto).toContain(VALIDADE_LINK_EMAIL);
  });
  it('acesso negado orienta recuperar a senha', () => {
    expect(lerRetornoAuth('#error=access_denied')?.acao).toBe('recuperar-senha');
  });
  it('hash normal do app não é erro de auth', () => {
    expect(lerRetornoAuth('#/dashboard')).toBeNull();
    expect(lerRetornoAuth('')).toBeNull();
  });
});

describe('força da senha', () => {
  it('curta demais não passa', () => {
    expect(avaliarSenha('abc123').nivel).toBe(0);
  });
  it('longa e variada é forte', () => {
    expect(avaliarSenha('Senha-Forte-2026!').nivel).toBe(3);
  });
});

describe('templates de e-mail do Supabase', () => {
  const comLink: Array<[string, string, TipoLinkEmail]> = [
    ['confirmar-conta.html', confirmar, 'signup'],
    ['convite.html', convite, 'invite'],
    ['recuperar-senha.html', recuperar, 'recovery'],
    ['link-magico.html', linkMagico, 'magiclink'],
    ['trocar-email.html', trocar, 'email_change'],
  ];

  it('validade única: 24 horas = 86400s de Email OTP expiration no painel', () => {
    expect(VALIDADE_LINK_EMAIL).toBe('24 horas');
    expect(VALIDADE_LINK_EMAIL_SEGUNDOS).toBe(86_400);
  });

  it.each(comLink)('%s: rota própria com token_hash, sem ConfirmationURL (scanner não consome)', (_arquivo, html, tipo) => {
    expect(html).toContain(`{{ .SiteURL }}#/confirmar?token_hash={{ .TokenHash }}&type=${tipo}`);
    expect(html).not.toContain('{{ .ConfirmationURL }}');
    expect(html).toContain('vale por 24 horas');
    expect(html).toContain('só o link mais novo vale');
    expect(html).toContain('<!-- Assunto:');
    expect(html).toContain('Não foi você?');
    expect(html).toContain('lang="pt-BR"');
    expect(html.toLowerCase()).not.toContain('<script');
    expect(html).toContain('#2563eb'); // azul do microfone do emblema
    expect(html).toContain('emblema-email.png'); // headset do ícone, sem o "H"
    expect(html).not.toContain('>H</td>');
  });

  it('troca de e-mail mostra o novo endereço e reautenticação mostra o código', () => {
    expect(trocar).toContain('{{ .NewEmail }}');
    expect(reauth).toContain('{{ .Token }}');
    expect(reauth).toContain('lang="pt-BR"');
    expect(reauth.toLowerCase()).not.toContain('<script');
  });
});
