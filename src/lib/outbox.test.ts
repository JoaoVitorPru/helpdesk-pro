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
  MAX_OPERACOES_OUTBOX,
  MAX_TENTATIVAS_OUTBOX,
  RETRY_ESPACADO_MS,
  assinarOutbox,
  definirAvisoCorteOutbox,
  emRetryEspacado,
  lerRecusadas,
  limparRecusadas,
  reagendarAgora,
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
    // v8.17: a recusa não some calada — fica registrada para o selo até a pessoa ver.
    expect(lerRecusadas(ESCOPO, s)).toEqual([expect.objectContaining({ alvo: 'cargos', motivo: 'recusada' })]);
    limparRecusadas(ESCOPO, s);
    expect(lerRecusadas(ESCOPO, s)).toEqual([]);
  });

  // v8.17 (antes: "desiste após o teto de tentativas"). Desistir em silêncio
  // depois de ~20 min de rede ruim perdia o envio de vez; agora, esgotadas as
  // tentativas rápidas, a operação continua na fila de hora em hora.
  it('passa das tentativas rápidas para retry espaçado de 1 h, sem desistir', async () => {
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'ativos' }, s);
    let agora = 0;
    let espacou = 0;
    let desistiu = false;
    for (let i = 0; i < MAX_TENTATIVAS_OUTBOX + 3; i++) {
      const r = await flushOutbox({
        escopo: ESCOPO, storage: s, agora: () => agora,
        executar: async () => ({ ok: false }),
      });
      desistiu ||= r.falhas.some((f) => f.desistiu);
      espacou += r.falhas.filter((f) => f.espacada).length;
      agora += 2 * RETRY_ESPACADO_MS;
    }
    expect(desistiu).toBe(false);
    expect(espacou).toBe(1); // avisa uma vez, na passagem para o modo espaçado
    const fila = lerOutbox(ESCOPO, s);
    expect(fila).toHaveLength(1);
    expect(fila[0].tentativas).toBe(MAX_TENTATIVAS_OUTBOX + 3);
    expect(fila[0].proximaEm).toBe(agora - 2 * RETRY_ESPACADO_MS + RETRY_ESPACADO_MS);
    expect(emRetryEspacado(fila)).toBe(1);
  });

  it('operação em retry espaçado vai para o fim e não trava as outras', async () => {
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'ativos' }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'macros' }, s);
    // ativos já gastou as tentativas rápidas menos uma.
    const bruto = JSON.parse(s.mapa.get(`helpdesk-pro-outbox:${ESCOPO}`)!) as OperacaoOutbox[];
    bruto[0].tentativas = MAX_TENTATIVAS_OUTBOX - 1;
    s.setItem(`helpdesk-pro-outbox:${ESCOPO}`, JSON.stringify(bruto));
    const r = await flushOutbox({
      escopo: ESCOPO, storage: s, agora: () => 1_000,
      executar: async (op) => (op.tipo === 'parte' && op.parte === 'ativos' ? { ok: false } : { ok: true }),
    });
    expect(r.enviadas.map((o) => (o.tipo === 'parte' ? o.parte : ''))).toEqual(['macros']);
    const fila = lerOutbox(ESCOPO, s);
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({ parte: 'ativos', proximaEm: 1_000 + RETRY_ESPACADO_MS });
  });

  it('"tentar agora" tira a espera e o flush seguinte envia', async () => {
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'ativos' }, s);
    await flushOutbox({ escopo: ESCOPO, storage: s, agora: () => 0, executar: async () => ({ ok: false }) });
    expect(lerOutbox(ESCOPO, s)[0].proximaEm).toBeGreaterThan(0);
    reagendarAgora(ESCOPO, s);
    expect(lerOutbox(ESCOPO, s)[0].proximaEm).toBe(0);
    const r = await flushOutbox({ escopo: ESCOPO, storage: s, agora: () => 0, executar: async () => ({ ok: true }) });
    expect(r.enviadas).toHaveLength(1);
    expect(lerOutbox(ESCOPO, s)).toHaveLength(0);
  });

  it('cortar no teto avisa e registra (nunca descarta em silêncio)', () => {
    const s = storageFalso();
    const avisos: number[] = [];
    definirAvisoCorteOutbox((a) => avisos.push(a.descartadas.length));
    try {
      for (let i = 0; i < MAX_OPERACOES_OUTBOX + 2; i++)
        enfileirarOutbox(ESCOPO, { tipo: 'voto', artigoId: `art-${i}`, util: true }, s);
    } finally {
      definirAvisoCorteOutbox(null);
    }
    expect(lerOutbox(ESCOPO, s)).toHaveLength(MAX_OPERACOES_OUTBOX);
    expect(avisos).toEqual([1, 1]);
    expect(lerRecusadas(ESCOPO, s).filter((r) => r.motivo === 'teto')).toHaveLength(2);
  });

  it('avisa os assinantes quando a fila muda (selo de sincronização)', () => {
    const s = storageFalso();
    const vistos: string[] = [];
    const parar = assinarOutbox((e) => vistos.push(e));
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'ativos' }, s);
    parar();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'macros' }, s);
    expect(vistos).toEqual([ESCOPO]);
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

