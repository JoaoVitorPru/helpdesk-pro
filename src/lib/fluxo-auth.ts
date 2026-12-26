// Etapas fora do app (link do e-mail): leitura do retorno do Supabase Auth
// e textos humanos para cada situação. Puro e testável.
//
// Duas vias de retorno convivem:
// 1. Implícita (links atuais do painel: convite e "Send confirmation email"
//    voltam com #access_token=...&refresh_token=...&type=...). O cliente
//    Supabase roda em PKCE e RECUSA esse retorno em silêncio ("Not a valid
//    PKCE flow url") — era a causa do "link expirado toda hora": o primeiro
//    clique consumia o token no servidor, a sessão era descartada sem
//    mensagem e os cliques seguintes caíam em otp_expired. Por isso o app
//    captura esse retorno ANTES de criar o cliente (src/lib/supabase.ts),
//    limpa o hash e aplica a sessão com setSession.
// 2. token_hash (templates novos): o e-mail aponta para a rota própria
//    #/confirmar?token_hash=...&type=... e nada é verificado no GET — só o
//    clique no botão da tela chama verifyOtp. Scanner/prefetch de e-mail
//    não consome o link, e ele funciona em qualquer navegador.

/** Validade única dos links de e-mail (app e templates dizem o mesmo). */
export const VALIDADE_LINK_EMAIL = '24 horas';
/** Email OTP expiration correspondente, para conferir no painel (segundos). */
export const VALIDADE_LINK_EMAIL_SEGUNDOS = 86_400;

/** Tipos de link de e-mail que o app sabe concluir. */
export type TipoLinkEmail = 'invite' | 'signup' | 'email' | 'email_change' | 'recovery' | 'magiclink';

const TIPOS_LINK: ReadonlySet<string> = new Set(['invite', 'signup', 'email', 'email_change', 'recovery', 'magiclink']);

/** Convite e recuperação nascem sem senha (ou com senha esquecida): criar senha. */
export function linkPedeSenha(tipo: TipoLinkEmail): boolean {
  return tipo === 'invite' || tipo === 'recovery';
}

/** Título humano da tela de confirmação, por tipo de link. */
export function tituloConfirmacao(tipo: TipoLinkEmail): string {
  switch (tipo) {
    case 'invite': return 'Aceitar o convite';
    case 'recovery': return 'Criar uma nova senha';
    case 'email_change': return 'Confirmar a troca de e-mail';
    case 'magiclink': return 'Entrar pelo link do e-mail';
    default: return 'Confirmar seu e-mail';
  }
}

/** Texto da tela de confirmação: o que acontece ao tocar no botão. */
export function textoConfirmacao(tipo: TipoLinkEmail): string {
  switch (tipo) {
    case 'invite':
      return 'Você foi convidado para o HelpDesk Pro. Toque no botão para aceitar o convite e criar sua senha.';
    case 'recovery':
      return 'Toque no botão para continuar e escolher a nova senha da sua conta.';
    case 'email_change':
      return 'Toque no botão para confirmar que este novo e-mail é seu. Depois disso, é com ele que você entra.';
    case 'magiclink':
      return 'Toque no botão para entrar na sua conta. Não precisa de senha neste acesso.';
    default:
      return 'Falta um toque: confirme que este e-mail é seu para liberar a conta.';
  }
}

/** Rótulo do botão da tela de confirmação, por tipo de link. */
export function rotuloConfirmacao(tipo: TipoLinkEmail): string {
  switch (tipo) {
    case 'invite': return 'Aceitar convite e criar senha';
    case 'recovery': return 'Continuar para criar a senha';
    case 'email_change': return 'Confirmar troca de e-mail';
    case 'magiclink': return 'Entrar agora';
    default: return 'Confirmar meu e-mail';
  }
}

/** Aviso depois que o link conclui e a pessoa entra. */
export function avisoPosLink(tipo: TipoLinkEmail): string {
  switch (tipo) {
    case 'email_change': return 'E-mail confirmado. Daqui em diante, entre com o novo endereço.';
    case 'magiclink': return 'Você entrou pelo link do e-mail.';
    case 'invite': return 'Convite aceito. Bem-vindo ao HelpDesk Pro!';
    case 'recovery': return 'Senha definida. Você já está dentro da conta.';
    default: return 'E-mail confirmado. Você já está dentro da conta.';
  }
}

/** Retorno implícito válido capturado do hash (tokens do link do painel). */
export interface RetornoImplicit {
  tipoLink: TipoLinkEmail;
  accessToken: string;
  refreshToken: string;
}

/** Erro de link devolvido no hash (#error=...&error_code=otp_expired). */
export interface RetornoErro {
  tipo: 'erro';
  codigo: string;
  titulo: string;
  texto: string;
  acao: 'reenviar-confirmacao' | 'recuperar-senha' | 'entrar';
}

export type RetornoAuth = RetornoErro | null;

