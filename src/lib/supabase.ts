import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { definirHostStorage } from './domain';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Cliente do Supabase — `null` quando as variáveis de ambiente não estão configuradas (modo demo). */
export const supabase: SupabaseClient | null =
  url && chave
    ? createClient(url, chave, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
      })
    : null;

// Anexos https só do host exato deste projeto (urlImagemSegura).
try {
  definirHostStorage(url ? new URL(url).hostname : null);
} catch {
  definirHostStorage(null);
}

export const supabaseConfigurado: boolean = supabase !== null;

/**
 * Timeout das chamadas ao Supabase: lento/offline vira erro tratável com
 * retry, não spinner infinito. Aceita promessa pronta (race) ou fábrica
 * que recebe AbortSignal — com fábrica, a requisição é ABORTADA de verdade
 * (retry não duplica efeito de escrita que "deu timeout" mas gravou).
 */
export function comTimeout<T>(
  promessa: PromiseLike<T> | ((signal: AbortSignal) => PromiseLike<T>),
  ms = 20_000,
  contexto = 'O servidor demorou demais',
): Promise<T> {
  const controlador = typeof promessa === 'function' ? new AbortController() : null;
  const operacao = controlador
    ? (promessa as (signal: AbortSignal) => PromiseLike<T>)(controlador.signal)
    : (promessa as PromiseLike<T>);
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    Promise.resolve(operacao),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controlador?.abort();
        reject(new Error(`${contexto}. Confira a conexão e tente de novo.`));
      }, ms);
    }),
  ]).finally(() => clearTimeout(timer));
}
