import type { Session } from '@supabase/supabase-js';
import type { CargoId, Usuario } from './domain';
import { dominioPermitido } from './sso';
import { supabase } from './supabase';
import { montarOpcoesOAuth, traduzirErroSso, type ProvedorSso } from './sso';

function cliente() {
  if (!supabase) throw new Error('Supabase não configurado.');
  return supabase;
}

function traduzirErroAuth(mensagem: string): string {
  const m = mensagem.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (m.includes('email not confirmed'))
    return 'Confirme seu e-mail antes de entrar. Procure o link do Supabase na caixa de entrada e no spam; enquanto isso, a demonstração sem cadastro continua disponível.';
  if (m.includes('user already registered') || m.includes('already been registered'))
    // Sem enumerar: não confirma se o e-mail já tem conta.
    return 'Não foi possível criar a conta com este e-mail. Se você já tiver conta, use a aba Entrar ou recupere a senha.';
  if (m.includes('password should be at least'))
    return 'A senha deve ter pelo menos 8 caracteres.';
  if (m.includes('rate limit') || m.includes('too many requests'))
    return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos ou use a demonstração sem cadastro.';
  return mensagem;
}

/** Monta o Usuario a partir da sessão, preferindo a linha de `perfis`. */
const CARGOS_VALIDOS: CargoId[] = ['admin', 'tecnico_senior', 'tecnico', 'atendente', 'solicitante', 'auditor'];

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
  let { data, error } = await cliente()
    .from('perfis')
    .select('nome, papel, departamento, cargo, empresa_id')
    .eq('id', sessao.user.id)
    .maybeSingle();
  if (error) {
    const basico = await cliente()
      .from('perfis')
      .select('nome, papel, departamento')
      .eq('id', sessao.user.id)
      .maybeSingle();
    data = basico.data ? { ...basico.data, cargo: null, empresa_id: null } : null;
  }
  const meta = (sessao.user.user_metadata ?? {}) as Record<string, string | undefined>;
  const cargo = CARGOS_VALIDOS.includes(data?.cargo as CargoId) ? (data!.cargo as CargoId) : undefined;
  return {
    id: sessao.user.id,
    nome: data?.nome ?? meta.nome ?? sessao.user.email?.split('@')[0] ?? 'Usuário',
    // Papel e cargo vêm SÓ da tabela perfis (controlada pelo servidor).
    // Metadado do cadastro é editável pelo usuário e nunca promove ninguém.
    papel: data?.papel === 'tecnico' ? 'tecnico' : 'solicitante',
    cargo,
    departamento: data?.departamento ?? meta.departamento,
    empresaId: (data?.empresa_id as string | null | undefined) ?? null,
  };
}

export async function obterSessao(): Promise<Session | null> {
  const { data } = await cliente().auth.getSession();
  return data.session;
}

export function aoMudarSessao(cb: (sessao: Session | null, evento?: string) => void): () => void {
  const { data } = cliente().auth.onAuthStateChange((evento, sessao) => cb(sessao, evento));
  return () => data.subscription.unsubscribe();
}

export async function entrar(email: string, senha: string): Promise<void> {
  conferirDominio(email);
  const { error } = await cliente().auth.signInWithPassword({ email, password: senha });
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
  const { data, error } = await cliente().auth.signUp({
    email: dados.email,
    password: dados.senha,
    options: {
      data: { nome: dados.nome, departamento: dados.departamento },
      emailRedirectTo: window.location.href.split('#')[0],
    },
  });
  if (error) throw new Error(traduzirErroAuth(error.message));
  return data.session !== null;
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
  const redirectTo = window.location.href.split('#')[0];
  const { error } = await cliente().auth.signInWithOAuth(montarOpcoesOAuth(provedor, redirectTo));
  if (error) throw new Error(traduzirErroSso(error.message, provedor));
}

/** Envia o e-mail de recuperação de senha (link volta para este app). */
export async function recuperarSenha(email: string): Promise<void> {
  const { error } = await cliente().auth.resetPasswordForEmail(email, {
    redirectTo: window.location.href.split('#')[0],
  });
  if (error) throw new Error(traduzirErroAuth(error.message));
}

/** Define a nova senha na sessão de recuperação (link do e-mail). */
export async function definirNovaSenha(novaSenha: string): Promise<void> {
  if (novaSenha.length < 8) throw new Error('A senha deve ter pelo menos 8 caracteres.');
  const { error } = await cliente().auth.updateUser({ password: novaSenha });
  if (error) throw new Error(traduzirErroAuth(error.message));
}
