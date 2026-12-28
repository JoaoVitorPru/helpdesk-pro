import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Usuario } from './domain';

// Demo (repositório local): PDF/log guardados neste navegador com teto
// honesto e nome seguro — lente independente da 8.23.
function storageEmMemoria(): Storage {
  const mapa = new Map<string, string>();
  return {
    get length() { return mapa.size; },
    clear: () => mapa.clear(),
    getItem: (k) => mapa.get(k) ?? null,
    key: (i) => [...mapa.keys()][i] ?? null,
    removeItem: (k) => { mapa.delete(k); },
    setItem: (k, v) => { mapa.set(k, String(v)); },
  } as Storage;
}

const usuario: Usuario = { nome: 'Alex Ribeiro', papel: 'tecnico' };
const PDF_MINIMO = '%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n';

async function repoFresco() {
  vi.resetModules();
  return (await import('./repositorio')).repositorioLocal;
}

describe('enviarAnexo na demonstração (8.23)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', storageEmMemoria());
  });

  it('PDF chamado x.html ganha nome seguro .pdf (download não vira HTML)', async () => {
    const repo = await repoFresco();
    const anexo = await repo.enviarAnexo(
      new File([PDF_MINIMO], 'x.html', { type: 'application/pdf' }),
      usuario,
    );
    expect(anexo.nome).toBe('x.pdf');
    expect(anexo.tipo).toBe('pdf');
    expect(anexo.url.startsWith('data:application/pdf;base64,')).toBe(true);
  });

  it('log acima de 1 MB é recusado dizendo o teto da demo e o da conta real', async () => {
    const repo = await repoFresco();
    await expect(
      repo.enviarAnexo(new File(['a'.repeat(1_100_000)], 'grande.log', { type: 'text/plain' }), usuario),
    ).rejects.toThrow(/Na demonstração, PDF e log vão até 1,0 MB/);
  });

  it('espaço do navegador é conferido na hora de anexar, contando os pendentes', async () => {
    const repo = await repoFresco();
    // 4 logs de ~900 KB: cada um cabe no teto por arquivo, mas juntos
    // (em base64, ~1,2 MB cada) estouram o espaço da lista — o último
    // recusa na hora, sem esperar o "Abrir chamado".
    const log = () => new File(['a'.repeat(900_000)], 'app.log', { type: 'text/plain' });
    await repo.enviarAnexo(log(), usuario);
    await repo.enviarAnexo(log(), usuario);
    await repo.enviarAnexo(log(), usuario);
    await expect(repo.enviarAnexo(log(), usuario)).rejects.toThrow(/não cabe nesta demonstração/);
  });
});
