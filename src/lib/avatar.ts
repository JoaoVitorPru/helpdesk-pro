// Avatar com iniciais: regras puras (iniciais e cor determinística pelo nome).

/** Quantidade de cores da paleta de avatares (classes .avatar-cor-0 … .avatar-cor-N no CSS). */
export const TOTAL_CORES_AVATAR = 8;

/**
 * Iniciais de um nome: primeira letra do primeiro e do último nome ("João Vitor Prudencio" → "JP").
 * Nome de uma palavra usa só a inicial; nome vazio vira "?".
 */
export function iniciaisDoNome(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  const primeira = partes[0][0];
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : '';
  return `${primeira}${ultima}`.toLocaleUpperCase('pt-BR');
}

/**
 * Índice de cor estável para um nome (0 … TOTAL_CORES_AVATAR - 1).
 * Ignora maiúsculas/acentos/espaços extras, então "joão  prudencio" e "João Prudencio" têm a mesma cor.
 */
export function indiceCorAvatar(nome: string, total = TOTAL_CORES_AVATAR): number {
  const chave = nome
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ');
  let h = 0;
  for (let i = 0; i < chave.length; i++) {
    h = (Math.imul(h, 31) + chave.charCodeAt(i)) >>> 0;
  }
  return h % total;
}
