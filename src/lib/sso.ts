// Login corporativo (SSO) — onda 3.
//
// Na demonstração, os botões Google/Microsoft são SIMULADOS e rotulados:
// nenhum provedor é chamado. Na conta real, o caminho é o Supabase Auth
// (signInWithOAuth) com o provedor habilitado no painel do Supabase —
// passo a passo no README, sem credencial nova guardada no app.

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
