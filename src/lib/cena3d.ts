/**
 * Física pura da cena 3D dos slides de boas-vindas (8.22.0): o
 * celular com layout de iPhone pode ser arrastado com o dedo ou o
 * mouse e volta para a pose diagonal com inércia e mola. Sem DOM:
 * quem aplica os ângulos é apresentacaoArte.tsx, via variáveis CSS.
 */

/** Limites do arrasto, em graus: gira bem sem virar as costas. */
export const LIMITE_GIRO_Y = 38;
export const LIMITE_GIRO_X = 20;

/** Quanto cada pixel arrastado gira a cena, em graus. */
export const GRAUS_POR_PIXEL_X = 0.35;
export const GRAUS_POR_PIXEL_Y = 0.22;

export function limitar(valor: number, limite: number): number {
  return Math.max(-limite, Math.min(limite, valor));
}

/** Alvo do arrasto a partir do deslocamento do dedo/mouse. */
export function alvoDoArrasto(
  baseRy: number,
  baseRx: number,
  dx: number,
  dy: number,
): { ry: number; rx: number } {
  return {
    ry: limitar(baseRy + dx * GRAUS_POR_PIXEL_X, LIMITE_GIRO_Y),
    rx: limitar(baseRx - dy * GRAUS_POR_PIXEL_Y, LIMITE_GIRO_X),
  };
}

export interface EixoMola {
  atual: number;
  velocidade: number;
}

/**
 * Um passo da mola que traz o eixo de volta ao alvo (0 = pose de
 * descanso) carregando a velocidade do arremesso: passa um pouco do
 * ponto e assenta, como um objeto de verdade. Devolve true quando
 * assentou de vez (para o laço de animação poder parar).
 */
export function passoMola(eixo: EixoMola, alvo = 0): boolean {
  eixo.velocidade += (alvo - eixo.atual) * 0.055;
  eixo.velocidade *= 0.84;
  eixo.atual += eixo.velocidade;
  if (Math.abs(alvo - eixo.atual) < 0.02 && Math.abs(eixo.velocidade) < 0.02) {
    eixo.atual = alvo;
    eixo.velocidade = 0;
    return true;
  }
  return false;
}