describe('executor ponta a ponta (offline → online)', () => {
  it('edição offline fica na fila, sobe uma vez só quando volta, e reabrir a aba não reenvia', async () => {
    const s = storageFalso();
    let agoraMs = 1_000_000;
    const enviados: string[] = [];
    let online = false;
    const executar = async (op: OperacaoOutbox) => {
      if (!online) return { ok: false as const }; // transitória: sem rede
      enviados.push(op.tipo === 'parte' ? op.parte : op.tipo);
      return { ok: true as const };
    };
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'macros' }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'equipes' }, s);

    // Offline: para na cabeça, nada enviado, nada perdido.
    const r1 = await flushOutbox({ escopo: ESCOPO, executar, storage: s, agora: () => agoraMs });
    expect(enviados).toEqual([]);
    expect(r1.restantes).toBe(2);

    // "Reabrir a aba": fila relida do storage continua lá.
    expect(lerOutbox(ESCOPO, s)).toHaveLength(2);

    // Voltou a rede depois do backoff: envia em ordem, uma vez cada.
    online = true;
    agoraMs += 10 * 60_000;
    const r2 = await flushOutbox({ escopo: ESCOPO, executar, storage: s, agora: () => agoraMs });
    expect(enviados).toEqual(['macros', 'equipes']);
    expect(r2.restantes).toBe(0);

    // Flush de novo (timer/online duplicado) não reenvia nada.
    await flushOutbox({ escopo: ESCOPO, executar, storage: s, agora: () => agoraMs });
    expect(enviados).toEqual(['macros', 'equipes']);
  });

  it('dois flushes ao mesmo tempo executam cada operação uma vez só', async () => {
    const s = storageFalso();
    let execucoes = 0;
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'ativos' }, s);
    const executar = async () => {
      execucoes++;
      await new Promise((r) => setTimeout(r, 10));
      return { ok: true as const };
    };
    await Promise.all([
      flushOutbox({ escopo: ESCOPO, executar, storage: s }),
      flushOutbox({ escopo: ESCOPO, executar, storage: s }),
    ]);
    expect(execucoes).toBe(1);
    expect(lerOutbox(ESCOPO, s)).toHaveLength(0);
  });

  it('flush com "apenas" não toca nas outras operações da mesma fila (Onda 6)', async () => {
    // Defeito: o flush pessoal respondia "adiar" para a operação de
    // chamado na cabeça — ela ia para o fim da fila com 60 s de espera.
    // Marcar uma notificação como lida atrasava o envio do chamado.
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'chamados' }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'pessoal', chave: 'lidas', valor: ['n1'] }, s);
    enfileirarOutbox(ESCOPO, { tipo: 'parte', parte: 'equipes' }, s);
    const antes = lerOutbox(ESCOPO, s);
    const executadas: string[] = [];
    const r = await flushOutbox({
      escopo: ESCOPO,
      storage: s,
      agora: () => 1_000_000,
      apenas: (op) => op.tipo === 'pessoal' || op.tipo === 'voto',
      executar: async (op) => {
        executadas.push(op.tipo);
        return { ok: true };
      },
    });
    expect(executadas).toEqual(['pessoal']);
    expect(r.enviadas).toHaveLength(1);
    expect(r.restantes).toBe(2);
    // As outras seguem na mesma ordem e sem espera nova.
    const depois = lerOutbox(ESCOPO, s);
    expect(depois.map((o) => o.id)).toEqual([antes[0].id, antes[2].id]);
    expect(depois.every((o) => o.proximaEm === 0)).toBe(true);
  });

  it('flush com "apenas" respeita a espera da própria operação elegível', async () => {
    const s = storageFalso();
    enfileirarOutbox(ESCOPO, { tipo: 'pessoal', chave: 'lidas', valor: ['n1'] }, s);
    // Primeira passada: pré-condição ausente adia a pessoal em 60 s.
    await flushOutbox({
      escopo: ESCOPO, storage: s, agora: () => 1_000_000,
      apenas: (op) => op.tipo === 'pessoal',
      executar: async () => ({ ok: false, adiar: true }),
    });
    let executou = 0;
    const r = await flushOutbox({
      escopo: ESCOPO, storage: s, agora: () => 1_030_000,
      apenas: (op) => op.tipo === 'pessoal',
      executar: async () => {
        executou++;
        return { ok: true };
      },
    });
    expect(executou).toBe(0);
    expect(r.restantes).toBe(1);
  });
});
