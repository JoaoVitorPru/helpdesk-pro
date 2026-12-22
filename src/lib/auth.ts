import type { Session } from '@supabase/supabase-js';
import type { Usuario } from './domain';
import { supabase } from './supabase';

function cliente() {
  if (!supabase) throw new Error('Supabase não configurado.');
  return supabase;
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
    papel: (data?.papel ?? meta.papel) === 'tecnico' ? 'tecnico' : 'solicitante',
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
  if (error) {
    throw new Error(
      error.message === 'Invalid login credentials'
        ? 'E-mail ou senha incorretos.'
        : error.message === 'Email not confirmed'
          ? 'Confirme seu e-mail antes de entrar (veja a caixa de entrada).'
          : error.message,
    );
  }
}

/** Cria a conta. Retorna `true` se já há sessão ativa, `false` se falta confirmar o e-mail. */
export async function criarConta(dados: {
  email: string;
  senha: string;
  nome: string;
  papel: 'tecnico' | 'solicitante';
  departamento: string;
}): Promise<boolean> {
  const { data, error } = await cliente().auth.signUp({
    email: dados.email,
    password: dados.senha,
    options: { data: { nome: dados.nome, papel: dados.papel, departamento: dados.departamento } },
  });
  if (error) throw new Error(error.message);
  return data.session !== null;
}

export async function sair(): Promise<void> {
  await cliente().auth.signOut();
}
