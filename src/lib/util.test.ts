// util.ts (v8.29, Onda 6): era 0% na cobertura unitária — as telas usam
// via E2E, mas as regras puras (tempo relativo, foco preso, foco no
// título) não tinham prova direta. DOM aqui é dublê mínimo, sem jsdom.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  baixarArquivo,
  baixarCsv,
  dataParaNomeArquivo,
  focarQuandoExistir,
  focarTituloDaTela,
  formatarData,
  prefereMenosMovimento,
  prenderFocoTab,
  tempoRelativo,
} from './util';

const AGORA = new Date('2026-12-29T12:00:00.000Z');
const em = (minutos: number) => new Date(AGORA.getTime() + minutos * 60_000).toISOString();

describe('tempoRelativo', () => {
  it('limites: agora, minutos, horas, dias e futuro', () => {
    expect(tempoRelativo(em(0), AGORA)).toBe('agora');
    expect(tempoRelativo(em(-0.4), AGORA)).toBe('agora');
    expect(tempoRelativo(em(-1), AGORA)).toBe('há 1 min');
    expect(tempoRelativo(em(-59), AGORA)).toBe('há 59 min');
    expect(tempoRelativo(em(-60), AGORA)).toBe('há 1 h');
    expect(tempoRelativo(em(-47 * 60), AGORA)).toBe('há 47 h');
    expect(tempoRelativo(em(-48 * 60), AGORA)).toBe('há 2 dias');
    expect(tempoRelativo(em(-24 * 60), AGORA)).toBe('há 24 h');
    expect(tempoRelativo(em(-72 * 60), AGORA)).toBe('há 3 dias');
    expect(tempoRelativo(em(30), AGORA)).toBe('em 30 min');
    expect(tempoRelativo(em(3 * 24 * 60), AGORA)).toBe('em 3 dias');
  });

  it('data inválida não vira "há NaN dias" (defeito achado na Onda 6)', () => {
    expect(tempoRelativo('não é data', AGORA)).toBe('data inválida');
    expect(tempoRelativo('', AGORA)).toBe('data inválida');
  });
});

describe('formatarData e dataParaNomeArquivo', () => {
  it('data inválida é nomeada, não "Invalid Date"', () => {
    expect(formatarData('lixo')).toBe('data inválida');
  });
  it('data válida formata em pt-BR com hora', () => {
    expect(formatarData('2026-12-29T15:04:00.000Z')).toMatch(/29\/12\/2026/);
  });
  it('nome de arquivo é AAAA-MM-DD', () => {
    expect(dataParaNomeArquivo(new Date('2026-12-29T23:59:00.000Z'))).toBe('2026-12-29');
  });
});

describe('prefereMenosMovimento', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('sem matchMedia (Node) é false; com a mídia casando é true', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(prefereMenosMovimento()).toBe(false);
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') }));
    expect(prefereMenosMovimento()).toBe(true);
  });
});

function elementoFalso() {
  return {
    offsetParent: {} as unknown,
    focus: vi.fn(),
    hasAttribute: vi.fn(() => false),
    setAttribute: vi.fn(),
    querySelector: vi.fn((): unknown => null),
  };
}

