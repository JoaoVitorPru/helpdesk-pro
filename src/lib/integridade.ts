// Integridade da gravação na conta real (v8.16, bloco C): lógica pura
// extraída do repositório Supabase para ser testada sem banco.
//
// - Listagem com teto honesto: se a base passa do teto, a tela sabe e avisa.
// - Trava otimista: UPDATE que não pegou linha separa "mudou enquanto você
//   editava" de "sem permissão/não existe".
// - Idempotência: id gerado no cliente e reaproveitado na nova tentativa;
//   chave primária repetida = já gravado, não duplicado.
// - Aviso pós-gravação: depois do ponto de não-retorno, falha auxiliar vira
//   aviso junto do chamado salvo, nunca erro que convide a repetir.

import type { Chamado } from './domain';

// ---------------------------------------------------------------------------
// 6) Listagem paginada com teto
// ---------------------------------------------------------------------------

/** Chamados carregados por vez na conta real. */
export const PAGINA_LISTAGEM = 500;
/**
 * Teto da listagem. O app guarda a lista inteira na memória da aba, com
 * comentários, histórico e anexos de cada chamado — sem teto, uma base
 * grande vira download e memória sem limite. Passou do teto: a tela avisa.
 */
export const TETO_LISTAGEM = 5_000;

/** A listagem parou no teto: quantos vieram e quantos existem (null = não deu para contar). */
export interface ListagemLimitada {
  mostrados: number;
  total: number | null;
}

export interface ResultadoPaginado<T> {
  linhas: T[];
  limitada: ListagemLimitada | null;
}

/**
 * Busca páginas [de, ate] até acabar ou até o teto. Página cheia no teto =
 * pode haver mais: conta o total (só nesse caso, para não pagar a contagem
 * sempre) e devolve `limitada`. Nunca corta calado.
 */
export async function paginarComTeto<T>(opcoes: {
  buscarPagina: (de: number, ate: number) => Promise<T[]>;
  contarTotal: () => Promise<number | null>;
  pagina?: number;
  teto?: number;
}): Promise<ResultadoPaginado<T>> {
  const pagina = opcoes.pagina ?? PAGINA_LISTAGEM;
  const teto = opcoes.teto ?? TETO_LISTAGEM;
  const linhas: T[] = [];
  let ultimaCheia = false;
  for (let de = 0; de < teto; de += pagina) {
    const ate = Math.min(de + pagina, teto) - 1;
    const lote = await opcoes.buscarPagina(de, ate);
    linhas.push(...lote);
    ultimaCheia = lote.length >= ate - de + 1;
    if (!ultimaCheia) break;
  }
  if (!ultimaCheia || linhas.length < teto) return { linhas, limitada: null };
  let total: number | null = null;
  try {
    total = await opcoes.contarTotal();
  } catch {
    total = null;
  }
  // Exatamente no teto e a contagem confirma que não há mais: nada faltou.
  if (total !== null && total <= linhas.length) return { linhas, limitada: null };
  return { linhas, limitada: { mostrados: linhas.length, total } };
}

const numero = (n: number) => n.toLocaleString('pt-BR');

// ---------------------------------------------------------------------------
// 6b) Listas de pessoas (técnicos, cargos, fotos): paginar até o fim
// ---------------------------------------------------------------------------

/** Pessoas por página (perfis). */
export const PAGINA_PERFIS = 500;
/** Trava de segurança: além disto a aba não carrega, e AVISA (nunca some calado). */
export const TETO_PERFIS = 20_000;
/** URLs assinadas por chamada ao Storage (o resto do app também assina em lotes de 100). */
export const LOTE_ASSINATURA = 100;

let avisoTeto: ((mensagem: string) => void) | null = null;
/** Quem mostra o aviso de teto atingido (o App registra o toast). */
export function definirAvisoTeto(cb: ((mensagem: string) => void) | null): void {
  avisoTeto = cb;
}
export function avisarTeto(mensagem: string): void {
  avisoTeto?.(mensagem);
}

/**
 * Busca páginas [de, ate] até vir uma página incompleta (fim de verdade).
 * Só para na trava de segurança — e então devolve `cortado: true` para quem
 * chamou avisar. Ordem estável é responsabilidade de quem busca (coluna
 * única de desempate, como `id`).
 */
