import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  analisarTextoBackup,
  anexarRegistroBackup,
  montarBackup,
  nomeArquivoBackup,
  novoRegistroBackup,
  resumirBackup,
  validarBackup,
} from './backup';
import { carregarOperacao } from './operacao';
import { chamadosSeed } from './seed';

const AGORA = new Date('2026-12-23T12:00:00');

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  });
});

function pacoteValido() {
  return montarBackup(chamadosSeed(), carregarOperacao('demo', AGORA), 'João Prudencio', 'demo', '7.0.0', AGORA);
}

describe('backup e restauração', () => {
  it('monta pacote versionado com resumo do conteúdo', () => {
    const p = pacoteValido();
    expect(p.formato).toBe('helpdesk-pro-backup');
    expect(p.versao).toBe(1);
    const resumo = resumirBackup(p);
    expect(resumo.chamados).toBe(20);
    expect(resumo.geradoPor).toBe('João Prudencio');
    expect(nomeArquivoBackup(AGORA)).toBe('helpdesk-pro-backup-20261223-1200.json');
  });

  it('ida e volta: o que exporta, valida e restaura igual', () => {
    const p = pacoteValido();
    const r = analisarTextoBackup(JSON.stringify(p));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.pacote.chamados).toHaveLength(20);
      expect(r.pacote.chamados[0].codigo).toBe(p.chamados[0].codigo);
    }
  });

  it('recusa arquivo errado sem tocar nos dados', () => {
    expect(validarBackup(null).ok).toBe(false);
    expect(validarBackup({ formato: 'outro' }).ok).toBe(false);
    expect(analisarTextoBackup('não é json').ok).toBe(false);
    const futuro = { ...pacoteValido(), versao: 99 };
    const r = validarBackup(futuro);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(/versão 99/);
    const quebrado = { ...pacoteValido(), chamados: [{ titulo: 'sem código' }] };
    expect(validarBackup(quebrado).ok).toBe(false);
  });

  it('histórico de backups guarda os 30 mais recentes', () => {
    let lista = [] as ReturnType<typeof novoRegistroBackup>[];
    for (let i = 0; i < 35; i++) {
      lista = anexarRegistroBackup(lista, novoRegistroBackup('exportado', 'João', `b${i}.json`, 20, 50_000, AGORA));
    }
    expect(lista).toHaveLength(30);
    expect(lista[0].arquivo).toBe('b34.json');
    expect(lista[0].tamanhoKb).toBe(49);
  });
});

describe('tetos de restauração (auditoria 23/12/2026)', () => {
  it('recusa texto de backup acima de 10 MB sem tentar ler', () => {
    const gigante = 'x'.repeat(10 * 1024 * 1024 + 1);
    const r = analisarTextoBackup(gigante);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(/10 MB/);
  });
});
