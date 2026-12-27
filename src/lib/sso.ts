// Login corporativo (SSO) — onda 3, corrigido na 8.18.1.
//
// O botão de cada provedor SÓ aparece na tela de login se o provedor
// estiver habilitado de verdade no Supabase Auth. Antes os botões
// apareciam sempre e, com o provedor desligado no painel, o clique
// jogava a pessoa numa página crua do Supabase com o JSON
// {"code":400,...,"msg":"Unsupported provider: provider is not enabled"}
// (defeito achado testando no iPhone em 27/12/2026) — o redirect do
// OAuth acontece no navegador, então nenhum erro voltava para o app
// traduzir. Agora o app pergunta ao próprio Supabase, sem custo, quais
// provedores estão ligados (GET /auth/v1/settings, campo `external`) e
// falha fechado: sem resposta confiável, nenhum botão aparece.
// Habilitar de verdade continua sendo no painel (credenciais OAuth do
// Google/Microsoft — passo a passo no README); quando ligar lá, o botão
// aparece sozinho, sem novo deploy. Na demonstração não há SSO.

export type ProvedorSso = 'google' | 'microsoft';

export interface InfoProvedorSso {
  id: ProvedorSso;
  nome: string;
  /** Nome do provedor no Supabase Auth (o da Microsoft chama-se 'azure'). */
  provedorSupabase: 'google' | 'azure';
  descricao: string;
}

export const PROVEDORES_SSO: InfoProvedorSso[] = [
  {
    id: 'google',
    nome: 'Google Workspace',
    provedorSupabase: 'google',
    descricao: 'Entrar com a conta Google da empresa.',
  },
  {
    id: 'microsoft',
    nome: 'Microsoft 365',
    provedorSupabase: 'azure',
    descricao: 'Entrar com a conta Microsoft da empresa (Entra ID).',
  },
];

export function infoProvedor(id: ProvedorSso): InfoProvedorSso {
  return PROVEDORES_SSO.find((p) => p.id === id) ?? PROVEDORES_SSO[0];
}

/** Domínio de um e-mail, em minúsculas; '' se não parecer e-mail. */
export function dominioDoEmail(email: string): string {
  const partes = email.trim().toLowerCase().split('@');
  if (partes.length !== 2 || !partes[0] || !partes[1].includes('.')) return '';
  return partes[1];
}

const DOMINIOS_GOOGLE = ['gmail.com', 'googlemail.com'];
const DOMINIOS_MICROSOFT = ['outlook.com', 'hotmail.com', 'live.com', 'msn.com'];

/**
 * Sugere o provedor pelo domínio do e-mail digitado. Domínio de empresa
 * (vetor.com.br) não denuncia o provedor — retorna null e a pessoa escolhe.
 */
export function provedorSugerido(email: string): ProvedorSso | null {
  const dominio = dominioDoEmail(email);
  if (DOMINIOS_GOOGLE.includes(dominio)) return 'google';
  if (DOMINIOS_MICROSOFT.includes(dominio)) return 'microsoft';
  return null;
}

/**
 * Restrição opcional por domínio corporativo: lista vazia = qualquer domínio.
 * É a regra que, no Supabase, também deve ser imposta no servidor (hook/RLS) —
 * no navegador ela só orienta a pessoa.
 */
export function dominioPermitido(email: string, dominiosPermitidos: string[]): boolean {
  if (dominiosPermitidos.length === 0) return true;
  const dominio = dominioDoEmail(email);
  return dominiosPermitidos.some((d) => d.trim().toLowerCase().replace(/^@/, '') === dominio);
}

/** Opções do signInWithOAuth do Supabase para cada provedor. Puro e testável. */
export function montarOpcoesOAuth(
  provedor: ProvedorSso,
  redirectTo: string,
): { provider: 'google' | 'azure'; options: { redirectTo: string; scopes?: string } } {
  const info = infoProvedor(provedor);
  return {
    provider: info.provedorSupabase,
    options: {
      redirectTo,
      // A Microsoft só devolve o e-mail se o escopo for pedido explicitamente.
      ...(provedor === 'microsoft' ? { scopes: 'openid profile email' } : {}),
    },
  };
}

/**
 * Quais provedores SSO estão habilitados, a partir da resposta pública de
 * GET /auth/v1/settings do Supabase Auth (`{ external: { google: true,
 * azure: false, ... } }`). Puro e falha fechado: qualquer formato
 * inesperado devolve lista vazia — botão sem provedor ligado não aparece.
 */
