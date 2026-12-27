// Perfil da conta: regras puras (nome, foto) e preparo da foto no cliente.
// A foto é recortada em quadrado (centro), reduzida e convertida para JPEG
// aqui — o que sobe para o Supabase Storage (bucket `avatares`, v19) já é
// leve e sem EXIF. Na demonstração, o mesmo JPEG vira dataURL local.

import { inspecionarImagem, lerComoDataUrl } from './imagem';

/** Bucket privado das fotos de perfil (supabase/v19-perfil.sql). */
export const BUCKET_AVATARES = 'avatares';

/** Teto do arquivo escolhido (antes do recorte). */
export const MAX_FOTO_ENTRADA_BYTES = 8 * 1024 * 1024;

/** Lado final da foto salva (quadrada). */
export const LADO_FOTO_PERFIL = 512;

export const TIPOS_FOTO_ACEITOS = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;

/** Caminho da foto no bucket: pasta do próprio usuário, nome fixo. */
export function caminhoAvatar(uid: string): string {
  return `${uid}/avatar.jpg`;
}

/** Nome de exibição válido: 2–120 caracteres depois de aparar as pontas. */
export function validarNomePerfil(bruto: string): string {
  const nome = bruto.trim().replace(/\s+/g, ' ');
  if (nome.length < 2) throw new Error('Escreva seu nome com pelo menos 2 letras.');
  if (nome.length > 120) throw new Error('O nome ficou longo demais (máximo de 120 caracteres).');
  return nome;
}

/** Recusa cedo, com mensagem humana, o que não serve como foto. */
export function validarArquivoFoto(arquivo: { type: string; size: number }): void {
  if (arquivo.size === 0) throw new Error('Esse arquivo está vazio. Escolha outra foto.');
  if (arquivo.size > MAX_FOTO_ENTRADA_BYTES)
    throw new Error('Essa foto é grande demais (máximo de 8 MB). Escolha uma menor.');
  if (arquivo.type && !(TIPOS_FOTO_ACEITOS as readonly string[]).includes(arquivo.type))
    throw new Error('Use uma foto em PNG, JPG, WebP ou GIF.');
}

/** Senha nova da tela de perfil: mínimo do Supabase + confirmação igual. */
export function validarTrocaSenha(nova: string, confirmacao: string): void {
  if (nova.length < 8) throw new Error('A senha deve ter pelo menos 8 caracteres.');
  if (nova !== confirmacao) throw new Error('A confirmação não é igual à senha nova. Confira e tente de novo.');
}

/**
 * Valida a imagem de verdade (magic bytes + teto de pixels, via
 * inspecionarImagem), recorta o quadrado central e devolve JPEG
 * 512×512 como dataURL. Sem fallback para o original: falhou, recusa.
 */
export async function prepararFotoPerfil(arquivo: File): Promise<string> {
  validarArquivoFoto(arquivo);
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  inspecionarImagem(bytes);
  const original = await lerComoDataUrl(arquivo);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Não foi possível abrir essa foto. Tente outra.'));
    el.src = original;
  });
  const lado = Math.min(img.width, img.height);
  if (lado <= 0) throw new Error('Não foi possível abrir essa foto. Tente outra.');
  const canvas = document.createElement('canvas');
  canvas.width = LADO_FOTO_PERFIL;
  canvas.height = LADO_FOTO_PERFIL;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível processar a foto neste navegador.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, LADO_FOTO_PERFIL, LADO_FOTO_PERFIL);
  ctx.drawImage(
    img,
    (img.width - lado) / 2,
    (img.height - lado) / 2,
    lado,
    lado,
    0,
    0,
    LADO_FOTO_PERFIL,
    LADO_FOTO_PERFIL,
  );
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** dataURL (JPEG preparado acima) → Blob para o upload. */
export function dataUrlParaBlob(dataUrl: string): Blob {
  const [cabecalho, base64] = dataUrl.split(',', 2);
  const tipo = /data:([^;]+)/.exec(cabecalho)?.[1] ?? 'image/jpeg';
  const binario = atob(base64 ?? '');
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Blob([bytes], { type: tipo });
}
