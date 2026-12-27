import { describe, expect, it } from 'vitest';
import {
  alvoDoArrasto,
  limitar,
  passoMola,
  LIMITE_GIRO_X,
  LIMITE_GIRO_Y,
  type EixoMola,
} from './cena3d';

describe('cena3d — arrasto do celular dos slides', () => {
  it('limitar prende o giro nos dois sentidos', () => {
    expect(limitar(10, LIMITE_GIRO_Y)).toBe(10);
    expect(limitar(999, LIMITE_GIRO_Y)).toBe(LIMITE_GIRO_Y);
    expect(limitar(-999, LIMITE_GIRO_X)).toBe(-LIMITE_GIRO_X);
  });

  it('arrastar para a direita gira para a direita; para cima inclina para trás', () => {
    const alvo = alvoDoArrasto(0, 0, 100, -50);
    expect(alvo.ry).toBeCloseTo(35);
    expect(alvo.rx).toBeCloseTo(11);
  });

  it('arrasto enorme não passa do limite (não vira as costas)', () => {
    const alvo = alvoDoArrasto(30, 15, 1000, -1000);
    expect(alvo.ry).toBe(LIMITE_GIRO_Y);
    expect(alvo.rx).toBe(LIMITE_GIRO_X);
  });

  it('a mola traz de volta ao descanso e assenta', () => {
    const eixo: EixoMola = { atual: 30, velocidade: 0 };
    let assentou = false;
    for (let i = 0; i < 600 && !assentou; i++) assentou = passoMola(eixo);
    expect(assentou).toBe(true);
    expect(eixo.atual).toBe(0);
    expect(eixo.velocidade).toBe(0);
  });

  it('arremesso carrega inércia: passa do ponto antes de assentar', () => {
    const eixo: EixoMola = { atual: 10, velocidade: -4 };
    let passouDoPonto = false;
    for (let i = 0; i < 600; i++) {
      if (passoMola(eixo)) break;
      if (eixo.atual < 0) passouDoPonto = true;
    }
    expect(passouDoPonto).toBe(true);
    expect(eixo.atual).toBe(0);
  });
});
