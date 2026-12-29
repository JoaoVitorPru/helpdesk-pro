// Service worker com versão por build (v8.16, bloco C nº 14).
import { describe, expect, it } from 'vitest';
import fonte from '../../public/sw.js?raw';
import pacoteBruto from '../../package.json?raw';
import { VERSAO_APP } from './constantes';
import { MARCADOR_VERSAO_SW, calcularVersaoSw, injetarVersaoSw, lerVersaoSw } from './versaoSw';

const pacote = JSON.parse(pacoteBruto) as { version: string };
// Build de verdade, quando existe (npm run build / E2E geram dist/). Sem dist, o glob vem vazio.
const build = import.meta.glob<string>('../../dist/{sw.js,precache.json}', { query: '?raw', import: 'default', eager: true });
const swDoBuild = build['../../dist/sw.js'];
const precacheDoBuild = build['../../dist/precache.json'];

describe('versão do SW', () => {
  it('VERSAO_APP acompanha o package.json (não fica velha no backup, Onda 5)', () => {
    expect(VERSAO_APP).toBe(pacote.version);
  });

  it('public/sw.js é fonte: tem o marcador, não uma versão fixa', () => {
    expect(lerVersaoSw(fonte)).toBe(MARCADOR_VERSAO_SW);
    expect(fonte).not.toContain('helpdesk-pro-v7.3.0');
  });

  it('versão muda quando muda qualquer arquivo do build, o SW ou o package.json', () => {
    const base = calcularVersaoSw('8.15.1', ['./assets/index-aaa.js', './assets/index-bbb.css'], fonte);
    expect(base).toMatch(/^helpdesk-pro-v8\.15\.1-[0-9a-f]{16}$/);
    expect(calcularVersaoSw('8.15.1', ['./assets/index-bbb.css', './assets/index-aaa.js'], fonte)).toBe(base); // ordem não importa
    expect(calcularVersaoSw('8.15.1', ['./assets/index-aaZ.js', './assets/index-bbb.css'], fonte)).not.toBe(base);
    expect(calcularVersaoSw('8.15.1', ['./assets/index-aaa.js', './assets/index-bbb.css'], `${fonte}\n//`)).not.toBe(base);
    expect(calcularVersaoSw('8.16.0', ['./assets/index-aaa.js', './assets/index-bbb.css'], fonte)).not.toBe(base);
  });

  it('injeção troca só a linha da versão e falha alto sem o marcador', () => {
    const v = calcularVersaoSw('1.0.0', ['./a.js'], fonte);
    const gerado = injetarVersaoSw(fonte, v);
    expect(lerVersaoSw(gerado)).toBe(v);
    expect(gerado.replace(v, MARCADOR_VERSAO_SW)).toBe(fonte);
    expect(() => injetarVersaoSw(fonte.replace(MARCADOR_VERSAO_SW, 'helpdesk-pro-v7.3.0'), v)).toThrow(/marcador|exatamente/);
    expect(() => injetarVersaoSw(fonte, "x'; alert(1); '")).toThrow(/inválida/);
  });

  it.runIf(Boolean(swDoBuild && precacheDoBuild))(
    'dist/sw.js do build: versão ≠ literal fixo e coerente com package.json + precache.json',
    () => {
      const gerado = swDoBuild!;
      const { arquivos } = JSON.parse(precacheDoBuild!) as { arquivos: string[] };
      const versao = lerVersaoSw(gerado);
      expect(versao).not.toBe(MARCADOR_VERSAO_SW);
      expect(versao).not.toBe('helpdesk-pro-v7.3.0');
      expect(versao).toBe(calcularVersaoSw(pacote.version, arquivos, fonte));
    },
  );
});
