import type { Session } from '@supabase/supabase-js';
import type { Usuario } from './domain';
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
    return 'Este e-mail já tem conta. Use a aba Entrar ou recupere o acesso pelo e-mail cadastrado.';
  if (m.includes('password should be at least'))
    return 'A senha deve ter pelo menos 8 caracteres.';
  if (m.includes('rate limit') || m.includes('too many requests'))
    return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos ou use a demonstração sem cadastro.';
  return mensagem;
}

/** Monta o Usuario a partir da sessão, preferindo a linha de `perfis`. */
export async function usuarioDaSessao(sessao: Session): Promise<Usuario> {
  const { data } = await cliente()
    .from('perfis')
    .select('nome, papel, departamento')
    .eq('id', sessao.user.id)
    .maybeSingle();
  const meta = (sessao.user.user_metadata ?? {}) as Record<string, string | undefined>;
  return {
    id: sessao.user.id,
    nome: data?.nome ?? meta.nome ?? sessao.user.email?.split('@')[0] ?? 'Usuário',
    // Papel vem SÓ da tabela perfis (controlada pelo servidor). Metadado do
    // cadastro é editável pelo usuário e nunca pode promover ninguém.
    papel: data?.papel === 'tecnico' ? 'tecnico' : 'solicitante',
    departamento: data?.departamento ?? meta.departamento,
  };
}

export async function obterSessao(): Promise<Session | null> {
  const { data } = await cliente().auth.getSession();
  return data.session;
}

export function aoMudarSessao(cb: (sessao: Session | null) => void): () => void {
  const { data } = cliente().auth.onAuthStateChange((_evento, sessao) => cb(sessao));
  return () => data.subscription.unsubscribe();
}

export async function entrar(email: string, senha: string): Promise<void> {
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
