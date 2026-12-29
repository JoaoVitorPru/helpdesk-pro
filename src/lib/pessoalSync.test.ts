// pessoalSync (v8.29, Onda 6): a parte leve era 0% unitário. Motor,
// config e conta real são dublês — aqui prova-se quem enfileira (demo
// nunca), o escopo e a queda demo/público do voto. O envio de verdade
// mora no motor lazy + outbox (outbox.test.ts) e na conta real.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({
  idSessao: null as string | null,
  flushes: [] as unknown[],
}));

vi.mock('./pessoalSyncMotor', () => ({
  tentarFlushPessoal: async (u: unknown) => {
    estado.flushes.push(u);
  },
  registrarVotoArtigoBanco: async () => undefined,
  idDaSessao: async () => estado.idSessao,
}));
vi.mock('./supabaseConfig', () => ({
  supabaseConfigurado: true,
  haSessaoRealGuardada: () => true,
}));
vi.mock('./contaReal', () => ({ contaRealCarregada: () => true }));

import { enfileirarPessoal, escopoPessoal, escopoVotosAtual, registrarVotoArtigoBanco } from './pessoalSync';
import { lerOutbox } from './outbox';
import { CHAVE_USUARIO_DEMO } from './armazenamento';

const UUID = '11111111-2222-3333-4444-555555555555';
const ARTIGO_UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

function storageFalso() {
  const mapa = new Map<string, string>();
  return {
    mapa,
    getItem: (k: string) => mapa.get(k) ?? null,
    setItem: (k: string, v: string) => void mapa.set(k, v),
    removeItem: (k: string) => void mapa.delete(k),
    clear: () => mapa.clear(),
  };
}

let storage: ReturnType<typeof storageFalso>;

beforeEach(() => {
  estado.idSessao = null;
  estado.flushes.length = 0;
  storage = storageFalso();
  vi.stubGlobal('localStorage', storage);
});

describe('enfileirarPessoal', () => {
  it('demonstração (sem uuid de conta) nunca enfileira nem baixa o motor', async () => {
    enfileirarPessoal({ id: 'demo-ana', nome: 'Ana', papel: 'solicitante' }, 'lidas', ['n1']);
    enfileirarPessoal({ id: null, nome: 'Ana', papel: 'solicitante' }, 'filtros', {});
    await vi.waitFor(() => expect(estado.flushes).toHaveLength(0));
    expect(storage.mapa.size).toBe(0);
  });
  it('conta real enfileira no escopo da conta e tenta enviar já', async () => {
    enfileirarPessoal({ id: UUID, nome: 'Ana', papel: 'tecnico', cargo: 'admin' }, 'lidas', ['n1', 'n2']);
    const fila = lerOutbox(escopoPessoal(UUID));
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({ tipo: 'pessoal', chave: 'lidas', valor: ['n1', 'n2'] });
    await vi.waitFor(() => expect(estado.flushes).toHaveLength(1));
    expect(estado.flushes[0]).toMatchObject({ id: UUID, papel: 'tecnico', cargo: 'admin' });
  });
  it('escopo pessoal é o mesmo formato do escopo da conta do outbox', () => {
    expect(escopoPessoal(UUID)).toBe(`conta:${UUID}`);
  });
});

describe('escopoVotosAtual', () => {
  it('sessão real logada vota no escopo da conta', async () => {
    estado.idSessao = UUID;
    await expect(escopoVotosAtual()).resolves.toBe(`conta:${UUID}`);
  });
  it('sem sessão, perfil da demonstração salvo vota no escopo demo', async () => {
    storage.setItem(CHAVE_USUARIO_DEMO, JSON.stringify({ nome: 'Fernanda Rocha', papel: 'solicitante' }));
    await expect(escopoVotosAtual()).resolves.toBe('demo:Fernanda Rocha');
  });
  it('sem sessão nem demo, escopo público; demo corrompida também cai no público', async () => {
    await expect(escopoVotosAtual()).resolves.toBe('publico');
    storage.setItem(CHAVE_USUARIO_DEMO, 'não é json');
    await expect(escopoVotosAtual()).resolves.toBe('publico');
  });
});

describe('registrarVotoArtigoBanco', () => {
  it('artigo sem uuid (de fábrica) não tenta o banco', async () => {
    await expect(registrarVotoArtigoBanco('artigo-1', true)).resolves.toBeUndefined();
    await expect(registrarVotoArtigoBanco(ARTIGO_UUID, true)).resolves.toBeUndefined();
  });
});
