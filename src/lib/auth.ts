import type { Session } from '@supabase/supabase-js';
import type { CargoId, Usuario } from './domain';
import { dominioPermitido } from './sso';
import { comTimeout, supabase } from './supabase';
import type { RetornoImplicit, TipoLinkEmail } from './fluxo-auth';
import { montarOpcoesOAuth, traduzirErroSso, type ProvedorSso } from './sso';

function cliente() {
  if (!supabase) throw new Error('Supabase não configurado.');
  return supabase;
}

function traduzirErroAuth(mensagem: string): string {
  const m = mensagem.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (m.includes('email not confirmed'))
    // Mesma mensagem de credencial inválida: distinguir era oráculo de
    // enumeração (conta não confirmada existe naquele e-mail). A orientação
    // de confirmação fica no fluxo de cadastro/recuperação.
    return 'E-mail ou senha incorretos.';
  if (m.includes('user already registered') || m.includes('already been registered'))
    // Sem enumerar: não confirma se o e-mail já tem conta.
    return 'Não foi possível criar a conta com este e-mail. Se você já tiver conta, entre normalmente ou recupere a senha.';
  if (m.includes('password should be at least'))
    return 'A senha deve ter pelo menos 8 caracteres.';
  if (m.includes('rate limit') || m.includes('too many requests'))
    return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos ou use a demonstração sem cadastro.';
  if (m.includes('reauthentication') || m.includes('reauth'))
    return 'Por segurança, entre novamente e tente trocar a senha logo em seguida.';
  // Fallback genérico: mensagem crua do servidor (inglês, detalhe interno)
  // não vai para a tela.
  return 'Não foi possível concluir. Confira a conexão e tente de novo.';
}

/** Destino pós-auth sem query/hash herdados (code velho não recicla). */
function destinoAuth(): string {
  return window.location.origin + window.location.pathname;
}

/** Monta o Usuario a partir da sessão, preferindo a linha de `perfis`. */

/** Domínios corporativos permitidos (VITE_DOMINIOS_PERMITIDOS, separados por vírgula). Vazio = qualquer um. */
export function dominiosPermitidos(): string[] {
  const bruto = (import.meta.env.VITE_DOMINIOS_PERMITIDOS as string | undefined) ?? '';
  return bruto.split(',').map((d) => d.trim()).filter(Boolean);
}

function conferirDominio(email: string): void {
  // Orientação no navegador; a imposição de verdade é no servidor (hook/RLS).
  if (!dominioPermitido(email, dominiosPermitidos()))
    throw new Error('Este e-mail não é do domínio corporativo permitido. Use o e-mail da empresa.');
}

export async function usuarioDaSessao(sessao: Session): Promise<Usuario> {
  // cargo/empresa_id existem a partir de v6/v7; sem as colunas, cai no básico.
  let { data, error } = await comTimeout((signal) => cliente()
    .from('perfis')
    .select('nome, papel, departamento, cargo, empresa_id')
    .eq('id', sessao.user.id)
    .abortSignal(signal)
    .maybeSingle(), 15_000, 'Não foi possível carregar seu perfil');
  if (error) {
    const basico = await comTimeout((signal) => cliente()
      .from('perfis')
      .select('nome, papel, departamento')
      .eq('id', sessao.user.id)
      .abortSignal(signal)
      .maybeSingle(), 15_000, 'Não foi possível carregar seu perfil');
    data = basico.data ? { ...basico.data, cargo: null, empresa_id: null } : null;
  }
  // Conta desativada: a coluna perfis.ativo não é legível pelo cliente;
  // quem responde é a RPC conta_ativa() (security definer, só a própria).
  // Sem a RPC (banco antigo), assume ativa — o RLS continua mandando.
  let ativo = true;
  try {
    const { data: ativa, error: erroAtiva } = await comTimeout(
      (signal) => cliente().rpc('conta_ativa').abortSignal(signal),
      10_000,
      'Não foi possível verificar a conta',
    );
    if (!erroAtiva && ativa === false) ativo = false;
  } catch { /* mantém ativa; RLS é a barreira de verdade */ }
  const meta = (sessao.user.user_metadata ?? {}) as Record<string, string | undefined>;
  const cargo = data?.cargo ? (data.cargo as CargoId) : undefined; // inválido é preservado p/ falhar fechado (auditor)
  return {
    id: sessao.user.id,
    nome: data?.nome ?? meta.nome ?? sessao.user.email?.split('@')[0] ?? 'Usuário',
    // Papel e cargo vêm SÓ da tabela perfis (controlada pelo servidor).
    // Metadado do cadastro é editável pelo usuário e nunca promove ninguém.
    papel: data?.papel === 'tecnico' ? 'tecnico' : 'solicitante',
    cargo,
    departamento: data?.departamento ?? meta.departamento,
    empresaId: (data?.empresa_id as string | null | undefined) ?? null,
    ativo,
  };
}

export async function obterSessao(): Promise<Session | null> {
  const { data } = await comTimeout(cliente().auth.getSession(), 15_000, 'Não foi possível verificar a sessão');
  return data.session;
}

export function aoMudarSessao(cb: (sessao: Session | null, evento?: string) => void): () => void {
  const { data } = cliente().auth.onAuthStateChange((evento, sessao) => cb(sessao, evento));
  return () => data.subscription.unsubscribe();
}

