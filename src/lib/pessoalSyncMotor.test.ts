// pessoalSyncMotor (v8.29, Onda 6): era 0% unitário. Fronteiras de
// rede são dublês (sonda + envios + sessão); outbox é o real, com
// storage falso — prova o roteamento pessoal/voto, o "adiar" sem v16 e
// que operação de chamado na mesma fila não é tocada pelo flush pessoal.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({
  v16: true,
  falhas: 0,
  permanente: false,
  envios: [] as string[],
  idSessao: null as string | null,
}));

vi.mock('./sincronizacao', () => ({
  sondarBackend: async () => ({ v16: estado.v16 }),
}));
vi.mock('./sincronizacaoV16', () => ({
  enviarFiltrosBanco: async () => {
    estado.envios.push('filtros');
    return { falhas: estado.falhas, permanente: estado.permanente };
  },
  enviarLidasBanco: async () => {
    estado.envios.push('lidas');
    return { falhas: estado.falhas, permanente: estado.permanente };
  },
  enviarVotoBanco: async () => {
    estado.envios.push('voto');
    return { falhas: estado.falhas, permanente: estado.permanente };
  },
}));
vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: estado.idSessao ? { user: { id: estado.idSessao } } : null },
      }),
    },
  },
}));

import { escopoPessoal, idDaSessao, registrarVotoArtigoBanco, tentarFlushPessoal } from './pessoalSyncMotor';
import { enfileirarOutbox, lerOutbox } from './outbox';

const UUID = '11111111-2222-3333-4444-555555555555';
const ARTIGO = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const USUARIO = { id: UUID, nome: 'Ana', papel: 'tecnico' as const };

beforeEach(() => {
  estado.v16 = true;
  estado.falhas = 0;
  estado.permanente = false;
  estado.envios.length = 0;
  estado.idSessao = null;
  const mapa = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mapa.get(k) ?? null,
    setItem: (k: string, v: string) => void mapa.set(k, v),
    removeItem: (k: string) => void mapa.delete(k),
  });
});

describe('tentarFlushPessoal', () => {
  it('envia filtros, lidas e voto; operação de chamado fica intacta', async () => {
    enfileirarOutbox(escopoPessoal(UUID), { tipo: 'parte', parte: 'chamados' });
    enfileirarOutbox(escopoPessoal(UUID), { tipo: 'pessoal', chave: 'filtros', valor: [] });
    enfileirarOutbox(escopoPessoal(UUID), { tipo: 'pessoal', chave: 'lidas', valor: ['n1'] });
    enfileirarOutbox(escopoPessoal(UUID), { tipo: 'voto', artigoId: ARTIGO, util: true });
    await tentarFlushPessoal(USUARIO);
    expect(estado.envios).toEqual(['filtros', 'lidas', 'voto']);
    const fila = lerOutbox(escopoPessoal(UUID));
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({ tipo: 'parte', parte: 'chamados', proximaEm: 0 });
  });

  it('sem v16 no backend, adia sem enviar e sem perder a operação', async () => {
    estado.v16 = false;
    enfileirarOutbox(escopoPessoal(UUID), { tipo: 'pessoal', chave: 'lidas', valor: ['n1'] });
    await tentarFlushPessoal(USUARIO);
    expect(estado.envios).toEqual([]);
    const fila = lerOutbox(escopoPessoal(UUID));
    expect(fila).toHaveLength(1);
    expect(fila[0].proximaEm).toBeGreaterThan(Date.now());
  });

  it('falha permanente do envio sai da fila como recusada (não repete igual)', async () => {
    estado.falhas = 1;
    estado.permanente = true;
    enfileirarOutbox(escopoPessoal(UUID), { tipo: 'voto', artigoId: ARTIGO, util: false });
    await tentarFlushPessoal(USUARIO);
    expect(lerOutbox(escopoPessoal(UUID))).toHaveLength(0);
  });
});

describe('sessão e voto', () => {
  it('idDaSessao devolve o id ou null', async () => {
    await expect(idDaSessao()).resolves.toBeNull();
    estado.idSessao = UUID;
    await expect(idDaSessao()).resolves.toBe(UUID);
  });
  it('voto de artigo sem uuid nem enfileira; com sessão, enfileira e envia', async () => {
    estado.idSessao = UUID;
    await registrarVotoArtigoBanco('artigo-de-fabrica', true);
    expect(lerOutbox(escopoPessoal(UUID))).toHaveLength(0);
    await registrarVotoArtigoBanco(ARTIGO, true);
    expect(estado.envios).toEqual(['voto']);
    expect(lerOutbox(escopoPessoal(UUID))).toHaveLength(0);
  });
  it('sem sessão, voto não enfileira', async () => {
    await registrarVotoArtigoBanco(ARTIGO, true);
    expect(estado.envios).toEqual([]);
  });
});
