// Abertura de chamado em linguagem simples: impacto sem jargão e aviso de
// possível duplicado (sugestão, nunca bloqueio). Puro, sem UI.

import { normalizarTexto, type Chamado } from './domain';

export type Impacto = 'so_voce' | 'equipe' | 'empresa';

export const ROTULO_IMPACTO: Record<Impacto, string> = {
  so_voce: 'Só está parando você',
  equipe: 'Está parando sua equipe',
  empresa: 'Está parando a empresa toda',
};

/** Linha que entra na descrição para o técnico ver o impacto sem perguntar. */
export function linhaImpacto(impacto: Impacto): string {
  return `Impacto informado por quem abriu: ${ROTULO_IMPACTO[impacto].toLowerCase()}.`;
}

const PALAVRAS_VAZIAS = new Set([
  'para', 'com', 'sem', 'que', 'nao', 'uma', 'uns', 'umas', 'dos', 'das', 'por', 'pelo', 'pela',
  'esta', 'estao', 'muito', 'quando', 'desde', 'sobre', 'aqui', 'isso', 'esse', 'essa', 'este',
  'meu', 'minha', 'seu', 'sua', 'foi', 'ser', 'tem', 'ter', 'mais', 'menos', 'tambem', 'ja',
]);

function palavras(texto: string): Set<string> {
  return new Set(
    normalizarTexto(texto)
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length >= 3 && !PALAVRAS_VAZIAS.has(p)),
  );
}

export interface PossivelDuplicado {
  chamado: Pick<Chamado, 'id' | 'codigo' | 'titulo' | 'status'>;
  /** 0–1: quanto do texto novo já aparece no chamado aberto. */
  semelhanca: number;
}

/**
 * Acha um chamado ATIVO da própria pessoa parecido com o que ela está
 * escrevendo. Critério conservador (sugestão, não bloqueio): pelo menos
 * 3 palavras significativas em comum e metade das palavras do título novo
 * já presentes no chamado aberto (título + descrição). Sem texto
 * suficiente, não opina.
 */
export function possivelDuplicado(
  titulo: string,
  descricao: string,
  abertos: Pick<Chamado, 'id' | 'codigo' | 'titulo' | 'descricao' | 'status'>[],
): PossivelDuplicado | null {
  const doTitulo = palavras(titulo);
  if (doTitulo.size < 3) return null;
  const doTexto = palavras(`${titulo} ${descricao}`);
  let melhor: PossivelDuplicado | null = null;
  for (const c of abertos) {
    if (c.status === 'resolvido' || c.status === 'fechado') continue;
    const dele = palavras(`${c.titulo} ${c.descricao}`);
    const comunsTitulo = [...doTitulo].filter((p) => dele.has(p)).length;
    const comunsTexto = [...doTexto].filter((p) => dele.has(p)).length;
    if (comunsTitulo < 3) continue;
    const semelhanca = comunsTitulo / doTitulo.size;
    if (semelhanca < 0.5) continue;
    // Descrição também batendo reforça; título igual sozinho já basta.
    const placar = semelhanca + Math.min(0.2, comunsTexto / Math.max(doTexto.size, 1) / 5);
    if (!melhor || placar > melhor.semelhanca) melhor = { chamado: c, semelhanca: placar };
  }
  return melhor;
}
