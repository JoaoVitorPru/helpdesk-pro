// Erros de rede em linguagem de gente (28/12/2026, print do iPhone do dono):
// quando a requisição ao Supabase nem chega ao servidor (internet caiu no
// meio, Wi-Fi trocou, túnel), o fetch REJEITA com TypeError cru do navegador
// — "Load failed" no Safari, "Failed to fetch" no Chrome. Esse texto nunca
// pode chegar à tela, e operação idempotente merece uma nova tentativa
// automática antes de desistir.

/** Falha de rede já traduzida: quem chama pode tentar de novo com segurança. */
export class ErroDeRede extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroDeRede';
  }
}

const PADROES_REDE =
  /load failed|failed to fetch|networkerror|network request failed|the network connection was lost|a connection failure occurred|internet connection appears to be offline/i;

/** A falha foi de rede (requisição não chegou/resposta se perdeu)? */
export function ehErroDeRede(e: unknown): boolean {
  if (e instanceof ErroDeRede) return true;
  const texto = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  return PADROES_REDE.test(texto);
}

export const MENSAGEM_SEM_CONEXAO =
  'Sem conexão com o servidor agora. Confira a internet e tente de novo.';

/**
 * Texto seguro para a tela: erro de rede vira orientação em português;
 * mensagem já amigável (do domínio) passa; o resto cai no fallback.
 */
export function mensagemAmigavel(e: unknown, fallback: string): string {
  if (ehErroDeRede(e)) return MENSAGEM_SEM_CONEXAO;
  if (e instanceof Error && e.message.trim()) return e.message;
  return fallback;
}

/**
 * Uma nova tentativa automática, só em falha de rede e só para operação
 * idempotente (quem chama garante: id reservado/PK, nome de arquivo novo).
 * Erro de negócio/permissão não repete — repetir não muda a resposta.
 */
export async function tentarDeNovoSeRede<T>(
  operacao: () => Promise<T>,
  esperaMs = 1_200,
): Promise<T> {
  try {
    return await operacao();
  } catch (e) {
    if (!ehErroDeRede(e)) throw e;
    await new Promise((resolve) => setTimeout(resolve, esperaMs));
    return operacao();
  }
}
