// Porta LEVE da conta real (chunk principal). O cliente Supabase e tudo o
// que fala com ele (auth, MFA, repositório, sincronização) ficam em chunks
// lazy: a tela de login e a demonstração não baixam ~213 kB de biblioteca
// que nunca usam. Quem precisa da conta real chama as funções daqui; a
// primeira chamada baixa o chunk e as seguintes reaproveitam a mesma
// promessa. Se o download falhar (offline), a promessa é descartada e a
// próxima tentativa baixa de novo — com mensagem honesta, nunca spinner
// infinito.
//
// Todas as funções têm a MESMA assinatura do módulo real (são assíncronas
// lá também), exceto `aoMudarSessao`, que devolve o cancelamento na hora e
// assina assim que o chunk chega.
import type * as ModAuth from './auth';
import type * as ModMfa from './mfa';

export const ERRO_CARREGAR_CONTA_REAL =
  'Não foi possível carregar a conta real agora. Confira a conexão e tente de novo.';

type Auth = typeof ModAuth;

let promessaAuth: Promise<Auth> | null = null;
let authCarregado: Auth | null = null;
const aoCarregar = new Set<() => void>();

/** Baixa (uma vez) o módulo de autenticação + cliente Supabase. */
export function carregarAuth(): Promise<Auth> {
  if (authCarregado) return Promise.resolve(authCarregado);
  if (!promessaAuth) {
    promessaAuth = import('./auth').then(
      (m) => {
        authCarregado = m;
        for (const cb of [...aoCarregar]) cb();
        return m;
      },
      () => {
        promessaAuth = null;
        throw new Error(ERRO_CARREGAR_CONTA_REAL);
      },
    );
  }
  return promessaAuth;
}

/** O chunk da conta real já está carregado nesta aba? */
export const contaRealCarregada = (): boolean => authCarregado !== null;

/** Avisa quando o chunk da conta real termina de carregar (ex.: a pessoa começou o login real). */
export function quandoContaRealCarregar(cb: () => void): () => void {
  aoCarregar.add(cb);
  return () => {
    aoCarregar.delete(cb);
  };
}

/** Começa a baixar em segundo plano (foco no formulário de login real), sem esperar. */
export function preCarregarContaReal(): void {
  void carregarAuth().catch(() => undefined);
}

let promessaMfa: Promise<typeof ModMfa> | null = null;
function carregarMfa(): Promise<typeof ModMfa> {
  if (!promessaMfa) {
    promessaMfa = import('./mfa').catch(() => {
      promessaMfa = null;
      throw new Error(ERRO_CARREGAR_CONTA_REAL);
    });
  }
  return promessaMfa;
}

export type Sessao = Awaited<ReturnType<Auth['obterSessao']>>;
export type { PessoaCargo } from './auth';

// ---- autenticação (mesmas assinaturas de ./auth) ---------------------------
export const obterSessao: Auth['obterSessao'] = () => carregarAuth().then((m) => m.obterSessao());
export const usuarioDaSessao: Auth['usuarioDaSessao'] = (s) => carregarAuth().then((m) => m.usuarioDaSessao(s));
export const entrar: Auth['entrar'] = (e, s) => carregarAuth().then((m) => m.entrar(e, s));
export const criarConta: Auth['criarConta'] = (d) => carregarAuth().then((m) => m.criarConta(d));
export const reenviarConfirmacao: Auth['reenviarConfirmacao'] = (e) => carregarAuth().then((m) => m.reenviarConfirmacao(e));
export const sair: Auth['sair'] = () => carregarAuth().then((m) => m.sair());
export const entrarComProvedor: Auth['entrarComProvedor'] = (p) => carregarAuth().then((m) => m.entrarComProvedor(p));
export const recuperarSenha: Auth['recuperarSenha'] = (e) => carregarAuth().then((m) => m.recuperarSenha(e));
export const aplicarRetornoImplicit: Auth['aplicarRetornoImplicit'] = (r) =>
  carregarAuth().then((m) => m.aplicarRetornoImplicit(r));
export const confirmarTokenEmail: Auth['confirmarTokenEmail'] = (t, tipo) =>
  carregarAuth().then((m) => m.confirmarTokenEmail(t, tipo));
export const definirNovaSenha: Auth['definirNovaSenha'] = (s) => carregarAuth().then((m) => m.definirNovaSenha(s));
export const salvarNomePerfil: Auth['salvarNomePerfil'] = (n) => carregarAuth().then((m) => m.salvarNomePerfil(n));
export const enviarFotoPerfil: Auth['enviarFotoPerfil'] = (f) => carregarAuth().then((m) => m.enviarFotoPerfil(f));
export const removerFotoPerfil: Auth['removerFotoPerfil'] = () => carregarAuth().then((m) => m.removerFotoPerfil());
export const listarFotosPerfis: Auth['listarFotosPerfis'] = () => carregarAuth().then((m) => m.listarFotosPerfis());
export const trocarSenha: Auth['trocarSenha'] = (s) => carregarAuth().then((m) => m.trocarSenha(s));
export const listarPessoasCargo: Auth['listarPessoasCargo'] = () => carregarAuth().then((m) => m.listarPessoasCargo());
export const definirCargoPessoa: Auth['definirCargoPessoa'] = (id, c) =>
  carregarAuth().then((m) => m.definirCargoPessoa(id, c));

/**
 * Assina mudanças de sessão. Devolve o cancelamento na hora; a assinatura de
 * verdade entra quando o chunk chega (o supabase-js emite INITIAL_SESSION ao
 * assinar, então nada que aconteceu no meio se perde). Falha no download
 * não assina nada — quem chamou já trata a sessão como ausente.
 */
export function aoMudarSessao(cb: Parameters<Auth['aoMudarSessao']>[0]): () => void {
  let cancelado = false;
  let cancelar: (() => void) | null = null;
  void carregarAuth()
    .then((m) => {
      if (!cancelado) cancelar = m.aoMudarSessao(cb);
    })
    .catch(() => undefined);
  return () => {
    cancelado = true;
    cancelar?.();
  };
}

// ---- MFA (desafio no login) -------------------------------------------------
export const desafioPendente: (typeof ModMfa)['desafioPendente'] = () => carregarMfa().then((m) => m.desafioPendente());
export const confirmarCodigoTotp: (typeof ModMfa)['confirmarCodigoTotp'] = (f, c) =>
  carregarMfa().then((m) => m.confirmarCodigoTotp(f, c));
