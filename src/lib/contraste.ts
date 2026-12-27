// Razão de contraste WCAG 2.x entre duas cores hex (#rgb ou #rrggbb).
// Usado pelo teste que confere tokens críticos nos dois temas (estrela
// vazia ≥ 3:1, texto pequeno ≥ 4,5:1) — medição, não declaração.

function canal(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminancia(hex: string): number {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`Cor inválida: ${hex}`);
  const [r, g, b] = [0, 2, 4].map((i) => canal(parseInt(h.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function razaoContraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Lê `--token: #hex;` de um bloco CSS (primeira ocorrência). */
export function tokensDoBloco(css: string, seletor: string): Record<string, string> {
  const inicio = css.indexOf(`${seletor} {`);
  if (inicio < 0) return {};
  const fim = css.indexOf('\n}', inicio);
  const bloco = css.slice(inicio, fim);
  const saida: Record<string, string> = {};
  for (const m of bloco.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-f]{3,6})\b/gi)) if (!(m[1] in saida)) saida[m[1]] = m[2];
  return saida;
}