export async function paginarAteOFim<T>(
  buscarPagina: (de: number, ate: number) => Promise<T[]>,
  pagina = PAGINA_PERFIS,
  teto = TETO_PERFIS,
): Promise<{ linhas: T[]; cortado: boolean }> {
  const linhas: T[] = [];
  for (let de = 0; de < teto; de += pagina) {
    const ate = Math.min(de + pagina, teto) - 1;
    const lote = await buscarPagina(de, ate);
    linhas.push(...lote);
    if (lote.length < ate - de + 1) return { linhas, cortado: false };
  }
  return { linhas, cortado: true };
}

/** Divide em lotes (ex.: caminhos para assinar no Storage). */
export function emLotes<T>(itens: T[], tamanho = LOTE_ASSINATURA): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
}

export const textoTetoPessoas = (oque: string): string =>
  `Há mais de ${numero(TETO_PERFIS)} ${oque} no servidor: só os primeiros ${numero(TETO_PERFIS)} (em ordem alfabética) foram carregados nesta tela.`;

/** Texto do aviso permanente da lista (equipe). Não promete busca no servidor: a busca do app é local. */
export function textoListagemLimitada(l: ListagemLimitada): string {
  const de = l.total !== null ? ` de ${numero(l.total)}` : '';
  return (
    `Mostrando os ${numero(l.mostrados)} chamados mais recentes${de}. ` +
    'Os mais antigos não foram carregados: busca, filtros, contagens e relatórios desta tela consideram só estes.'
  );
}

// ---------------------------------------------------------------------------
// 7) Trava otimista
// ---------------------------------------------------------------------------

export const MENSAGEM_CONFLITO =
  'Este chamado mudou enquanto você editava. Recarregue para ver a versão nova — o que você escreveu continua aqui.';

/** Outra pessoa (ou outra aba) gravou o chamado depois da versão em que esta edição se baseou. */
export class ConflitoEdicaoError extends Error {
  readonly tipo = 'conflito' as const;
  readonly chamadoId: string;
  constructor(chamadoId: string) {
    super(MENSAGEM_CONFLITO);
    this.name = 'ConflitoEdicaoError';
    this.chamadoId = chamadoId;
  }
}

export function ehConflitoEdicao(e: unknown): e is ConflitoEdicaoError {
  return e instanceof ConflitoEdicaoError;
}

/**
 * Instante em microssegundos desde a época. O Postgres guarda microssegundos;
 * Date.parse só milissegundos — duas versões no mesmo milissegundo não podem
 * parecer iguais. null = texto que não é data.
 */
export function instanteMicros(iso: string): number | null {
  const m = /^(.*T\d{2}:\d{2}:\d{2})(?:[.,](\d+))?(.*)$/.exec(iso.trim());
  if (!m) return null;
  const base = Date.parse(`${m[1]}${m[3] || 'Z'}`);
  if (Number.isNaN(base)) return null;
  const frac = (m[2] ?? '').slice(0, 6).padEnd(6, '0');
  return base * 1000 + Number(frac);
}

export function mesmoInstante(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const x = instanteMicros(a);
  const y = instanteMicros(b);
  return x !== null && x === y;
}

/**
 * UPDATE com `.eq('atualizado_em', esperado)` não pegou linha. Relida a
 * linha (com o mesmo RLS de leitura):
 * - não veio → não existe ou a pessoa não enxerga: sem permissão;
 * - veio com outra versão → conflito (mudou enquanto editava);
 * - veio com a mesma versão → o RLS de UPDATE barrou: sem permissão.
 */
export function decidirUpdateSemLinha(
  releitura: { atualizado_em: string } | null,
  esperado: string,
): 'conflito' | 'sem_permissao' {
  if (!releitura) return 'sem_permissao';
  return mesmoInstante(releitura.atualizado_em, esperado) ? 'sem_permissao' : 'conflito';
}

export const MENSAGEM_SEM_PERMISSAO_UPDATE =
  'Sem permissão para alterar este chamado, ou ele não existe mais (nada foi gravado).';

// ---------------------------------------------------------------------------
// 8) Idempotência e aviso pós-gravação
// ---------------------------------------------------------------------------