/**
 * Lê o retorno implícito do hash. Só aceita access_token + refresh_token +
 * type conhecido; qualquer outra coisa (rota do app, lixo) devolve null e
 * nada é aplicado.
 */
export function lerRetornoImplicit(hash: string): RetornoImplicit | null {
  const bruto = hash.replace(/^#/, '');
  if (!bruto.includes('access_token')) return null;
  const params = new URLSearchParams(bruto);
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  const tipo = params.get('type') ?? '';
  if (!accessToken || !refreshToken || !TIPOS_LINK.has(tipo)) return null;
  return { tipoLink: tipo as TipoLinkEmail, accessToken, refreshToken };
}

/**
 * O Supabase devolve erro de link no hash (#error=...&error_code=otp_expired).
 * Sem tratar, a pessoa caía no login sem explicação nenhuma.
 */
export function lerRetornoAuth(hash: string): RetornoAuth {
  const bruto = hash.replace(/^#/, '');
  if (!bruto.includes('error')) return null;
  const params = new URLSearchParams(bruto);
  const codigo = params.get('error_code') ?? params.get('error') ?? '';
  if (!codigo) return null;
  if (codigo === 'otp_expired' || codigo === 'otp_disabled') {
    return {
      tipo: 'erro',
      codigo,
      titulo: 'Este link expirou',
      texto:
        `Links de e-mail valem por ${VALIDADE_LINK_EMAIL}, só funcionam uma vez e só o link mais novo vale: ` +
        'se você pediu outro e-mail depois, este aqui deixou de funcionar. ' +
        'Peça um novo abaixo ou entre normalmente se já confirmou.',
      acao: 'reenviar-confirmacao',
    };
  }
  if (codigo === 'access_denied') {
    return {
      tipo: 'erro',
      codigo,
      titulo: 'Não foi possível usar este link',
      texto:
        'O link pode já ter sido usado ou ter sido aberto em outro navegador. ' +
        'Tente entrar normalmente; se não lembrar a senha, peça um novo link de recuperação.',
      acao: 'recuperar-senha',
    };
  }
  return {
    tipo: 'erro',
    codigo,
    titulo: 'Algo deu errado com este link',
    texto: 'Não conseguimos concluir a confirmação. Tente entrar normalmente ou peça um novo link.',
    acao: 'entrar',
  };
}

/** Rota própria dos templates novos: #/confirmar?token_hash=...&type=... */
export interface RotaConfirmar {
  tokenHash: string;
  tipoLink: TipoLinkEmail;
}

export function lerRotaConfirmar(hash: string): RotaConfirmar | null {
  const m = /^#\/confirmar\?(.+)$/.exec(hash);
  if (!m) return null;
  const params = new URLSearchParams(m[1]);
  const tokenHash = params.get('token_hash');
  const tipo = params.get('type') ?? '';
  if (!tokenHash || !TIPOS_LINK.has(tipo)) return null;
  return { tokenHash, tipoLink: tipo as TipoLinkEmail };
}

/** É a rota de confirmação (mesmo incompleta)? Para mostrar explicação, não login cru. */
export function ehRotaConfirmar(hash: string): boolean {
  return hash === '#/confirmar' || hash.startsWith('#/confirmar?');
}

/**
 * E-mail e id dentro do access_token, SÓ para exibir ("Continuar como
 * fulano@...") e comparar com a sessão atual. Quem valida o token de
 * verdade é o servidor, no setSession/verifyOtp.
 */
export function identidadeDoToken(accessToken: string): { id: string | null; email: string | null } {
  try {
    const parte = accessToken.split('.')[1];
    if (!parte) return { id: null, email: null };
    const json = atob(parte.replace(/-/g, '+').replace(/_/g, '/'));
    const payload = JSON.parse(json) as { sub?: unknown; email?: unknown };
    return {
      id: typeof payload.sub === 'string' ? payload.sub : null,
      email: typeof payload.email === 'string' ? payload.email : null,
    };
  } catch {
    return { id: null, email: null };
  }
}

/** Força da senha em linguagem simples (mínimo do projeto: 8 caracteres). */
export function avaliarSenha(senha: string): { nivel: 0 | 1 | 2 | 3; rotulo: string } {
  if (senha.length < 8) return { nivel: 0, rotulo: 'Use pelo menos 8 caracteres.' };
  let pontos = 1;
  if (senha.length >= 12) pontos++;
  if (/[a-z]/.test(senha) && /[A-Z]/.test(senha)) pontos++;
  if (/\d/.test(senha)) pontos++;
  if (/[^A-Za-z0-9]/.test(senha)) pontos++;
  if (pontos <= 2) return { nivel: 1, rotulo: 'Senha aceitável. Misturar letras, números e símbolos deixa mais forte.' };
  if (pontos === 3) return { nivel: 2, rotulo: 'Senha boa.' };
  return { nivel: 3, rotulo: 'Senha forte.' };
}
