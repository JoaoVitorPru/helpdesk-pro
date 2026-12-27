// Cliente do Supabase (parte PESADA — chunk lazy). Só é importado por
// módulos da conta real (auth, mfa, sincronização, repositório Supabase),
// que o App carrega via import() dinâmico (./contaReal.ts). A captura do
// retorno implícito de e-mail roda em ./supabaseConfig.ts, importado aqui
// ANTES do createClient: o cliente PKCE nunca vê (nem descarta) o token.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { chaveSupabase, urlSupabase } from './supabaseConfig';

export {
  comTimeout,
  limparRetornoEmailGuardado,
  retornoEmailErro,
  retornoEmailImplicit,
  supabaseConfigurado,
} from './supabaseConfig';

/** Cliente do Supabase — `null` quando as variáveis de ambiente não estão configuradas (modo demo). */
export const supabase: SupabaseClient | null =
  urlSupabase && chaveSupabase
    ? createClient(urlSupabase, chaveSupabase, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
      })
    : null;