export function provedoresHabilitadosNaConfig(config: unknown): ProvedorSso[] {
  if (!config || typeof config !== 'object') return [];
  const external = (config as { external?: unknown }).external;
  if (!external || typeof external !== 'object') return [];
  const flags = external as Record<string, unknown>;
  return PROVEDORES_SSO.filter((p) => flags[p.provedorSupabase] === true).map((p) => p.id);
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Resultado da consulta ao Auth, separando "confirmado" de "não deu para
 * confirmar": offline/timeout/HTTP de erro NÃO é provedor desligado, e a
 * mensagem para a pessoa precisa dizer a verdade em cada caso.
 */
export type ConsultaSso =
  | { estado: 'confirmado'; habilitados: ProvedorSso[] }
  | { estado: 'indisponivel' };

// Uma pergunta por projeto por carga de página: a tela de login monta,
// desmonta e remonta (trocar de modo, voltar) sem repetir a requisição.
// Só resposta confirmada entra no cache — falha passageira não esconde
// os botões até recarregar a página.
const cacheDeteccao = new Map<string, Promise<ConsultaSso>>();

export interface OpcoesConsultaSso {
  urlSupabase: string | undefined;
  chaveSupabase: string | undefined;
  fetchFn?: FetchFn;
  timeoutMs?: number;
  /** Ignora o cache da carga de página (revalidação no clique do botão). */
  forcar?: boolean;
}

/**
 * Pergunta ao Supabase Auth quais provedores SSO estão habilitados neste
 * projeto. Nunca rejeita: offline, timeout ou HTTP de erro devolvem
 * { estado: 'indisponivel' } — quem chama falha fechado (nenhum botão,
 * nenhum redirect) sem afirmar que o provedor está desligado.
 */
export function consultarProvedoresSso(opcoes: OpcoesConsultaSso): Promise<ConsultaSso> {
  const { urlSupabase, chaveSupabase } = opcoes;
  if (!urlSupabase || !chaveSupabase) return Promise.resolve({ estado: 'indisponivel' });
  const chaveCache = `${urlSupabase}|${chaveSupabase}`;
  const emCache = opcoes.forcar ? undefined : cacheDeteccao.get(chaveCache);
  if (emCache) return emCache;
  const fetchFn = opcoes.fetchFn ?? ((url, init) => fetch(url, init));
  const promessa = (async (): Promise<ConsultaSso> => {
    const controlador = new AbortController();
    const timer = setTimeout(() => controlador.abort(), opcoes.timeoutMs ?? 4_000);
    try {
      const resposta = await fetchFn(`${urlSupabase.replace(/\/$/, '')}/auth/v1/settings`, {
        headers: { apikey: chaveSupabase },
        signal: controlador.signal,
      });
      if (!resposta.ok) return { estado: 'indisponivel' };
      return { estado: 'confirmado', habilitados: provedoresHabilitadosNaConfig(await resposta.json()) };
    } catch {
      return { estado: 'indisponivel' };
    } finally {
      clearTimeout(timer);
    }
  })();
  cacheDeteccao.set(chaveCache, promessa);
  void promessa.then((r) => {
    if (r.estado === 'indisponivel' && cacheDeteccao.get(chaveCache) === promessa)
      cacheDeteccao.delete(chaveCache);
  });
  return promessa;
}

/**
 * Só os habilitados confirmados ([] quando indisponível) — é o que a tela
 * de login usa para decidir quais botões mostrar.
 */
export async function detectarProvedoresSso(opcoes: OpcoesConsultaSso): Promise<ProvedorSso[]> {
  const consulta = await consultarProvedoresSso(opcoes);
  return consulta.estado === 'confirmado' ? consulta.habilitados : [];
}

/** Traduz o erro mais comum ao ligar o SSO (provedor não habilitado no painel). */
export function traduzirErroSso(mensagem: string, provedor: ProvedorSso): string {
  const m = mensagem.toLowerCase();
  if (m.includes('provider is not enabled') || m.includes('unsupported provider')) {
    return `O login com ${infoProvedor(provedor).nome} ainda não foi habilitado no Supabase deste projeto. ` +
      'Quem administra precisa ativar o provedor em Authentication → Providers (passo a passo no README). ' +
      'Enquanto isso, entre com e-mail e senha ou use a demonstração.';
  }
  return 'Não foi possível entrar com o provedor corporativo. Tente de novo ou entre com e-mail e senha.';
}
