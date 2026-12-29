// Contraste medido (S9.1/S9.2 da lente do solicitante): calcula a razão
// WCAG das cores REAIS dos tokens (index.css) nos dois temas, sobre os
// fundos em que aparecem (painel, fundo da página e hover bege).
/// <reference types="node" />
// (CSS com ?raw chega vazio no Vitest — ele não processa CSS —, então lê do disco.)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { razaoContraste, tokensDoBloco } from './contraste';

const ler = (arquivo: string) => readFileSync(new URL(`../${arquivo}`, import.meta.url), 'utf8');
const css = ler('index.css');
const design = ler('design.css');

const claro = tokensDoBloco(css, ':root');
const escuro = { ...claro, ...tokensDoBloco(css, ":root[data-tema='escuro']") };

describe('contraste dos tokens (WCAG)', () => {
  it('calcula a razão conhecida (preto × branco = 21:1)', () => {
    expect(razaoContraste('#000', '#fff')).toBeCloseTo(21, 5);
    expect(razaoContraste('#e2ddd0', '#fffdf8')).toBeCloseTo(1.33, 2); // valor antigo da lente
  });

  for (const [nome, t] of [['claro', claro], ['escuro', escuro]] as const) {
    it(`estrela vazia ≥ 3:1 (componente de interface) — tema ${nome}`, () => {
      for (const fundo of ['--painel', '--fundo', '--hover'])
        expect(razaoContraste(t['--borda-campo'], t[fundo]), `${fundo}`).toBeGreaterThanOrEqual(3);
    });
    it(`"Avalie o atendimento" ≥ 4,5:1 (texto pequeno) — tema ${nome}`, () => {
      for (const fundo of ['--painel', '--fundo', '--hover'])
        expect(razaoContraste(t['--primaria-escura'], t[fundo]), `${fundo}`).toBeGreaterThanOrEqual(4.5);
    });
    it(`texto azul pequeno ≥ 4,5:1 em todo fundo onde aparece — tema ${nome}`, () => {
      // Onda 6: o axe achou --primaria-texto a 4,46:1 sobre
      // --superficie-2 (coluna do quadro, cartões) — fundo que este
      // teste não conferia. Seleção entra pelo mesmo motivo.
      for (const fundo of ['--painel', '--fundo', '--hover', '--superficie-2', '--selecao-bg'])
        expect(razaoContraste(t['--primaria-texto'], t[fundo]), `${fundo}`).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('as regras usam esses tokens (não voltou para --borda / --primaria-texto)', () => {
    expect(css).toMatch(/\.estrela \{[^}]*color: var\(--borda-campo\)/);
    expect(design).toMatch(/\.sol-linha-avaliar \{[^}]*color: var\(--primaria-escura\)/);
  });
});
