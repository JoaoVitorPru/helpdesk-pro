import { describe, expect, it } from 'vitest';
import { anexarArquivos, imagensDoColar } from './anexos';
import { limparChamados } from './validacao';
import type { Anexo } from './domain';

const enviarFake = async (arquivo: File): Promise<Anexo> => ({
  id: `an-${arquivo.name}`,
  nome: arquivo.name,
  url: 'data:text/plain;base64,bG9n',
  tipo: 'texto',
  tamanho: arquivo.size,
});

describe('anexarArquivos (8.23)', () => {
  it('aceita PDF e log junto com imagem, até o máximo', async () => {
    const lista = await anexarArquivos(
      [
        new File(['%PDF-1.4'], 'a.pdf', { type: 'application/pdf' }),
        new File(['log'], 'b.log', { type: 'text/plain' }),
      ],
      [],
      enviarFake,
    );
    expect(lista.map((a) => a.nome)).toEqual(['a.pdf', 'b.log']);
  });

  it('recusa acima do máximo e tipo fora da lista, sem enviar nada', async () => {
    let chamou = false;
    const enviar = async (f: File) => {
      chamou = true;
      return enviarFake(f);
    };
    const quatro = Array.from({ length: 4 }, (_, i) => new File(['x'], `${i}.log`, { type: 'text/plain' }));
    await expect(anexarArquivos(quatro, [], enviar)).rejects.toThrow(/até 3 arquivos/);
    await expect(
      anexarArquivos([new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' })], [], enviar),
    ).rejects.toThrow(/não é aceito/);
    expect(chamou).toBe(false);
  });

  it('print colado sem nome ganha nome pelo horário', async () => {
    const lista = await anexarArquivos([new File(['x'], 'image.png', { type: 'image/png' })], [], enviarFake);
    expect(lista[0].nome).toMatch(/^print-\d{6}\.png$/);
  });

  it('colar só traz imagem (print); texto colado continua texto', () => {
    const evento = {
      clipboardData: {
        files: [
          new File(['x'], 'print.png', { type: 'image/png' }),
          new File(['x'], 'a.pdf', { type: 'application/pdf' }),
        ],
      } as unknown as DataTransfer,
    };
    expect(imagensDoColar(evento).map((f) => f.name)).toEqual(['print.png']);
    expect(imagensDoColar({ clipboardData: null })).toEqual([]);
  });
});

describe('anexo PDF/log guardado na demo (8.23)', () => {
  const chamadoCom = (anexo: unknown) => [
    {
      id: '1', codigo: 'CH-1001', titulo: 'Teste de anexo', descricao: 'descricao longa o bastante',
      categoria: 'Outro', prioridade: 'media', status: 'aberto', solicitante: 'Ana',
      departamento: 'TI', tecnico: null, criadoEm: '2026-12-27T10:00:00.000Z',
      atualizadoEm: '2026-12-27T10:00:00.000Z', resolvidoEm: null, reaberturas: 0, resolucoes: 0,
      comentarios: [], historico: [], anexos: [anexo],
    },
  ];

  it('tipo e tamanho sobrevivem à validação do storage/backup', () => {
    const r = limparChamados(
      chamadoCom({ id: 'a1', nome: 'erro.log', url: 'data:text/plain;base64,bG9n', tipo: 'texto', tamanho: 3 }),
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      const anexos = r.valor[0].anexos as Record<string, unknown>[];
      expect(anexos[0]).toMatchObject({ nome: 'erro.log', tipo: 'texto', tamanho: 3 });
    }
  });

  it('anexo antigo sem tipo/tamanho continua válido (imagem)', () => {
    const r = limparChamados(chamadoCom({ id: 'a1', nome: 'print.jpg', url: 'data:image/jpeg;base64,AAA' }));
    expect(r.ok).toBe(true);
  });

  it('tipo fora da lista recusa o dado', () => {
    const r = limparChamados(chamadoCom({ id: 'a1', nome: 'x.exe', url: 'data:x', tipo: 'executavel' }));
    expect(r.ok).toBe(false);
  });
});
