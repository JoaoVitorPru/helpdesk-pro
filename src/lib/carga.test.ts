// Carga/estresse LOCAL (v8.29, Onda 6) — repetido no estado atual, sem
// fingir concorrência real: é a lógica pura (busca, filtro, ordem da
// fila, outbox) sob volume, nesta máquina, sem rede e sem Supabase.
// Não mede latência do banco, limite de requisições nem muitos usuários
// reais ao mesmo tempo; isso seria gasto/risco no projeto publicado.
// Os tempos são impressos para o docs/qualidade.md; os tetos de tempo
// são largos de propósito (pegar regressão de ordem de grandeza, não
// brigar com máquina lenta de CI).
import { describe, expect, it } from 'vitest';
import { buscarChamadosGlobal, filtrarChamados, FILTROS_VAZIOS, ordenarChamados, type Chamado } from './domain';
import { chamadoTeste } from './fabricaTeste';
import { enfileirarOutbox, flushOutbox, lerOutbox, lerRecusadas, MAX_OPERACOES_OUTBOX, type StorageOutbox } from './outbox';

/** RNG com semente fixa: a mesma massa em toda rodada. */
function rng(semente: number) {
  let a = semente >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PRIORIDADES = ['baixa', 'media', 'alta', 'critica'] as const;
const STATUS = ['aberto', 'em_atendimento', 'aguardando_solicitante', 'resolvido', 'fechado'] as const;
const TEMAS = ['impressora', 'vpn', 'outlook', 'senha', 'monitor', 'rede', 'sistema', 'acesso'];

function massaDeChamados(n: number): Chamado[] {
  const aleatorio = rng(20261229);
  const base = new Date('2026-11-01T12:00:00.000Z').getTime();
  return Array.from({ length: n }, (_, i) => {
    const tema = TEMAS[Math.floor(aleatorio() * TEMAS.length)];
    // Segundos variados: dado real não tem 10 mil chamados em 56 datas
    // iguais (empate em massa mediria o desempate, não a ordenação).
    const criado = new Date(base + Math.floor(aleatorio() * 55 * 86_400) * 1000 + i);
    return chamadoTeste({
      id: `carga-${i}`,
      codigo: `CH-${2000 + i}`,
      // A cada 100, um título conhecido: a busca tem gabarito exato.
      titulo: i % 100 === 0 ? 'Impressora fiscal sem papel' : `Problema de ${tema} no setor ${i % 12}`,
      descricao: `Relato ${i}: ${tema} parou de funcionar depois da atualização.`,
      prioridade: PRIORIDADES[Math.floor(aleatorio() * PRIORIDADES.length)],
      status: STATUS[Math.floor(aleatorio() * STATUS.length)],
      solicitante: `Pessoa ${i % 240}`,
      tecnico: aleatorio() < 0.6 ? `Técnico ${i % 18}` : null,
      criadoEm: criado.toISOString(),
      atualizadoEm: new Date(criado.getTime() + 3_600_000).toISOString(),
      resolvidoEm: null,
      comentarios: [
        {
          id: `cm-${i}`,
          autor: 'Técnico 1',
          papel: 'tecnico' as const,
          texto: `Verificando ${tema} com o solicitante.`,
          criadoEm: criado.toISOString(),
          anexos: [],
        },
      ],
    });
  });
}

function medir<T>(rotulo: string, fn: () => T): { resultado: T; ms: number } {
  const inicio = performance.now();
  const resultado = fn();
  const ms = performance.now() - inicio;
  process.stdout.write(`[carga] ${rotulo}: ${ms.toFixed(1)} ms\n`);
  return { resultado, ms };
}

describe('carga local: 10.000 chamados', () => {
  const chamados = massaDeChamados(10_000);
  const agora = new Date('2026-12-29T12:00:00.000Z');

  it('busca global acha exatamente o gabarito, rápido', () => {
    // Primeira busca monta o cache de texto; a segunda é a tecla seguinte.
    const primeira = medir('busca global 10k (fria)', () => buscarChamadosGlobal(chamados, 'impressora fiscal'));
    expect(primeira.resultado).toHaveLength(100);
    expect(primeira.ms).toBeLessThan(3_000);
    const segunda = medir('busca global 10k (cache quente)', () => buscarChamadosGlobal(chamados, 'impressora fiscal'));
    expect(segunda.resultado).toHaveLength(100);
    expect(segunda.ms).toBeLessThan(1_000);
    // Código sem hífen continua achando um só no meio da massa.
    expect(buscarChamadosGlobal(chamados, 'ch10499')).toHaveLength(1);
  });

  it('filtro + ordem SLA da fila: ativos antes de encerrados, ninguém some', () => {
    const { resultado, ms } = medir('filtrar+ordenar SLA 10k', () =>
      filtrarChamados(chamados, { ...FILTROS_VAZIOS }, 'sla', agora),
    );
    expect(resultado).toHaveLength(10_000);
    const primeiroEncerrado = resultado.findIndex((c) => c.status === 'resolvido' || c.status === 'fechado');
    expect(resultado.slice(primeiroEncerrado).every((c) => c.status === 'resolvido' || c.status === 'fechado')).toBe(true);
    expect(new Set(resultado.map((c) => c.id)).size).toBe(10_000);
    expect(ms).toBeLessThan(3_000);
  });

  it('todas as ordens da fila completam sem perder nem duplicar', () => {
    for (const ordem of ['sla', 'antigos', 'novos', 'prioridade', 'atualizados'] as const) {
      const { resultado, ms } = medir(`ordenar ${ordem} 10k`, () => ordenarChamados(chamados, ordem, agora));
      expect(new Set(resultado.map((c) => c.id)).size).toBe(10_000);
      expect(ms).toBeLessThan(3_000);
    }
  });
});

describe('estresse local: outbox no teto', () => {
  function storageFalso(): StorageOutbox {
    const mapa = new Map<string, string>();
    return {
      getItem: (k) => mapa.get(k) ?? null,
      setItem: (k, v) => void mapa.set(k, v),
      removeItem: (k) => void mapa.delete(k),
    };
  }
  const ESCOPO = 'conta:11111111-2222-3333-4444-555555555555';

  it('250 enfileiradas respeitam o teto de 200 e o flush misto não executa nada duas vezes', async () => {
    const s = storageFalso();
    for (let i = 0; i < 250; i++) enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: `parte-${i}` }, s);
    expect(lerOutbox(ESCOPO, s)).toHaveLength(MAX_OPERACOES_OUTBOX);

    const executadas = new Set<string>();
    let repetidas = 0;
    let n = 0;
    const inicio = performance.now();
    const r = await flushOutbox({
      escopo: ESCOPO,
      storage: s,
      executar: async (op) => {
        if (executadas.has(op.id)) repetidas++;
        executadas.add(op.id);
        n++;
        // Mistura determinística: 1 em 3 recusada permanente, resto ok.
        return n % 3 === 0 ? { ok: false, permanente: true } : { ok: true };
      },
    });
    process.stdout.write(`[carga] flush outbox 200 misto: ${(performance.now() - inicio).toFixed(1)} ms\n`);
    expect(repetidas).toBe(0);
    expect(executadas.size).toBe(MAX_OPERACOES_OUTBOX);
    expect(r.enviadas.length + r.falhas.filter((f) => f.desistiu).length).toBe(MAX_OPERACOES_OUTBOX);
    expect(lerOutbox(ESCOPO, s)).toHaveLength(0);
    // Recusadas ficam visíveis, com teto próprio (não crescem sem fim).
    expect(lerRecusadas(ESCOPO, s).length).toBeGreaterThan(0);
    expect(lerRecusadas(ESCOPO, s).length).toBeLessThanOrEqual(20);
  });

  it('falha transitória na cabeça para o flush e preserva a ordem das 200', async () => {
    const s = storageFalso();
    for (let i = 0; i < 200; i++) enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: `p-${i}` }, s);
    const antes = lerOutbox(ESCOPO, s).map((o) => o.id);
    let tentativas = 0;
    const r = await flushOutbox({
      escopo: ESCOPO,
      storage: s,
      agora: () => 1_000_000,
      executar: async () => {
        tentativas++;
        return { ok: false };
      },
    });
    expect(tentativas).toBe(1);
    expect(r.enviadas).toHaveLength(0);
    expect(lerOutbox(ESCOPO, s).map((o) => o.id)).toEqual(antes);
  });
});
