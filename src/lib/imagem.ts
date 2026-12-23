// Utilitários de imagem no navegador.

export type TipoImagemReal = 'png' | 'jpeg' | 'gif' | 'webp';

/** Teto de pixels antes de decodificar (bomba de descompressão). */
export const MAX_PIXELS_IMAGEM = 40_000_000;
export const MAX_LADO_IMAGEM = 12_000;

/** Tipo real pelos magic bytes — o MIME declarado pelo arquivo não basta. */
export function tipoRealImagem(bytes: Uint8Array): TipoImagemReal | null {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a)
    return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'gif';
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  )
    return 'webp';
  return null;
}

const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const u24le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);

/** Dimensões lidas do cabeçalho, sem decodificar a imagem inteira. */
export function dimensoesImagem(bytes: Uint8Array, tipo: TipoImagemReal): { largura: number; altura: number } | null {
  const b = bytes;
  if (tipo === 'png') {
    if (b.length < 24) return null;
    return { largura: u32be(b, 16), altura: u32be(b, 20) };
  }
  if (tipo === 'gif') {
    if (b.length < 10) return null;
    return { largura: u16le(b, 6), altura: u16le(b, 8) };
  }
  if (tipo === 'webp') {
    if (b.length < 16) return null;
    const formato = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (formato === 'VP8X' && b.length >= 30)
      return { largura: u24le(b, 24) + 1, altura: u24le(b, 27) + 1 };
    if (formato === 'VP8L' && b.length >= 25) {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { largura: (bits & 0x3fff) + 1, altura: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (formato === 'VP8 ' && b.length >= 30)
      return { largura: u16le(b, 26) & 0x3fff, altura: u16le(b, 28) & 0x3fff };
    return null;
  }
  // JPEG: varre marcadores até um SOF (C0–CF, exceto C4/C8/CC).
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marcador = b[i + 1];
    if (marcador === 0xd8 || marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd7)) {
      i += 2;
      continue;
    }
    const tamanho = u16be(b, i + 2);
    if (tamanho < 2) return null;
    if (marcador >= 0xc0 && marcador <= 0xcf && marcador !== 0xc4 && marcador !== 0xc8 && marcador !== 0xcc)
      return { altura: u16be(b, i + 5), largura: u16be(b, i + 7) };
    i += 2 + tamanho;
  }
  return null;
}

export interface InspecaoImagem {
  tipo: TipoImagemReal;
  largura: number;
  altura: number;
}

/** Valida magic bytes + dimensões. Lança Error amigável se não for imagem segura. */
export function inspecionarImagem(bytes: Uint8Array): InspecaoImagem {
  const tipo = tipoRealImagem(bytes);
  if (!tipo) throw new Error('O arquivo não é uma imagem PNG, JPG, GIF ou WebP de verdade (assinatura inválida).');
  const dim = dimensoesImagem(bytes, tipo);
  if (!dim || dim.largura <= 0 || dim.altura <= 0)
    throw new Error('Não foi possível ler as dimensões da imagem. Tente outro arquivo.');
  if (dim.largura > MAX_LADO_IMAGEM || dim.altura > MAX_LADO_IMAGEM || dim.largura * dim.altura > MAX_PIXELS_IMAGEM)
    throw new Error(`Imagem grande demais (${dim.largura}×${dim.altura}). Reduza para até ${MAX_LADO_IMAGEM}px por lado.`);
  return { tipo, ...dim };
}

/** Lê um arquivo como dataURL. */
export function lerComoDataUrl(arquivo: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result));
    leitor.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    leitor.readAsDataURL(arquivo);
  });
}

/**
 * Valida (magic bytes + teto de pixels, antes de decodificar), reduz a
 * imagem (lado maior ≤ `maxLado`) e converte para JPEG leve. Sem fallback
 * para o original não decodificado: falhou, o anexo é recusado.
 */
export async function comprimirImagem(arquivo: File, maxLado = 1280, qualidade = 0.8): Promise<string> {
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  inspecionarImagem(bytes);
  const original = await lerComoDataUrl(arquivo);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Não foi possível processar a imagem. Tente outro arquivo.'));
    el.src = original;
  });
  if (img.width * img.height > MAX_PIXELS_IMAGEM)
    throw new Error('Imagem grande demais. Reduza antes de anexar.');
  const escala = Math.min(1, maxLado / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * escala));
  canvas.height = Math.max(1, Math.round(img.height * escala));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível processar a imagem neste navegador.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', qualidade);
}
