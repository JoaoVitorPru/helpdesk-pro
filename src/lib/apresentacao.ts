// Apresentação de boas-vindas (8.19.0): três slides passo a passo antes
// da tela de cadastro/login, só para quem chega novo. Lógica pura da
// decisão de mostrar — a tela mora em src/telas/Apresentacao.tsx.
//
// Regras (pedido do Jota em 27/12/2026, com critério de não travar ninguém):
// - primeira visita à raiz, sem conta e sem sessão: mostra os slides;
// - quem já viu (pulou ou concluiu), quem já está logado (demo ou conta
//   real) e quem volta depois de usar: nunca vê de novo neste navegador;
// - fluxo de e-mail (link de confirmação/recuperação, erro de link) e
//   rota profunda (#/ajuda, #/status, #/widget…): vai direto ao destino,
//   sem slide no meio do caminho;
// - concluir leva ao cadastro; "já tenho conta" e "pular" levam ao login;
//   a demonstração continua a um toque, sem cadastro.

export const CHAVE_APRESENTACAO = 'helpdesk-pro-apresentacao-v1';

type Leitura = Pick<Storage, 'getItem'>;
type Escrita = Pick<Storage, 'setItem'>;

export function jaViuApresentacao(storage: Leitura): boolean {
  try {
    return storage.getItem(CHAVE_APRESENTACAO) !== null;
  } catch {
    // Sem acesso ao armazenamento, não prende ninguém nos slides.
    return true;
  }
}

export function marcarApresentacaoVista(storage: Escrita): void {
  try {
    storage.setItem(CHAVE_APRESENTACAO, 'vista');
  } catch {
    /* navegador sem espaço/permissão: a apresentação só não fica lembrada */
  }
}

export interface ContextoApresentacao {
  /** Já existe usuário nesta abertura (demo salva ou sessão real). */
  logado: boolean;
  /** A apresentação já foi vista/pulada neste navegador. */
  jaViu: boolean;
  /** Hash da URL na abertura ('' ou '#' = raiz). */
  hash: string;
  /** Retorno de link de e-mail ou erro dele aguardando na tela de login. */
  fluxoEmail: boolean;
}

export function deveMostrarApresentacao(ctx: ContextoApresentacao): boolean {
  if (ctx.logado || ctx.jaViu || ctx.fluxoEmail) return false;
  // Só na chegada pela raiz: link direto para ajuda/status/widget ou
  // retorno de e-mail (#error=…, #access_token=…) não ganha slide no meio.
  return ctx.hash === '' || ctx.hash === '#' || ctx.hash === '#/';
}
