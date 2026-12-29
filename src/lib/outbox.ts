// Outbox persistente da sincronização (v8.8): toda edição de cadastro na
// conta real vira uma operação gravada no navegador ANTES de tentar a rede.
// Se a rede cair, a aba fechar ou o banco recusar, a operação continua aqui
// e é tentada de novo (backoff) na próxima abertura, ao voltar a conexão e
// periodicamente — edição não enviada nunca é descartada em silêncio.
//
// Desenho:
// - 'parte': "envie o estado atual desta parte". O payload NÃO é uma foto
//   velha: na hora do envio lê-se o espelho local atual, então mexidas
//   seguidas coalescem numa operação só e a última edição sempre vai.
// - 'apagar': remoção EXPLÍCITA capturada no momento em que a pessoa
//   removeu o item no app (diff entre o antes e o depois daquela edição).
//   Nunca se apaga no banco por diferença de coleção na hora do envio —
//   espelho velho de outro navegador não apaga dado remoto.
// - 'pessoal': filtros salvos / notificações lidas (payload pequeno, vai
//   junto; coalesce pela chave).
// - 'voto': voto útil/não útil num artigo do banco.
//
// Falha transitória (rede, timeout, FK que ainda vai resolver) reagenda com
// backoff. Esgotadas as tentativas rápidas (v8.17), a operação NÃO sai da
// fila: passa a tentar de hora em hora, vai para o fim da fila (não trava as
// outras) e o selo de sincronização mostra que há pendência. Falha
// permanente (RLS/check — repetir igual não adianta) sai da fila, mas fica
// registrada em "recusadas" (o selo mostra até a pessoa ver) além do aviso.
// Cortar no teto de 200 avisa (toast + selo), nunca é silencioso.
// Nada finge que gravou.

export type OperacaoOutbox =
  | { id: string; tipo: 'parte'; parte: string; criadaEm: string; tentativas: number; proximaEm: number }
  | { id: string; tipo: 'apagar'; tabela: string; ids: string[]; rotulo: string; criadaEm: string; tentativas: number; proximaEm: number }
  | { id: string; tipo: 'pessoal'; chave: 'filtros' | 'lidas'; valor: unknown; criadaEm: string; tentativas: number; proximaEm: number }
  | { id: string; tipo: 'voto'; artigoId: string; util: boolean; criadaEm: string; tentativas: number; proximaEm: number };

export type NovaOperacao =
  | { tipo: 'parte'; parte: string }
  | { tipo: 'apagar'; tabela: string; ids: string[]; rotulo: string }
  | { tipo: 'pessoal'; chave: 'filtros' | 'lidas'; valor: unknown }
  | { tipo: 'voto'; artigoId: string; util: boolean };

export interface StorageOutbox {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
  removeItem(chave: string): void;
}

const storagePadrao = (): StorageOutbox | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

export const chaveOutbox = (escopo: string): string => `helpdesk-pro-outbox:${escopo}`;
export const chaveRecusadas = (escopo: string): string => `helpdesk-pro-outbox-recusadas:${escopo}`;

// ---- Observadores (selo de sincronização, avisos) -------------------------
const ouvintes = new Set<(escopo: string) => void>();
/** Avisa quando a fila (ou as recusadas) de um escopo mudam NESTA aba. Outras abas: evento 'storage'. */
export function assinarOutbox(cb: (escopo: string) => void): () => void {
  ouvintes.add(cb);
  return () => {
    ouvintes.delete(cb);
  };
}
const avisarMudanca = (escopo: string) => {
  for (const cb of [...ouvintes]) cb(escopo);
};

export interface AvisoCorteOutbox {
  escopo: string;
  descartadas: OperacaoOutbox[];
}
let avisoCorte: ((aviso: AvisoCorteOutbox) => void) | null = null;
/** Quem mostra o toast quando a fila passa do teto (o App registra). */
export function definirAvisoCorteOutbox(cb: ((aviso: AvisoCorteOutbox) => void) | null): void {
  avisoCorte = cb;
}

