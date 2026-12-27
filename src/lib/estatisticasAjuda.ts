// Estatísticas locais da central de ajuda (visualizações/votos por artigo).
// Separado de operacao.ts porque parte dos artigos embutidos (~17 kB): só
// as telas lazy da central/governança importam isto.
import { ARTIGOS } from './artigos';
import { estatisticasIniciais, type EstatisticasArtigos } from './helpcenter';
import { CHAVE_ESTAT, apagarEstatisticasAjuda } from './operacao';

function lerSalvo(): Record<string, unknown> | undefined {
  try {
    const bruto = localStorage.getItem(CHAVE_ESTAT);
    return bruto ? (JSON.parse(bruto) as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

export function carregarEstatisticas(agora: Date = new Date()): EstatisticasArtigos {
  const salvo = lerSalvo();
  if (salvo && typeof salvo === 'object' && !Array.isArray(salvo)) {
    const limpo: EstatisticasArtigos = {};
    for (const [id, v] of Object.entries(salvo).slice(0, 500)) {
      if (id === '__proto__' || id === 'constructor' || id === 'prototype') continue;
      if (!v || typeof v !== 'object') continue;
      const e = v as Record<string, unknown>;
      const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.min(1_000_000, Math.floor(x)) : 0);
      limpo[id] = {
        visualizacoes: num(e.visualizacoes),
        util: num(e.util),
        naoUtil: num(e.naoUtil),
        ultimaVisualizacao: typeof e.ultimaVisualizacao === 'string' ? e.ultimaVisualizacao : null,
        revisadoEm: typeof e.revisadoEm === 'string' ? e.revisadoEm : agora.toISOString().slice(0, 10),
      };
    }
    if (Object.keys(limpo).length) return { ...estatisticasIniciais(ARTIGOS, agora), ...limpo };
  }
  return estatisticasIniciais(ARTIGOS, agora);
}

export function salvarEstatisticas(stats: EstatisticasArtigos): void {
  try {
    localStorage.setItem(CHAVE_ESTAT, JSON.stringify(stats));
  } catch {
    /* ignora */
  }
}

export function restaurarEstatisticas(agora: Date = new Date()): EstatisticasArtigos {
  apagarEstatisticasAjuda();
  return carregarEstatisticas(agora);
}
