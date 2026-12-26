import { describe, expect, it } from 'vitest';
import confirmar from '../../supabase/email-templates/confirmar-conta.html?raw';
import convite from '../../supabase/email-templates/convite.html?raw';
import linkMagico from '../../supabase/email-templates/link-magico.html?raw';
import reauth from '../../supabase/email-templates/reautenticacao.html?raw';
import recuperar from '../../supabase/email-templates/recuperar-senha.html?raw';
import trocar from '../../supabase/email-templates/trocar-email.html?raw';
import { avaliarSenha, lerRetornoAuth } from './fluxo-auth';

describe('retorno do link de e-mail', () => {
  it('link expirado vira tela clara com ação de reenviar', () => {
    const r = lerRetornoAuth('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid');
    expect(r?.titulo).toBe('Este link expirou');
    expect(r?.acao).toBe('reenviar-confirmacao');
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
  const arquivos: Array<[string, string]> = [
    ['confirmar-conta.html', confirmar],
    ['convite.html', convite],
    ['link-magico.html', linkMagico],
    ['reautenticacao.html', reauth],
    ['recuperar-senha.html', recuperar],
    ['trocar-email.html', trocar],
  ];

  it('são os 6 templates do Auth', () => {
    expect(arquivos).toHaveLength(6);
  });

  it.each(arquivos)('%s: assunto, botão, validade, ignore e sem script', (_arquivo, html) => {
    expect(html).toContain('<!-- Assunto:');
    expect(html).toContain('{{ .ConfirmationURL }}');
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
  });
});
