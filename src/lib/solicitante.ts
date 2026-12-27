// "Meus chamados" do solicitante: busca + chips de situação sobre a lista já
// carregada, e o contador do item Início da navegação.

import { normalizarTexto, type Chamado, type Status } from './domain';

export type SituacaoFiltro = 'todas' | 'andamento' | 'aguardando' | 'concluidos';

/** Rótulos simples, na ordem dos chips. */
export const CHIPS_SITUACAO: { id: SituacaoFiltro; rotulo: string }[] = [
  { id: 'todas', rotulo: 'Todas' },
  { id: 'andamento', rotulo: 'Em andamento' },
  { id: 'aguardando', rotulo: 'Aguardando você' },
  { id: 'concluidos', rotulo: 'Concluídos' },
];

/** Com até 3 chamados a lista cabe na tela: busca e chips só poluiriam. */
export const MIN_CHAMADOS_PARA_FILTRO = 4;

export function mostrarFiltroMeusChamados(total: number): boolean {
  return total >= MIN_CHAMADOS_PARA_FILTRO;
}

/** Os chips não se sobrepõem: cada chamado cai em exatamente um (além de Todas). */
const STATUS_DA_SITUACAO: Record<Exclude<SituacaoFiltro, 'todas'>, Status[]> = {
  andamento: ['aberto', 'em_atendimento'],
  aguardando: ['aguardando_solicitante'],
  concluidos: ['resolvido', 'fechado'],
};

export function situacaoCombina(c: Pick<Chamado, 'status'>, situacao: SituacaoFiltro): boolean {
  return situacao === 'todas' || STATUS_DA_SITUACAO[situacao].includes(c.status);
}

/** Busca por título ou código, sem diferenciar acento nem maiúsculas. Cada palavra precisa aparecer. */
export function buscaCombina(c: Pick<Chamado, 'titulo' | 'codigo'>, termo: string): boolean {
  const palavras = normalizarTexto(termo).split(/\s+/).filter(Boolean);
  if (!palavras.length) return true;
  const alvo = normalizarTexto(`${c.titulo} ${c.codigo}`);
  return palavras.every((p) => alvo.includes(p));
}

/** Filtra mantendo a ordem recebida. */
export function filtrarMeusChamados<T extends Pick<Chamado, 'titulo' | 'codigo' | 'status'>>(
  chamados: T[],
  termo: string,
  situacao: SituacaoFiltro,
): T[] {
  return chamados.filter((c) => situacaoCombina(c, situacao) && buscaCombina(c, termo));
}

/** Quantos chamados caem em cada chip (o número aparece no chip). */
export function contarPorSituacao(chamados: Pick<Chamado, 'status'>[]): Record<SituacaoFiltro, number> {
  const r: Record<SituacaoFiltro, number> = { todas: chamados.length, andamento: 0, aguardando: 0, concluidos: 0 };
  for (const c of chamados) {
    for (const s of ['andamento', 'aguardando', 'concluidos'] as const) if (situacaoCombina(c, s)) r[s]++;
  }
  return r;
}

/**
 * Contador do item Início: quantos CHAMADOS pedem atenção da pessoa — os que
 * aguardam a resposta dela OU têm aviso não lido. É contagem de chamados
 * distintos (um chamado aguardando você e com 3 avisos novos conta 1), para
 * não somar a mesma coisa duas vezes. O sininho segue contando avisos.
 */
export function contarAtencaoSolicitante(
  chamados: Pick<Chamado, 'id' | 'status'>[],
  chamadosComAvisoNaoLido: Iterable<string>,
): number {
  const ids = new Set(chamados.map((c) => c.id));
  const atencao = new Set<string>();
  for (const c of chamados) if (c.status === 'aguardando_solicitante') atencao.add(c.id);
  for (const id of chamadosComAvisoNaoLido) if (ids.has(id)) atencao.add(id);
  return atencao.size;
}
