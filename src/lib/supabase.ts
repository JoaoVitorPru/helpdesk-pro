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
