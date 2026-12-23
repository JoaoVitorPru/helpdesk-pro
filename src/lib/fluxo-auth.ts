// Etapas fora do app (link do e-mail): leitura do retorno do Supabase Auth
// e textos humanos para cada situação. Puro e testável.

export type RetornoAuth =
  | { tipo: 'erro'; codigo: string; titulo: string; texto: string; acao: 'reenviar-confirmacao' | 'recuperar-senha' | 'entrar' }
  | null;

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
        'Links de confirmação e de recuperação valem por tempo limitado e só funcionam uma vez. ' +
        'Peça um novo link abaixo — o anterior deixa de valer.',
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
