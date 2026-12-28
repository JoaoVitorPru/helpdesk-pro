// Parte LEVE da integração com o Supabase (fica no chunk principal).
//
// O cliente (@supabase/supabase-js: auth + realtime + storage + postgrest,
// ~213 kB) vive em ./supabase.ts e só é baixado quando a conta real precisa
// dele (sessão guardada, retorno de link de e-mail, login real) — ver
// ./contaReal.ts. Aqui ficam o que a primeira pintura precisa: saber se a
// conta real existe neste build, capturar o retorno implícito do e-mail
// ANTES de qualquer cliente PKCE existir, o host dos anexos e o timeout.
import { definirHostStorage } from './domain';
import { ErroDeRede, ehErroDeRede } from './erros';
import {
  lerRetornoAuth,
  lerRetornoImplicit,
  type RetornoAuth,
  type RetornoImplicit,
} from './fluxo-auth';

export const urlSupabase = import.meta.env.VITE_SUPABASE_URL as string | undefined;
export const chaveSupabase = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

// Retorno de link de e-mail do painel (convite/confirmação) volta implícito
// (#access_token=...&type=invite) e o cliente em PKCE recusa esse retorno em
// silêncio, descartando a sessão — o primeiro clique consumia o token e os
// seguintes viravam "link expirado". Captura ANTES de criar o cliente, limpa
// o hash (token fora da barra de endereço/histórico) e guarda na aba: se a
// pessoa recarregar na tela de confirmação/troca de conta, o link já
// consumido no servidor não se perde. Quem aplica é o App (setSession),
// depois de conferir se já existe outra sessão neste navegador.
// (O cliente é criado depois, em ./supabase.ts, que importa este módulo:
// a captura sempre roda antes.)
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

/** Este build tem conta real (variáveis do Supabase presentes)? Sem elas, só demonstração. */
export const supabaseConfigurado: boolean = Boolean(urlSupabase && chaveSupabase);

// Anexos https só do host exato deste projeto (urlImagemSegura).
try {
  definirHostStorage(urlSupabase ? new URL(urlSupabase).hostname : null);
} catch {
  definirHostStorage(null);
}

/**
 * Chave em que o supabase-js guarda a sessão (padrão da biblioteca:
 * `sb-<ref do projeto>-auth-token`). Serve só para decidir, SEM baixar o
 * cliente, se há sessão real a restaurar neste navegador.
 */
export function chaveSessaoSupabase(): string | null {
  if (!urlSupabase) return null;
  try {
    return `sb-${new URL(urlSupabase).hostname.split('.')[0]}-auth-token`;
  } catch {
    return null;
  }
}

/** Há sessão real (ou login PKCE em andamento) guardada neste navegador? */
export function haSessaoRealGuardada(): boolean {
  const chave = chaveSessaoSupabase();
  if (!chave) return false;
  try {
    return Boolean(localStorage.getItem(chave) || localStorage.getItem(`${chave}-code-verifier`));
  } catch {
    return false;
  }
}

/** A URL trouxe o retorno PKCE (?code=) que o cliente troca pela sessão ao nascer? */
export function retornoPkceNaUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).has('code');
  } catch {
    return false;
  }
}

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
  ])
    .catch((e: unknown) => {
      // Rede caiu no meio: o fetch rejeita com TypeError cru ("Load failed"
      // no Safari). Traduz aqui, na origem, para nenhuma tela exibir isso —
      // e marca como ErroDeRede para quem pode tentar de novo sozinho.
      if (ehErroDeRede(e) && !(e instanceof ErroDeRede))
        throw new ErroDeRede(
          contexto === 'O servidor demorou demais'
            ? 'Sem conexão com o servidor agora. Confira a internet e tente de novo.'
            : `${contexto}: sem conexão com o servidor agora. Confira a internet e tente de novo.`,
        );
      throw e;
    })
    .finally(() => clearTimeout(timer));
}