export async function entrar(email: string, senha: string): Promise<void> {
  conferirDominio(email);
  const { error } = await comTimeout(cliente().auth.signInWithPassword({ email, password: senha }), 20_000, 'O login demorou demais');
  if (error) throw new Error(traduzirErroAuth(error.message));
}

/** Cria a conta. Retorna `true` se já há sessão ativa, `false` se falta confirmar o e-mail. */
export async function criarConta(dados: {
  email: string;
  senha: string;
  nome: string;
  departamento: string;
}): Promise<boolean> {
  conferirDominio(dados.email);
  // Conta nova nasce solicitante (trigger no banco ignora qualquer papel
  // vindo do cliente). Técnico só por promoção manual do administrador.
  const { data, error } = await comTimeout(cliente().auth.signUp({
    email: dados.email,
    password: dados.senha,
    options: {
      data: { nome: dados.nome, departamento: dados.departamento },
      emailRedirectTo: destinoAuth(),
    },
  }), 20_000, 'O cadastro demorou demais');
  if (error) throw new Error(traduzirErroAuth(error.message));
  return data.session !== null;
}

/** Reenvia o e-mail de confirmação de conta (link expirado ou não recebido). */
export async function reenviarConfirmacao(email: string): Promise<void> {
  conferirDominio(email);
  const { error } = await comTimeout(cliente().auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: destinoAuth() },
  }), 20_000, 'O reenvio do e-mail de confirmação demorou demais');
  if (error) throw new Error(traduzirErroAuth(error.message));
}

export async function sair(): Promise<void> {
  await cliente().auth.signOut();
}

/**
 * Login corporativo (SSO) na conta real: redireciona para Google/Microsoft
 * via Supabase Auth. Exige o provedor habilitado no painel do Supabase
 * (passo a passo no README); se não estiver, o erro explica o que falta.
 */
export async function entrarComProvedor(provedor: ProvedorSso): Promise<void> {
  const redirectTo = destinoAuth();
  const { error } = await comTimeout(cliente().auth.signInWithOAuth(montarOpcoesOAuth(provedor, redirectTo)), 20_000, 'O login corporativo demorou demais');
  if (error) throw new Error(traduzirErroSso(error.message, provedor));
}

/** Envia o e-mail de recuperação de senha (link volta para este app). */
export async function recuperarSenha(email: string): Promise<void> {
  conferirDominio(email);
  const { error } = await comTimeout(cliente().auth.resetPasswordForEmail(email, {
    redirectTo: destinoAuth(),
  }), 20_000, 'O envio do e-mail de recuperação demorou demais');
  if (error) throw new Error(traduzirErroAuth(error.message));
}

/** Link de e-mail que não concluiu: `codigo` permite a tela oferecer a saída certa. */
export class ErroLinkEmail extends Error {
  codigo: string;
  constructor(codigo: string, mensagem: string) {
    super(mensagem);
    this.codigo = codigo;
  }
}

function traduzirErroLink(error: { message: string; code?: string }): ErroLinkEmail {
  const codigo = error.code ?? '';
  const m = error.message.toLowerCase();
  if (codigo === 'otp_expired' || m.includes('expired') || m.includes('invalid') || codigo === 'otp_disabled')
    return new ErroLinkEmail(
      'otp_expired',
      'Este link expirou ou já foi usado. Só o link mais novo vale — peça um novo abaixo.',
    );
  if (m.includes('rate limit') || m.includes('too many'))
    return new ErroLinkEmail('rate_limit', 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.');
  return new ErroLinkEmail(codigo || 'desconhecido', traduzirErroAuth(error.message));
}

/**
 * Aplica a sessão do retorno implícito (link do painel: convite/confirmação).
 * O cliente PKCE descartava esse retorno em silêncio; aqui o setSession
 * valida os tokens no servidor e a sessão passa a valer.
 */
export async function aplicarRetornoImplicit(retorno: RetornoImplicit): Promise<Session> {
  const { data, error } = await comTimeout(
    cliente().auth.setSession({ access_token: retorno.accessToken, refresh_token: retorno.refreshToken }),
    20_000,
    'A confirmação do link demorou demais',
  );
  if (error) throw traduzirErroLink(error);
  if (!data.session) throw new ErroLinkEmail('sem_sessao', 'Não foi possível concluir pelo link. Peça um novo abaixo.');
  return data.session;
}

/**
 * Conclui o link dos templates novos (token_hash) no clique do botão da tela
 * #/confirmar — nunca no GET, para scanner de e-mail não consumir o link.
 */
export async function confirmarTokenEmail(tokenHash: string, tipoLink: TipoLinkEmail): Promise<Session> {
  const { data, error } = await comTimeout(
    cliente().auth.verifyOtp({ token_hash: tokenHash, type: tipoLink }),
    20_000,
    'A confirmação do link demorou demais',
  );
  if (error) throw traduzirErroLink(error);
  if (!data.session) throw new ErroLinkEmail('sem_sessao', 'Não foi possível concluir pelo link. Peça um novo abaixo.');
  return data.session;
}

/** Define a nova senha na sessão de recuperação (link do e-mail). */
export async function definirNovaSenha(novaSenha: string): Promise<void> {
  if (novaSenha.length < 8) throw new Error('A senha deve ter pelo menos 8 caracteres.');
  const { error } = await comTimeout(cliente().auth.updateUser({ password: novaSenha }), 20_000, 'A troca de senha demorou demais');
  if (error) throw new Error(traduzirErroAuth(error.message));
}
