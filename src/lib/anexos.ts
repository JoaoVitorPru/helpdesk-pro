// Anexar arquivo por botão ou colando um print (Ctrl+V). Puro de UI:
// valida, nomeia print sem nome e envia pelo repositório injetado.
// Desde a 8.23 aceita imagem, PDF e log/texto — o bucket da conta real
// já aceitava os três (supabase/v22, executada em 27/12/2026) e o
// conteúdo é conferido de verdade em lib/arquivo.ts / lib/imagem.ts.
import { validarAnexo, type Anexo } from './domain';

/**
 * Valida e envia arquivos (botão ou Ctrl+V colando um print).
 * Devolve a lista nova ou lança Error com a mensagem para a tela.
 */
export async function anexarArquivos(
  arquivos: File[],
  atuais: Anexo[],
  enviar: (arquivo: File) => Promise<Anexo>,
  max = 3,
): Promise<Anexo[]> {
  if (atuais.length + arquivos.length > max) throw new Error(`Você pode anexar até ${max} arquivos.`);
  for (const a of arquivos) {
    const problema = validarAnexo(a);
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