/** Erro do PostgREST é "chave primária já existe" desta tabela? (retry de algo que já gravou) */
export function ehPkDuplicada(erro: { code?: string; message?: string; details?: string } | null | undefined, tabela: string): boolean {
  if (!erro || erro.code !== '23505') return false;
  const texto = `${erro.message ?? ''} ${erro.details ?? ''}`;
  // Só a PK: outra unique (ex.: codigo do chamado) duplicada é erro de verdade.
  return texto.includes(`${tabela}_pkey`) || /Key \(id\)=/.test(texto);
}

export function uuidAleatorio(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Fallback v4 (navegador antigo / contexto sem crypto.randomUUID).
  const b = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  return formatarUuid(b);
}

function formatarUuid(b: Uint8Array): string {
  const h = [...b.slice(0, 16)].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/**
 * UUID determinístico (formato v5, SHA-256 truncado) de um texto: a mesma
 * nota de merge / linha de histórico sempre gera o mesmo id, então gravar
 * de novo bate na PK em vez de duplicar. Sem crypto.subtle (contexto
 * inseguro), cai para aleatório — perde só a idempotência, nunca grava errado.
 */
export async function uuidDeterministico(texto: string): Promise<string> {
  const subtle = typeof crypto !== 'undefined' ? crypto.subtle : undefined;
  if (!subtle) return uuidAleatorio();
  const hash = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(`helpdesk-pro:${texto}`)));
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  return formatarUuid(hash);
}

/**
 * Reserva de id por tentativa: a mesma operação (mesma chave) repetida
 * depois de falha/timeout reusa o id — se a primeira tinha gravado, a PK
 * acusa e vira sucesso. Concluída, a chave sai: repetir de propósito
 * depois de dar certo cria outro registro.
 */
export function criarReservaIds(opcoes: { validadeMs?: number; agora?: () => number; gerar?: () => string } = {}) {
  const validade = opcoes.validadeMs ?? 15 * 60_000;
  const agora = opcoes.agora ?? Date.now;
  const gerar = opcoes.gerar ?? uuidAleatorio;
  const reservas = new Map<string, { id: string; em: number }>();
  return {
    reservar(chave: string): string {
      const t = agora();
      for (const [k, r] of reservas) if (t - r.em > validade) reservas.delete(k);
      const existente = reservas.get(chave);
      if (existente) return existente.id;
      const id = gerar();
      reservas.set(chave, { id, em: t });
      return id;
    },
    concluir(chave: string): void {
      reservas.delete(chave);
    },
    get tamanho(): number {
      return reservas.size;
    },
  };
}

/** Chave da operação: mesma intenção = mesma chave (JSON evita colisão por separador). */
export const chaveOperacao = (...partes: unknown[]): string => JSON.stringify(partes);

const avisos = new WeakMap<Chamado, string>();

/** Marca o chamado devolvido com um aviso "gravou, mas…" (não altera o dado). */
export function comAviso(chamado: Chamado, aviso: string | null | undefined): Chamado {
  if (aviso) avisos.set(chamado, aviso);
  return chamado;
}

/** Aviso pós-gravação deste chamado devolvido, se houver. */
export function avisoDaGravacao(chamado: unknown): string | null {
  return chamado && typeof chamado === 'object' ? avisos.get(chamado as Chamado) ?? null : null;
}

/**
 * Junta falhas parciais numa frase só: "Comentário publicado, mas X e Y."
 * Começa pelo que DEU certo — a pessoa não deve repetir a ação.
 */
export function montarAviso(inicio: string, falhas: string[]): string | null {
  const unicas = [...new Set(falhas)];
  if (!unicas.length) return null;
  const lista = unicas.length === 1 ? unicas[0] : `${unicas.slice(0, -1).join(', ')} e ${unicas[unicas.length - 1]}`;
  return `${inicio}, mas ${lista}.`;
}

/**
 * Executa um passo auxiliar depois do ponto de não-retorno: falhou (erro do
 * banco ou exceção/timeout) → registra a falha e segue. PK duplicada da
 * própria tabela conta como gravado (retry de algo que já tinha subido).
 */
export async function passoAuxiliar(
  falhas: string[],
  descricaoFalha: string,
  tabela: string | null,
  fn: () => PromiseLike<{ error: { code?: string; message?: string; details?: string } | null }>,
): Promise<boolean> {
  try {
    const { error } = await fn();
    if (!error || (tabela && ehPkDuplicada(error, tabela))) return true;
  } catch {
    /* timeout/rede: cai no aviso */
  }
  falhas.push(descricaoFalha);
  return false;
}
