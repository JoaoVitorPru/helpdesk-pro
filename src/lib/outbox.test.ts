// Outbox persistente (v8.8): coalescência, ordem causal, backoff,
// desistência com aviso e remoção explícita — a edição não enviada
// sobrevive a fechar a aba e nunca é descartada em silêncio.
import { describe, expect, it } from 'vitest';
import {
  atrasoRetryMs,
  enfileirarOutbox,
  flushOutbox,
  idsApagandoPendentes,
  lerOutbox,
  MAX_TENTATIVAS_OUTBOX,
  temPartePendente,
  type OperacaoOutbox,
  type StorageOutbox,
} from './outbox';

function storageFalso(): StorageOutbox & { mapa: Map<string, string> } {
  const mapa = new Map<string, string>();
  return {
    mapa,
    getItem: (k) => mapa.get(k) ?? null,
    setItem: (k, v) => { mapa.set(k, v); },
    removeItem: (k) => { mapa.delete(k); },
  };
}

const ESCOPO = 'conta:11111111-2222-3333-4444-555555555555';

describe('enfileirar', () => {
  it('coalesce parte/pessoal/voto e junta ids de apagar', () => {
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'ativos' }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'ativos' }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'apagar', tabela: 'ativos', ids: ['a1'], rotulo: 'ativos' }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'apagar', tabela: 'ativos', ids: ['a2', 'a1'], rotulo: 'ativos' }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'pessoal', chave: 'lidas', valor: ['n1'] }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'pessoal', chave: 'lidas', valor: ['n1', 'n2'] }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'voto', artigoId: 'art-1', util: true }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'voto', artigoId: 'art-1', util: false }, s);

    const fila = lerOutbox(ESCOPO, s);
    expect(fila).toHaveLength(4);
    expect(temPartePendente(fila, 'ativos')).toBe(true);
    expect(idsApagandoPendentes(fila, 'ativos')).toEqual(new Set(['a1', 'a2']));
    expect(fila.find((o) => o.tipo === 'pessoal')).toMatchObject({ valor: ['n1', 'n2'] });
    expect(fila.find((o) => o.tipo === 'voto')).toMatchObject({ util: false });
  });

  it('sobrevive a reler do storage e ignora lixo gravado', () => {
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'macros' }, s);
    expect(lerOutbox(ESCOPO, s)).toHaveLength(1);
    s.setItem(`helpdesk-pro-outbox:${ESCOPO}`, '[{"tipo":"desconhecido"},42,null]');
    expect(lerOutbox(ESCOPO, s)).toHaveLength(0);
    s.setItem(`helpdesk-pro-outbox:${ESCOPO}`, 'não é json');
    expect(lerOutbox(ESCOPO, s)).toHaveLength(0);
  });
});

describe('flush', () => {
  it('envia em ordem e limpa a fila', async () => {
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'equipes' }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'ativos' }, s);
    const ordem: string[] = [];
    const r = await flushOutbox({
      escopo: ESCOPO, storage: s,
      executar: async (op) => { ordem.push(op.tipo === 'parte' ? op.parte : op.tipo); return { ok: true }; },
    });
    expect(ordem).toEqual(['equipes', 'ativos']);
    expect(r.enviadas).toHaveLength(2);
    expect(lerOutbox(ESCOPO, s)).toHaveLength(0);
  });

  it('falha transitória para a fila (ordem causal) e reagenda com backoff', async () => {
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'equipes' }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'apagar', tabela: 'equipes', ids: ['eq-1'], rotulo: 'equipes' }, s);
    let agora = 1_000_000;
    const executadas: string[] = [];
    const r = await flushOutbox({
      escopo: ESCOPO, storage: s, agora: () => agora,
      executar: async (op) => { executadas.push(op.tipo); return { ok: false }; },
    });
    // O apagar NÃO passou na frente do envio que falhou.
    expect(executadas).toEqual(['parte']);
    expect(r.falhas).toHaveLength(1);
    expect(r.falhas[0].desistiu).toBe(false);
    const fila = lerOutbox(ESCOPO, s);
    expect(fila).toHaveLength(2);
    expect(fila[0].tentativas).toBe(1);
    expect(fila[0].proximaEm).toBe(agora + atrasoRetryMs(1));
    // Antes da hora, nada executa; depois do backoff, retoma.
    const r2 = await flushOutbox({ escopo: ESCOPO, storage: s, agora: () => agora, executar: async () => ({ ok: true }) });
    expect(r2.enviadas).toHaveLength(0);
    agora += atrasoRetryMs(1) + 1;
    const r3 = await flushOutbox({ escopo: ESCOPO, storage: s, agora: () => agora, executar: async () => ({ ok: true }) });
    expect(r3.enviadas).toHaveLength(2);
  });

  it('adiar (tabela ainda não existe) não conta falha nem trava o resto', async () => {
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'ativos' }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'onda3' }, s);
    const r = await flushOutbox({
      escopo: ESCOPO, storage: s,
      executar: async (op) =>
        op.tipo === 'parte' && op.parte === 'ativos' ? { ok: false, adiar: true } : { ok: true },
    });
    expect(r.enviadas).toHaveLength(1);
    expect(r.falhas).toHaveLength(0);
    const fila = lerOutbox(ESCOPO, s);
    expect(fila).toHaveLength(1);
    expect(fila[0].tentativas).toBe(0);
  });

  it('falha permanente desiste na hora, avisa e segue para as próximas', async () => {
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'cargos' }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'macros' }, s);
    const r = await flushOutbox({
      escopo: ESCOPO, storage: s,
      executar: async (op) =>
        op.tipo === 'parte' && op.parte === 'cargos' ? { ok: false, permanente: true } : { ok: true },
    });
    expect(r.falhas[0].desistiu).toBe(true);
    expect(r.enviadas).toHaveLength(1);
    expect(lerOutbox(ESCOPO, s)).toHaveLength(0);
  });

  it('desiste após o teto de tentativas', async () => {
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'ativos' }, s);
    let agora = 0;
    let desistiu = false;
    for (let i = 0; i < MAX_TENTATIVAS_OUTBOX + 2 && !desistiu; i++) {
      const r = await flushOutbox({
        escopo: ESCOPO, storage: s, agora: () => agora,
        executar: async () => ({ ok: false }),
      });
      desistiu = r.falhas.some((f) => f.desistiu);
      agora += 10 * 60_000;
    }
    expect(desistiu).toBe(true);
    expect(lerOutbox(ESCOPO, s)).toHaveLength(0);
  });

  it('edição nova durante o envio não é apagada pelo flush', async () => {
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'ativos' }, s);
    let editou = false;
    const r = await flushOutbox({
      escopo: ESCOPO, storage: s,
      executar: async () => {
        // Enquanto enviava, a pessoa editou de novo (coalesce, id novo).
        if (!editou) {
          editou = true;
          enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'ativos' }, s);
          return { ok: true };
        }
        return { ok: false, adiar: true };
      },
    });
    expect(r.enviadas).toHaveLength(1);
    const fila: OperacaoOutbox[] = lerOutbox(ESCOPO, s);
    expect(fila).toHaveLength(1); // a edição nova continua pendente
  });
});