describe('prenderFocoTab', () => {
  afterEach(() => vi.unstubAllGlobals());
  function cenario(ativo: unknown, itens: unknown[]) {
    vi.stubGlobal('document', { activeElement: ativo });
    return { querySelectorAll: () => itens } as unknown as HTMLElement;
  }
  it('Tab no último volta ao primeiro; Shift+Tab no primeiro vai ao último', () => {
    const a = elementoFalso();
    const b = elementoFalso();
    const ev = (shiftKey: boolean) => ({ key: 'Tab', shiftKey, preventDefault: vi.fn(), currentTarget: cenario(shiftKey ? a : b, [a, b]) });
    const e1 = ev(false);
    prenderFocoTab(e1);
    expect(e1.preventDefault).toHaveBeenCalled();
    expect(a.focus).toHaveBeenCalled();
    const e2 = ev(true);
    prenderFocoTab(e2);
    expect(b.focus).toHaveBeenCalled();
  });
  it('no meio, Tab segue o caminho normal; outra tecla não mexe', () => {
    const a = elementoFalso();
    const b = elementoFalso();
    const c = elementoFalso();
    const e = { key: 'Tab', shiftKey: false, preventDefault: vi.fn(), currentTarget: cenario(b, [a, b, c]) };
    prenderFocoTab(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    const e2 = { key: 'Enter', shiftKey: false, preventDefault: vi.fn(), currentTarget: cenario(b, [a, b, c]) };
    prenderFocoTab(e2);
    expect(e2.preventDefault).not.toHaveBeenCalled();
  });
  it('sem focáveis, Tab é contido (foco não escapa do diálogo)', () => {
    const e = { key: 'Tab', shiftKey: false, preventDefault: vi.fn(), currentTarget: cenario(null, []) };
    prenderFocoTab(e);
    expect(e.preventDefault).toHaveBeenCalled();
  });
});

describe('focarTituloDaTela e focarQuandoExistir', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it('foca o h1 da tela nova e dá tabindex -1', () => {
    const h1 = elementoFalso();
    const conteudo = { ...elementoFalso(), querySelector: vi.fn(() => h1) };
    const body = {};
    vi.stubGlobal('document', {
      activeElement: body,
      body,
      querySelector: () => null,
      getElementById: () => conteudo,
    });
    focarTituloDaTela();
    expect(h1.setAttribute).toHaveBeenCalledWith('tabindex', '-1');
    expect(h1.focus).toHaveBeenCalled();
  });
  it('não rouba foco com modal aberto nem quando a pessoa já focou outra coisa', () => {
    const h1 = elementoFalso();
    const conteudo = { ...elementoFalso(), querySelector: vi.fn(() => h1) };
    vi.stubGlobal('document', {
      activeElement: {},
      body: {},
      querySelector: () => ({}), // modal aberto
      getElementById: () => conteudo,
    });
    focarTituloDaTela();
    expect(h1.focus).not.toHaveBeenCalled();
  });
  it('cancelamento impede o foco tardio da tela lazy', () => {
    vi.useFakeTimers();
    const h1 = elementoFalso();
    let existe = false;
    const conteudo = { ...elementoFalso(), querySelector: vi.fn(() => (existe ? h1 : null)) };
    const body = {};
    vi.stubGlobal('document', {
      activeElement: body,
      body,
      querySelector: () => null,
      getElementById: () => conteudo,
    });
    const cancelar = focarTituloDaTela();
    cancelar();
    existe = true;
    vi.advanceTimersByTime(500);
    expect(h1.focus).not.toHaveBeenCalled();
  });
  it('focarQuandoExistir espera o elemento nascer', () => {
    vi.useFakeTimers();
    const el = elementoFalso();
    let existe = false;
    vi.stubGlobal('document', { getElementById: () => (existe ? el : null) });
    focarQuandoExistir('campo');
    vi.advanceTimersByTime(120);
    expect(el.focus).not.toHaveBeenCalled();
    existe = true;
    vi.advanceTimersByTime(120);
    expect(el.focus).toHaveBeenCalled();
  });
});

describe('baixarArquivo / baixarCsv', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('com folha de compartilhamento de arquivo (iPhone), usa share', async () => {
    const share = vi.fn(async (_d: { files: File[]; title: string }) => undefined);
    vi.stubGlobal('navigator', { canShare: () => true, share });
    baixarArquivo('relatorio.csv', 'a;b', 'text/csv');
    expect(share).toHaveBeenCalledTimes(1);
    const arg = share.mock.calls[0][0];
    expect(arg.title).toBe('relatorio.csv');
    expect(await arg.files[0].text()).toBe('a;b');
  });
  it('CSV leva BOM para o Excel reconhecer UTF-8', async () => {
    const share = vi.fn(async (_d: { files: File[]; title: string }) => undefined);
    vi.stubGlobal('navigator', { canShare: () => true, share });
    baixarCsv('x.csv', 'çã');
    const arg = share.mock.calls[0][0];
    // File.text() consome o BOM ao decodificar; os bytes provam o BOM.
    const bytes = new Uint8Array(await arg.files[0].arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });
  it('sem share, cai no download clássico com revoke tardio', () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', {});
    const a = { href: '', download: '', click: vi.fn(), remove: vi.fn() };
    vi.stubGlobal('document', {
      createElement: () => a,
      body: { appendChild: vi.fn() },
    });
    const createObjectURL = vi.fn(() => 'blob:fake');
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    baixarArquivo('x.txt', 'oi', 'text/plain');
    expect(a.download).toBe('x.txt');
    expect(a.click).toHaveBeenCalled();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake');
    vi.useRealTimers();
  });
});
