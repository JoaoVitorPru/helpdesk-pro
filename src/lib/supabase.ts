import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { definirHostStorage } from './domain';
import {
  lerRetornoAuth,
  lerRetornoImplicit,
  type RetornoAuth,
  type RetornoImplicit,
} from './fluxo-auth';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

// Retorno de link de e-mail do painel (convite/confirmação) volta implícito
// (#access_token=...&type=invite) e o cliente em PKCE recusa esse retorno em
// silêncio, descartando a sessão — o primeiro clique consumia o token e os
// seguintes viravam "link expirado". Captura ANTES de criar o cliente, limpa
// o hash (token fora da barra de endereço/histórico) e guarda na aba: se a
// pessoa recarregar na tela de confirmação/troca de conta, o link já
// consumido no servidor não se perde. Quem aplica é o App (setSession),
// depois de conferir se já existe outra sessão neste navegador.
const CHAVE_RETORNO_EMAIL = 'helpdesk-pro-retorno-email';

function capturarRetornoEmail(): { implicit: RetornoImplicit | null; erro: RetornoAuth } {
  if (typeof window === 'undefined') return { implicit: null, erro: null };
  const implicit = lerRetornoImplicit(window.location.hash);
  const erro = implicit ? null : lerRetornoAuth(window.location.hash);
  if (implicit || erro) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  if (implicit) {
    try {
      sessionStorage.setItem(CHAVE_RETORNO_EMAIL, JSON.stringify(implicit));
    } catch {
      /* sem storage: vale só nesta carga de página */
    }
    return { implicit, erro: null };
  }
  if (erro) return { implicit: null, erro };
  // Recarregou no meio do fluxo: recupera o retorno guardado nesta aba.
  try {
    const guardado = sessionStorage.getItem(CHAVE_RETORNO_EMAIL);
    if (guardado) {
      const parsed = JSON.parse(guardado) as RetornoImplicit;
      if (parsed?.accessToken && parsed?.refreshToken && parsed?.tipoLink) {
        return { implicit: parsed, erro: null };
      }
    }
  } catch {
    /* guardado ilegível: ignora */
  }
  return { implicit: null, erro: null };
}

const retornoCapturado = capturarRetornoEmail();

/** Link de e-mail (implícito) aguardando aplicação pelo App, se houver. */
export const retornoEmailImplicit: RetornoImplicit | null = retornoCapturado.implicit;
/** Erro de link de e-mail capturado do hash, para a tela de login explicar. */
export const retornoEmailErro: RetornoAuth = retornoCapturado.erro;

/** Link aplicado ou descartado: não reaplica em recarregamentos seguintes. */
export function limparRetornoEmailGuardado(): void {
  try {
    sessionStorage.removeItem(CHAVE_RETORNO_EMAIL);
  } catch {
    /* nada a limpar */
  }
}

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
