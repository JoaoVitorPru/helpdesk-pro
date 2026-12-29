// MFA TOTP da conta real, via Supabase Auth (auth.mfa) — código real, sem
// custo novo: o segundo fator é do próprio provedor de autenticação.
// Na demonstração não há conta nem segredo: a tela explica e rotula, sem
// fingir QR/código. Se o painel do Supabase não permitir TOTP, o erro do
// servidor vira explicação honesta do que ligar (Authentication → MFA).

import { comTimeout, supabase } from './supabase';

export interface FatorTotp {
  id: string;
  nome: string;
  status: 'verified' | 'unverified';
  criadoEm: string;
}

export interface EnrollTotp {
  factorId: string;
  /** SVG do QR como data URI, quando o servidor manda nesse formato. */
  qrCode: string | null;
  /** Chave para digitar no autenticador quando não dá para ler o QR. */
  segredo: string;
  uri: string;
}

/** Código do autenticador: 6 dígitos (aceita espaço no meio ao colar). */
export function codigoTotpValido(codigo: string): boolean {
  return /^\d{6}$/.test(codigo.replace(/\s/g, ''));
}

export const limparCodigoTotp = (codigo: string): string => codigo.replace(/\D/g, '').slice(0, 6);

/**
 * A sessão precisa do desafio? Só quando existe fator verificado e a sessão
 * ainda está no nível 1 (aal1) podendo subir para aal2 — é o sinal oficial
 * do Supabase (getAuthenticatorAssuranceLevel).
 */
export function precisaDesafioMfa(nivelAtual: string | null, proximoNivel: string | null): boolean {
  return nivelAtual === 'aal1' && proximoNivel === 'aal2';
}

export function traduzirErroMfa(mensagem: string): string {
  const m = mensagem.toLowerCase();
  if (m.includes('mfa') && (m.includes('disabled') || m.includes('not enabled') || m.includes('not allowed')))
    return 'O Supabase deste projeto ainda não permite verificação em duas etapas. Quem administra o projeto liga em Authentication → MFA (TOTP) no painel — sem custo no plano atual.';
  if (m.includes('invalid') && (m.includes('code') || m.includes('totp') || m.includes('challenge')))
    return 'Código não confere. Confira o relógio do celular e digite o código atual do autenticador.';
  if (m.includes('expired') || m.includes('challenge') && m.includes('not found'))
    return 'Este desafio expirou. Peça um código novo e tente de novo.';
  if (m.includes('already exists') || m.includes('friendly name'))
    return 'Já existe um autenticador com esse nome nesta conta. Desative o atual antes de cadastrar outro.';
  if (m.includes('aal2') || m.includes('insufficient'))
    return 'Por segurança, confirme o código do autenticador para fazer esta alteração.';
  if (m.includes('rate limit') || m.includes('too many'))
    return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.';
  return 'Não foi possível concluir a verificação em duas etapas. Confira a conexão e tente de novo.';
}

function cliente() {
  if (!supabase) throw new Error('Supabase não configurado.');
  return supabase;
}

export async function listarFatoresTotp(): Promise<FatorTotp[]> {
  const { data, error } = await comTimeout(cliente().auth.mfa.listFactors(), 15_000, 'Não foi possível listar o autenticador');
  if (error) throw new Error(traduzirErroMfa(error.message));
  return (data?.all ?? [])
    .filter((f) => f.factor_type === 'totp')
    .map((f) => ({
      id: f.id,
      nome: f.friendly_name || 'Aplicativo autenticador',
      status: f.status,
      criadoEm: f.created_at,
    }));
}

export async function iniciarCadastroTotp(nome = 'Aplicativo autenticador'): Promise<EnrollTotp> {
  const { data, error } = await comTimeout(
    cliente().auth.mfa.enroll({ factorType: 'totp', friendlyName: nome }),
    20_000,
    'O cadastro do autenticador demorou demais',
  );
  if (error || !data) throw new Error(traduzirErroMfa(error?.message ?? ''));
  const qr = data.totp.qr_code;
  return {
    factorId: data.id,
    // Só renderiza como imagem se vier data URI de imagem; qualquer outra
    // coisa não entra no DOM (o segredo manual continua disponível).
    qrCode: qr.startsWith('data:image/') ? qr : null,
    segredo: data.totp.secret,
    uri: data.totp.uri,
  };
}

/** Confirma o código (cadastro ou desafio de login) e sobe a sessão para aal2. */
export async function confirmarCodigoTotp(factorId: string, codigo: string): Promise<void> {
  if (!codigoTotpValido(codigo)) throw new Error('Digite o código de 6 dígitos do autenticador.');
  const { error } = await comTimeout(
    cliente().auth.mfa.challengeAndVerify({ factorId, code: limparCodigoTotp(codigo) }),
    20_000,
    'A confirmação do código demorou demais',
  );
  if (error) throw new Error(traduzirErroMfa(error.message));
}

export async function desativarTotp(factorId: string): Promise<void> {
  const { error } = await comTimeout(
    cliente().auth.mfa.unenroll({ factorId }),
    20_000,
    'A desativação do autenticador demorou demais',
  );
  if (error) throw new Error(traduzirErroMfa(error.message));
}

/**
 * Nível da sessão + fator verificado para desafiar no login (null = sem
 * desafio). Erro/timeout LANÇA (fail-closed): antes, falha na checagem
 * entrava sem código — MFA que falha aberto não é MFA (auditoria onda 3).
 * Quem chama mostra tela de tentar de novo/sair, nunca entra direto.
 */
export async function desafioPendente(): Promise<{ factorId: string; nome: string } | null> {
  const { data, error } = await comTimeout(
    cliente().auth.mfa.getAuthenticatorAssuranceLevel(),
    15_000,
    'Não foi possível verificar a sessão',
  );
  if (error || !data) throw new Error('Não foi possível verificar a sessão. Confira a conexão e tente de novo.');
  if (!precisaDesafioMfa(data.currentLevel, data.nextLevel)) return null;
  const fatores = await listarFatoresTotp();
  const verificado = fatores.find((f) => f.status === 'verified');
  // O servidor diz que a sessão pode (e deve) subir para aal2, mas a
  // lista não traz fator verificado: resposta inconsistente. Fail-closed
  // também aqui (Onda 6) — devolver null entrava sem código.
  if (!verificado)
    throw new Error('Não foi possível verificar a sessão: o autenticador não apareceu na lista. Confira a conexão e tente de novo.');
  return { factorId: verificado.id, nome: verificado.nome };
}
