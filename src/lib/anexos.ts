// Anexar imagem por botão ou colando um print (Ctrl+V). Puro de UI:
// valida, nomeia print sem nome e envia pelo repositório injetado.
import { validarImagem, type Anexo } from './domain';

/**
 * Valida e envia arquivos de imagem (botão ou Ctrl+V colando um print).
 * Devolve a lista nova ou lança Error com a mensagem para a tela.
 * PDF/log ainda NÃO entram: o bucket da conta real só aceita imagem
 * (supabase/schema.sql); ampliar é a v22, pendente de execução — aceitar
 * aqui antes disso fingiria um anexo que o servidor recusa.
 */
export async function anexarImagens(
  arquivos: File[],
  atuais: Anexo[],
  enviar: (arquivo: File) => Promise<Anexo>,
  max = 3,
): Promise<Anexo[]> {
  if (atuais.length + arquivos.length > max) throw new Error(`Você pode anexar até ${max} imagens.`);
  for (const a of arquivos) {
    const problema = validarImagem(a);
    if (problema) throw new Error(problema);
  }
  const novos: Anexo[] = [];
  for (const a of arquivos) {
    // Print colado costuma vir sem nome ("image.png"): nomeia pelo horário.
    const nomeado = a.name && a.name !== 'image.png'
      ? a
      : new File([a], `print-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.png`, { type: a.type });
    novos.push(await enviar(nomeado));
  }
  return [...atuais, ...novos];
}

/** Arquivos de imagem de um evento de colar (Ctrl+V); vazio = colar texto normal. */
export function imagensDoColar(e: { clipboardData: DataTransfer | null }): File[] {
  return [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
}