/** Tentativas rápidas (backoff 5 s → 5 min); depois, retry espaçado. */
export const MAX_TENTATIVAS_OUTBOX = 8;
/** Retry espaçado depois das tentativas rápidas: de hora em hora, sem desistir. */
export const RETRY_ESPACADO_MS = 60 * 60_000;
/** Teto de operações guardadas (proteção de quota; coalescência mantém baixo). */
export const MAX_OPERACOES_OUTBOX = 200;

let seq = 0;
const novoIdOp = (): string => `op-${Date.now().toString(36)}-${(++seq).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Tabelas que uma operação 'apagar' pode tocar (as coleções que o app
 *  remove de verdade). Fora da lista = operação forjada/corrompida no
 *  storage: descarta na leitura em vez de executar delete arbitrário
 *  com o token da conta (defesa em profundidade; a RLS continua mandando). */
export const TABELAS_APAGAR_OUTBOX = new Set([
  'equipes', 'chamado_equipe', 'ativos', 'servicos_catalogo', 'macros',
  'regras_automacao', 'contratos', 'visoes_relatorio', 'webhooks_saida',
  'integracoes_conectadas', 'status_servicos', 'status_incidentes',
  'status_historico', 'cmdb_itens', 'cmdb_relacionamentos', 'cmdb_vinculos',
  'ordens_servico', 'solicitantes_importados',
]);
export const MAX_VALOR_PESSOAL_OUTBOX = 200_000;

function validaOp(v: unknown): OperacaoOutbox | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const base = {
    id: typeof o.id === 'string' ? o.id : novoIdOp(),
    criadaEm: typeof o.criadaEm === 'string' ? o.criadaEm : new Date().toISOString(),
    tentativas: typeof o.tentativas === 'number' && Number.isFinite(o.tentativas) ? Math.max(0, Math.floor(o.tentativas)) : 0,
    proximaEm: typeof o.proximaEm === 'number' && Number.isFinite(o.proximaEm) ? o.proximaEm : 0,
  };
  if (o.tipo === 'parte' && typeof o.parte === 'string') return { ...base, tipo: 'parte', parte: o.parte };
  if (o.tipo === 'apagar' && typeof o.tabela === 'string' && TABELAS_APAGAR_OUTBOX.has(o.tabela) && Array.isArray(o.ids))
    return {
      ...base, tipo: 'apagar', tabela: o.tabela,
      ids: o.ids.filter((x): x is string => typeof x === 'string' && x.length <= 200).slice(0, 500),
      rotulo: typeof o.rotulo === 'string' ? o.rotulo.slice(0, 120) : o.tabela,
    };
  if (o.tipo === 'pessoal' && (o.chave === 'filtros' || o.chave === 'lidas')) {
    try {
      if (JSON.stringify(o.valor)?.length > MAX_VALOR_PESSOAL_OUTBOX) return null;
    } catch { return null; }
    return { ...base, tipo: 'pessoal', chave: o.chave, valor: o.valor };
  }
  if (o.tipo === 'voto' && typeof o.artigoId === 'string')
    return { ...base, tipo: 'voto', artigoId: o.artigoId, util: o.util === true };
  return null;
}

export function lerOutbox(escopo: string, storage: StorageOutbox | null = storagePadrao()): OperacaoOutbox[] {
  if (!storage) return [];
  try {
    const bruto = storage.getItem(chaveOutbox(escopo));
    if (!bruto) return [];
    const lista = JSON.parse(bruto) as unknown;
    if (!Array.isArray(lista)) return [];
    return lista.flatMap((v) => validaOp(v) ?? []).slice(0, MAX_OPERACOES_OUTBOX);
  } catch {
    return [];
  }
}

function gravarOutbox(escopo: string, fila: OperacaoOutbox[], storage: StorageOutbox | null): boolean {
  if (!storage) return false;
  try {
    if (!fila.length) storage.removeItem(chaveOutbox(escopo));
    else storage.setItem(chaveOutbox(escopo), JSON.stringify(fila.slice(0, MAX_OPERACOES_OUTBOX)));
    avisarMudanca(escopo);
    return true;
  } catch {
    return false;
  }
}

// ---- Recusadas (falha permanente / corte no teto): visível até a pessoa ver --
export interface Recusada {
  /** O que não subiu (parte, tabela, chave pessoal ou voto). */
  alvo: string;
  motivo: 'recusada' | 'teto';
  em: string;
}
export const MAX_RECUSADAS = 20;

const alvoDaOperacao = (op: OperacaoOutbox): string =>
  op.tipo === 'parte' ? op.parte : op.tipo === 'apagar' ? op.rotulo : op.tipo === 'pessoal' ? op.chave : 'voto';

export function lerRecusadas(escopo: string, storage: StorageOutbox | null = storagePadrao()): Recusada[] {
  if (!storage) return [];
  try {
    const lista = JSON.parse(storage.getItem(chaveRecusadas(escopo)) ?? '[]') as unknown;
    if (!Array.isArray(lista)) return [];
    return lista
      .filter((r): r is Recusada =>
        !!r && typeof r === 'object' && typeof (r as Recusada).alvo === 'string' &&
        ((r as Recusada).motivo === 'recusada' || (r as Recusada).motivo === 'teto') && typeof (r as Recusada).em === 'string')
      .map((r) => ({ alvo: r.alvo.slice(0, 120), motivo: r.motivo, em: r.em }))
      .slice(-MAX_RECUSADAS);
  } catch {
    return [];
  }
}

function registrarRecusadas(escopo: string, ops: OperacaoOutbox[], motivo: Recusada['motivo'], storage: StorageOutbox | null, agora: Date): void {
  if (!storage || !ops.length) return;
  try {
    const lista = [...lerRecusadas(escopo, storage), ...ops.map((op) => ({ alvo: alvoDaOperacao(op), motivo, em: agora.toISOString() }))];
    storage.setItem(chaveRecusadas(escopo), JSON.stringify(lista.slice(-MAX_RECUSADAS)));
    avisarMudanca(escopo);
  } catch {
    /* sem espaço: o toast já avisou */
  }
}

/** A pessoa viu o aviso das recusadas: limpa o registro (o dado continua local). */
export function limparRecusadas(escopo: string, storage: StorageOutbox | null = storagePadrao()): void {
  try {
    storage?.removeItem(chaveRecusadas(escopo));
    avisarMudanca(escopo);
  } catch {
    /* ignora */
  }
}

/** "Tentar agora": tira a espera de todas as operações (o flush seguinte tenta já). */
export function reagendarAgora(escopo: string, storage: StorageOutbox | null = storagePadrao()): void {
  const fila = lerOutbox(escopo, storage);
  if (fila.some((o) => o.proximaEm > 0)) gravarOutbox(escopo, fila.map((o) => ({ ...o, proximaEm: 0 })), storage);
}

/** Operações em retry espaçado (passaram das tentativas rápidas). */
export const emRetryEspacado = (fila: OperacaoOutbox[]): number =>
  fila.filter((o) => o.tentativas >= MAX_TENTATIVAS_OUTBOX).length;

/**
 * Enfileira coalescendo: parte/pessoal/voto substituem a operação pendente
 * equivalente (vale a edição mais nova); apagar junta os ids da mesma tabela.
 * A operação coalescida volta para o fim da fila (ordem causal: apagar
 * depois de enviar, enviar depois de apagar, conforme a última ação).
 */
export function enfileirarOutbox(
  escopo: string,
  nova: NovaOperacao,
  storage: StorageOutbox | null = storagePadrao(),
  agora: Date = new Date(),
): OperacaoOutbox[] {
  const fila = lerOutbox(escopo, storage);
  const base = { id: novoIdOp(), criadaEm: agora.toISOString(), tentativas: 0, proximaEm: 0 };
  let op: OperacaoOutbox;
  let resto = fila;
  if (nova.tipo === 'parte') {
    resto = fila.filter((o) => !(o.tipo === 'parte' && o.parte === nova.parte));
    op = { ...base, tipo: 'parte', parte: nova.parte };
  } else if (nova.tipo === 'pessoal') {
    resto = fila.filter((o) => !(o.tipo === 'pessoal' && o.chave === nova.chave));
    op = { ...base, tipo: 'pessoal', chave: nova.chave, valor: nova.valor };
  } else if (nova.tipo === 'voto') {
    resto = fila.filter((o) => !(o.tipo === 'voto' && o.artigoId === nova.artigoId));
    op = { ...base, tipo: 'voto', artigoId: nova.artigoId, util: nova.util };
  } else {
    const anterior = fila.find((o) => o.tipo === 'apagar' && o.tabela === nova.tabela);
    resto = fila.filter((o) => o !== anterior);
    const ids = [...new Set([...(anterior?.tipo === 'apagar' ? anterior.ids : []), ...nova.ids])].slice(0, 500);
    op = { ...base, tipo: 'apagar', tabela: nova.tabela, ids, rotulo: nova.rotulo };
  }
  if (op.tipo === 'apagar' && !op.ids.length) return fila;
  const completa = [...resto, op];
  const novaFila = completa.slice(-MAX_OPERACOES_OUTBOX);
  gravarOutbox(escopo, novaFila, storage);
  // Teto (proteção de quota; a coalescência deixa improvável): as mais
  // antigas saem, mas COM aviso e registro — nunca em silêncio.
  const descartadas = completa.slice(0, completa.length - novaFila.length);
  if (descartadas.length) {
    registrarRecusadas(escopo, descartadas, 'teto', storage, agora);
    avisoCorte?.({ escopo, descartadas });
  }
  return novaFila;
}

export const temPartePendente = (fila: OperacaoOutbox[], parte: string): boolean =>
  fila.some((o) => o.tipo === 'parte' && o.parte === parte);

/** Ids com remoção explícita ainda pendente numa tabela (não ressuscitar na mescla). */
export function idsApagandoPendentes(fila: OperacaoOutbox[], tabela: string): Set<string> {
  const ids = new Set<string>();
  for (const o of fila) if (o.tipo === 'apagar' && o.tabela === tabela) for (const id of o.ids) ids.add(id);
  return ids;
}

/** Backoff: 5s, 10s, 20s… teto de 5 min. Determinístico (testável). */
export const atrasoRetryMs = (tentativas: number): number =>
  Math.min(5 * 60_000, 5_000 * 2 ** Math.max(0, tentativas));

export type ResultadoExecucao =
  | { ok: true }
  /** Não é hora / pré-condição ausente (ex.: tabela ainda não existe): mantém sem contar falha. */
  | { ok: false; adiar: true }
  /** Falhou; permanente = RLS/check (não adianta repetir igual). */
  | { ok: false; adiar?: false; permanente?: boolean; aviso?: string };

export interface ResultadoFlush {
  enviadas: OperacaoOutbox[];
  /**
   * Operações que falharam nesta passada. `desistiu`: recusa permanente (saiu
   * da fila, registrada em recusadas). `espacada`: acabou de passar das
   * tentativas rápidas — segue na fila, de hora em hora.
   */
  falhas: { op: OperacaoOutbox; aviso?: string; desistiu: boolean; espacada?: boolean }[];
  restantes: number;
}

/**
 * Executa a fila em ordem, uma operação por vez. Para na primeira falha
 * transitória (preserva a ordem causal: um apagar não passa na frente do
 * envio que falhou). Falha permanente/desistência remove a operação e
 * segue para as próximas.
 */
const flushesEmAndamento = new Set<string>();

export interface OpcoesFlush {
  escopo: string;
  executar: (op: OperacaoOutbox) => Promise<ResultadoExecucao>;
  storage?: StorageOutbox | null;
  agora?: () => number;
  /**
   * Só estas operações entram nesta passada; as outras nem são tocadas
   * (ordem e espera intactas). É o flush pessoal (filtros/lidas/voto) na
   * mesma fila dos chamados: responder "adiar" para a operação alheia
   * jogava o chamado para o fim da fila com 60 s de espera (Onda 6).
   * A ordem causal vale entre as elegíveis; operação pessoal não
   * depende de operação de chamado, então pular é seguro.
   */
  apenas?: (op: OperacaoOutbox) => boolean;
}

export async function flushOutbox(opcoes: OpcoesFlush): Promise<ResultadoFlush> {
  // Um flush por escopo: telas pessoais e useOperacao compartilham a fila;
  // dois flushes juntos executariam a mesma operação duas vezes.
  if (flushesEmAndamento.has(opcoes.escopo))
    return { enviadas: [], falhas: [], restantes: lerOutbox(opcoes.escopo, opcoes.storage ?? undefined).length };
  flushesEmAndamento.add(opcoes.escopo);
  try {
    return await flushOutboxInterno(opcoes);
  } finally {
    flushesEmAndamento.delete(opcoes.escopo);
  }
}

async function flushOutboxInterno(opcoes: OpcoesFlush): Promise<ResultadoFlush> {
  const storage = opcoes.storage === undefined ? storagePadrao() : opcoes.storage;
  const agora = opcoes.agora ?? Date.now;
  const enviadas: OperacaoOutbox[] = [];
  const falhas: ResultadoFlush['falhas'] = [];

  for (;;) {
    const fila = lerOutbox(opcoes.escopo, storage);
    // Estritamente em ordem entre as elegíveis: a cabeça reagendada
    // segura as seguintes (um apagar nunca passa na frente do envio
    // que falhou). Sem "apenas", elegível é a fila inteira.
    const op = opcoes.apenas ? fila.find(opcoes.apenas) : fila[0];
    if (!op || op.proximaEm > agora()) return { enviadas, falhas, restantes: fila.length };

    let resultado: ResultadoExecucao;
    try {
      resultado = await opcoes.executar(op);
    } catch {
      resultado = { ok: false };
    }

    // Relê a fila: durante o envio pode ter entrado edição nova (coalescida
    // com outro id). Só removemos/atualizamos a operação que executamos.
    const atual = lerOutbox(opcoes.escopo, storage);
    const aindaLa = atual.find((o) => o.id === op.id);

    if (resultado.ok) {
      enviadas.push(op);
      if (aindaLa) gravarOutbox(opcoes.escopo, atual.filter((o) => o.id !== op.id), storage);
      continue;
    }
    if (resultado.adiar) {
      // Pré-condição ausente (ex.: tabela ainda não existe): gira para o
      // fim da fila com 60s de espera e deixa as outras andarem.
      if (aindaLa)
        gravarOutbox(
          opcoes.escopo,
          [...atual.filter((o) => o.id !== op.id), { ...aindaLa, proximaEm: agora() + 60_000 }],
          storage,
        );
      // Quem decide parar é o topo do loop (primeira elegível e sua
      // espera) — olhar fila[0] aqui erraria com "apenas".
      continue;
    }
    const tentativas = op.tentativas + 1;
    const desistiu = resultado.permanente === true;
    const espacada = !desistiu && tentativas >= MAX_TENTATIVAS_OUTBOX;
    falhas.push({ op, aviso: resultado.aviso, desistiu, espacada: espacada && op.tentativas < MAX_TENTATIVAS_OUTBOX });
    if (aindaLa) {
      if (desistiu) {
        gravarOutbox(opcoes.escopo, atual.filter((o) => o.id !== op.id), storage);
        registrarRecusadas(opcoes.escopo, [op], 'recusada', storage, new Date(agora()));
      } else if (espacada) {
        // Passou das tentativas rápidas: não desiste. Vai para o fim da fila
        // com espera de 1 h (as outras andam) e o selo mostra a pendência.
        gravarOutbox(
          opcoes.escopo,
          [...atual.filter((o) => o.id !== op.id), { ...aindaLa, tentativas, proximaEm: agora() + RETRY_ESPACADO_MS }],
          storage,
        );
      } else {
        gravarOutbox(
          opcoes.escopo,
          atual.map((o) => (o.id === op.id ? { ...o, tentativas, proximaEm: agora() + atrasoRetryMs(tentativas) } : o)),
          storage,
        );
      }
    }
    if (espacada) continue; // idem: o topo do loop decide
    if (!desistiu) {
      // Transitória: para aqui para preservar a ordem; o próximo flush
      // (timer/online/reabertura) retoma da mesma operação.
      return { enviadas, falhas, restantes: lerOutbox(opcoes.escopo, storage).length };
    }
  }
}
