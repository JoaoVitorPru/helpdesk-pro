// Utilitários de imagem no navegador (não usados nos testes de domínio).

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
 * Reduz a imagem (lado maior ≤ `maxLado`) e converte para JPEG/WebP leve, para caber no
 * localStorage no modo demo. Se algo falhar, devolve o original apenas se for pequeno.
 */
export async function comprimirImagem(arquivo: File, maxLado = 1280, qualidade = 0.8): Promise<string> {
  const original = await lerComoDataUrl(arquivo);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('imagem inválida'));
      el.src = original;
    });
    const escala = Math.min(1, maxLado / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * escala));
    canvas.height = Math.max(1, Math.round(img.height * escala));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas indisponível');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', qualidade);
  } catch {
    if (original.length <= 400_000) return original;
    throw new Error('Não foi possível processar a imagem. Tente um arquivo menor ou outro formato.');
  }
}
