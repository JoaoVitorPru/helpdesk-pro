// Inspeção de conteúdo dos anexos PDF/log (8.23). O MIME declarado pelo
// arquivo não basta: PDF exige a assinatura %PDF- de verdade e log/texto
// exige conteúdo texto (sem NUL/binário, sem HTML disfarçado). Imagem
// continua em lib/imagem.ts (magic bytes + reencode JPEG sem EXIF).
import { classificarAnexo, extensaoDoNome, type TipoAnexo } from './domain';

/** MIME gravado/servido por tipo — sempre este, nunca o declarado. */
export const MIME_DO_TIPO: Record<Exclude<TipoAnexo, 'imagem'>, string> = {
  pdf: 'application/pdf',
  texto: 'text/plain',
};

/**
 * PDF de verdade: começa com "%PDF-" e termina com "%%EOF" perto do fim
 * (arquivo truncado ou texto renomeado não passa). Sem folga para lixo
 * antes do cabeçalho: os geradores reais escrevem a assinatura no byte 0.
 */
export function ehPdfDeVerdade(bytes: Uint8Array): boolean {
  if (bytes.length < 32) return false;
  const cabecalho = String.fromCharCode(...bytes.slice(0, 5));
  if (cabecalho !== '%PDF-') return false;
  // Versão plausível logo depois: "1.4", "2.0"…
  if (!/^\d\.\d/.test(String.fromCharCode(...bytes.slice(5, 8)))) return false;
  const cauda = new TextDecoder('latin1').decode(bytes.slice(-1024));
  return cauda.includes('%%EOF');
}

/** Assinaturas binárias conhecidas que nunca são log/texto. */
function comecaComoBinario(bytes: Uint8Array): boolean {
  const inicio = (...assinatura: number[]) => assinatura.every((b, i) => bytes[i] === b);
  return (
    inicio(0x4d, 0x5a) || // MZ (executável Windows)
    inicio(0x7f, 0x45, 0x4c, 0x46) || // ELF
    inicio(0x89, 0x50, 0x4e, 0x47) || // PNG
    inicio(0xff, 0xd8, 0xff) || // JPEG
    inicio(0x47, 0x49, 0x46, 0x38) || // GIF
    inicio(0x50, 0x4b, 0x03, 0x04) || // ZIP/Office
    inicio(0x1f, 0x8b) || // gzip
    inicio(0x25, 0x50, 0x44, 0x46) // %PDF
  );
}

/** HTML/XML disfarçado de log: o primeiro conteúdo é marcação (<tag, <!--, <?). */
function pareceHtml(texto: string): boolean {
  const inicio = texto.replace(/^\uFEFF/, '').trimStart();
  return /^<[a-z!?/]/i.test(inicio);
}

/** Controles proibidos em texto: C0 fora \t \n \r \f e ESC (cor ANSI de log), DEL. */
function temControleProibido(texto: string): boolean {
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    if (c === 0x7f) return true;
    if (c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d && c !== 0x0c && c !== 0x1b) return true;
  }
  return false;
}

/**
 * Texto de verdade: sem NUL, sem assinatura binária, sem HTML disfarçado.
 * Aceita UTF-8, latin1 (log antigo do Windows) e UTF-16 com BOM (saída
 * padrão do PowerShell 5.1) — nesses casos o NUL é do encoding, e quem é
 * conferido é o texto decodificado.
 */
export function ehTextoDeVerdade(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  if (comecaComoBinario(bytes)) return false;
  const utf16le = bytes[0] === 0xff && bytes[1] === 0xfe;
  const utf16be = bytes[0] === 0xfe && bytes[1] === 0xff;
  if (utf16le || utf16be) {
    if (bytes.length % 2 !== 0) return false;
    let texto: string;
    try {
      texto = new TextDecoder(utf16le ? 'utf-16le' : 'utf-16be', { fatal: true }).decode(bytes);
    } catch {
      return false;
    }
    return !texto.includes('\0') && !temControleProibido(texto) && !pareceHtml(texto);
  }
  if (bytes.includes(0)) return false;
  // BOM UTF-8 sai antes de decodificar (em latin1 ele viraria "ï»¿" e
  // esconderia um <!DOCTYPE html> logo depois — lente 8.23).
  const semBom =
    bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.slice(3) : bytes;
  // latin1 nunca falha e preserva os bytes 1:1 para a conferência de
  // controles/HTML; UTF-8 inválido isolado não vira binário por si só.
  const texto = new TextDecoder('latin1').decode(semBom);
  return !temControleProibido(texto) && !pareceHtml(texto);
}

export interface ArquivoValidado {
  tipo: Exclude<TipoAnexo, 'imagem'>;
  mime: string;
  bytes: Uint8Array;
}

/**
 * Lê um PDF/log e confere o conteúdo. Lança Error com mensagem para a
 * tela. Imagem não passa por aqui (reencode em lib/imagem.ts).
 */
export async function lerPdfOuLogValidado(arquivo: File): Promise<ArquivoValidado> {
  const classe = classificarAnexo(arquivo);
  if ('erro' in classe) throw new Error(classe.erro);
  if (classe.tipo === 'imagem') throw new Error('Imagem não passa pela leitura de PDF/log.');
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (classe.tipo === 'pdf' && !ehPdfDeVerdade(bytes)) {
    throw new Error(`“${arquivo.name}” não é um PDF de verdade (assinatura inválida).`);
  }
  if (classe.tipo === 'texto' && !ehTextoDeVerdade(bytes)) {
    throw new Error(`“${arquivo.name}” não é um log/texto de verdade (conteúdo binário ou HTML disfarçado).`);
  }
  return { tipo: classe.tipo, mime: MIME_DO_TIPO[classe.tipo], bytes };
}

/** dataURL base64 com o MIME que NÓS dizemos (nunca o declarado). */
export function bytesParaDataUrl(bytes: Uint8Array, mime: string): string {
  let binario = '';
  const passo = 0x8000;
  for (let i = 0; i < bytes.length; i += passo) {
    binario += String.fromCharCode(...bytes.subarray(i, i + passo));
  }
  return `data:${mime};base64,${btoa(binario)}`;
}

/**
 * Nome seguro para guardar/exibir: base sem caminho nem caracteres
 * estranhos + extensão certa do tipo. Texto preserva .log/.txt; imagem
 * vira .jpg (é reencodada); PDF sempre .pdf.
 */
export function nomeSeguroAnexo(nome: string, tipo: TipoAnexo): string {
  const extOriginal = extensaoDoNome(nome);
  const ext =
    tipo === 'imagem' ? 'jpg' : tipo === 'pdf' ? 'pdf' : extOriginal === 'log' || extOriginal === 'txt' ? extOriginal : 'txt';
  const base =
    nome
      .replace(/\\/g, '/')
      .split('/')
      .pop()!
      .replace(/\.[^.]+$/, '')
      .replace(/[^\w.-]+/g, '_')
      .replace(/^[._-]+|[._-]+$/g, '')
      .slice(-60) || (tipo === 'imagem' ? 'imagem' : tipo === 'pdf' ? 'documento' : 'log');
  return `${base}.${ext}`;
}
