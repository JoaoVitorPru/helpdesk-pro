// E-mail → chamado: leitura simples de .eml (RFC 5322 / MIME básico), conversão
// em chamado, encadeamento de respostas pelo código no assunto e montagem do
// e-mail de saída. Puro: nada aqui envia ou recebe e-mail de verdade.

import { normalizarTexto, type Categoria, type Chamado, type Prioridade } from './domain';
import { cortarTexto, limparTextoSeguro } from './texto';

export interface EmailRecebido {
  id: string;
  /** Nome de quem enviou ("Fernanda Rocha"); cai no endereço quando não há nome. */
  nome: string;
  email: string;
  assunto: string;
  corpo: string;
  /** ISO; agora quando o cabeçalho Date falta ou é inválido. */
  recebidoEm: string;
}

/** Item da caixa de entrada simulada (e-mails importados ou de exemplo). */
export interface ItemCaixa extends EmailRecebido {
  estado: 'novo' | 'convertido' | 'anexado' | 'descartado';
  /** Código do chamado criado/atualizado a partir do e-mail. */
  chamadoCodigo?: string;
  origemArquivo?: string;
}

export const LIMITE_EML_BYTES = 2 * 1024 * 1024;

/** Remove controles C0/C1, bidi (U+202A–202E, U+2066–2069), zero-width e BOM. */
export function limparTextoExterno(texto: string): string {
  // Mesma limpeza de toda fronteira de escrita; preserva ZWJ/ZWNJ
  // (emoji composto e escrita persa/árabe) e remove tag chars invisíveis.
  return limparTextoSeguro(texto);
}

// ---------------------------------------------------------------------------
// Decodificação
// ---------------------------------------------------------------------------

function bytesParaTexto(bytes: Uint8Array, charset = 'utf-8'): string {
  try {
    return new TextDecoder(charset.toLowerCase()).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

function base64ParaBytes(b64: string): Uint8Array {
  const limpo = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  try {
    const bin = atob(limpo);
    // Direto para Uint8Array pré-alocado: Array.from+map em MBs era lento.
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return new Uint8Array(0);
  }
}

/** Quoted-printable → texto (respeita quebras "soft" `=\n`). */
const HEX = (c: string) => {
  const n = c.charCodeAt(0);
  return n >= 48 && n <= 57 ? n - 48 : n >= 65 && n <= 70 ? n - 55 : n >= 97 && n <= 102 ? n - 87 : -1;
};
export function decodificarQuotedPrintable(texto: string, charset = 'utf-8'): string {
  // Buffer pré-alocado (pior caso: 3 bytes por char não-ASCII cru).
  // TextEncoder.encode por caractere + array JS levava >1 s em 500k chars.
  const buffer = new Uint8Array(texto.length * 3);
  let n = 0;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (ch === '=') {
      if (texto[i + 1] === '\n') { i += 1; continue; }
      if (texto[i + 1] === '\r' && texto[i + 2] === '\n') { i += 2; continue; }
      const a = HEX(texto[i + 1] ?? ''), b = HEX(texto[i + 2] ?? '');
      if (a >= 0 && b >= 0) { buffer[n++] = a * 16 + b; i += 2; continue; }
    }
    const code = texto.charCodeAt(i);
    if (code < 128) buffer[n++] = code;
    else if (code < 0x800) { buffer[n++] = 0xc0 | (code >> 6); buffer[n++] = 0x80 | (code & 0x3f); }
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < texto.length) {
      const prox = texto.charCodeAt(i + 1);
      if (prox >= 0xdc00 && prox <= 0xdfff) {
        const cp = 0x10000 + ((code - 0xd800) << 10) + (prox - 0xdc00);
        buffer[n++] = 0xf0 | (cp >> 18); buffer[n++] = 0x80 | ((cp >> 12) & 0x3f);
        buffer[n++] = 0x80 | ((cp >> 6) & 0x3f); buffer[n++] = 0x80 | (cp & 0x3f);
        i += 1;
      } else { buffer[n++] = 0xef; buffer[n++] = 0xbf; buffer[n++] = 0xbd; }
    } else if (code >= 0xdc00 && code <= 0xdfff) { buffer[n++] = 0xef; buffer[n++] = 0xbf; buffer[n++] = 0xbd; }
    else { buffer[n++] = 0xe0 | (code >> 12); buffer[n++] = 0x80 | ((code >> 6) & 0x3f); buffer[n++] = 0x80 | (code & 0x3f); }
  }
  return bytesParaTexto(buffer.subarray(0, n), charset);
}

/** Cabeçalhos "encoded-word" (=?UTF-8?B?...?= e =?UTF-8?Q?...?=). */
export function decodificarCabecalho(valor: string): string {
  return valor
    .replace(/\?=\s+=\?/g, '?==?') // palavras codificadas vizinhas se juntam sem espaço
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_t, charset: string, tipo: string, dados: string) => {
      if (tipo.toUpperCase() === 'B') return bytesParaTexto(base64ParaBytes(dados), charset);
      return decodificarQuotedPrintable(dados.replace(/_/g, ' '), charset);
    });
}

const MAX_CABECALHO_BYTES = 64 * 1024;
const MAX_LINHAS_CABECALHO = 200;
const MAX_VALOR_CABECALHO = 8192;
function separarCabecalhos(bruto: string): { cabecalhos: Map<string, string>; corpo: string } {
  const texto = bruto.replace(/\r\n/g, '\n');
  // Acha a linha em branco em tempo linear (sem regex sobre espaços).
  let fim = -1;
  let corpoInicio = texto.length;
  let pos = 0;
  while (pos < texto.length && pos < MAX_CABECALHO_BYTES) {
    const quebra = texto.indexOf('\n', pos);
    const linhaFim = quebra === -1 ? texto.length : quebra;
    if (texto.slice(pos, linhaFim).trim() === '') { fim = pos; corpoInicio = quebra === -1 ? texto.length : quebra + 1; break; }
    if (quebra === -1) break;
    pos = quebra + 1;
  }
  const parteCab = (fim === -1 ? texto.slice(0, MAX_CABECALHO_BYTES) : texto.slice(0, fim));
  const corpo = fim === -1 ? '' : texto.slice(corpoInicio);
  const cabecalhos = new Map<string, string>();
  let atual = '';
  let linhas = 0;
  for (const linha of parteCab.split('\n')) {
    if (++linhas > MAX_LINHAS_CABECALHO) break;
    if ((linha[0] === ' ' || linha[0] === '\t') && atual) {
      const anterior = cabecalhos.get(atual) ?? '';
      if (anterior.length < MAX_VALOR_CABECALHO)
        cabecalhos.set(atual, `${anterior} ${linha.trim()}`.slice(0, MAX_VALOR_CABECALHO));
      continue;
    }
    const doisPontos = linha.indexOf(':');
    if (doisPontos > 0 && doisPontos <= 78) {
      const nome = linha.slice(0, doisPontos).trim().toLowerCase();
      if (/^[a-z0-9-]+$/.test(nome)) {
        atual = nome;
        if (!cabecalhos.has(atual)) cabecalhos.set(atual, linha.slice(doisPontos + 1).trim().slice(0, MAX_VALOR_CABECALHO));
      }
    }
  }
  return { cabecalhos, corpo };
}

function parametro(valor: string, nome: string): string | null {
  const m = new RegExp(`${nome}\\s*=\\s*"?([^";]+)"?`, 'i').exec(valor);
  return m ? m[1].trim() : null;
}

function decodificarCorpo(corpo: string, cabecalhos: Map<string, string>): string {
  const tipo = cabecalhos.get('content-type') ?? 'text/plain';
  const charset = parametro(tipo, 'charset') ?? 'utf-8';
  const codificacao = (cabecalhos.get('content-transfer-encoding') ?? '').toLowerCase().trim();
  if (codificacao === 'base64') return bytesParaTexto(base64ParaBytes(corpo), charset);
  if (codificacao === 'quoted-printable') return decodificarQuotedPrintable(corpo, charset);
  return corpo;
}

/** Remove blocos <script>/<style> em tempo linear (a regex equivalente
 *  tinha backtracking quadrático: .eml malicioso travava a aba). */
function removerBlocosPerigosos(html: string): string {
  const minusculo = html.toLowerCase();
  const partes: string[] = [];
  let i = 0;
  let inicioTrecho = 0;
  while (i < html.length) {
    const abre = minusculo.indexOf('<', i);
    if (abre === -1) break;
    const tag = minusculo.startsWith('<script', abre) ? 'script' : minusculo.startsWith('<style', abre) ? 'style' : null;
    if (!tag) { i = abre + 1; continue; }
    partes.push(html.slice(inicioTrecho, abre));
    const fecha = minusculo.indexOf(`</${tag}>`, abre + tag.length + 1);
    if (fecha === -1) { inicioTrecho = html.length; break; }
    i = fecha + tag.length + 3;
    inicioTrecho = i;
  }
  partes.push(html.slice(inicioTrecho));
  return partes.join('');
}

/** Remove tags em tempo linear: '<' sem '>' próximo é texto, não trava. */
function removerTags(html: string): string {
  const partes: string[] = [];
  let i = 0;
  let semFecha = false;
  let fechaConhecido = -1;
  while (i < html.length) {
    const abre = html.indexOf('<', i);
    if (abre === -1) { partes.push(html.slice(i)); break; }
    partes.push(html.slice(i, abre));
    // Tag válida: letra, '/' ou '!' logo depois do '<' e '>' em até 2048 chars.
    const prox = html[abre + 1] ?? '';
    if (!/[a-zA-Z/!]/.test(prox)) { partes.push('<'); i = abre + 1; continue; }
    // Linear de verdade: indexOf não copia (copiar janela de 2048 por '<'
    // era O(n·janela) — 827 ms/+56 MB em 1 MB de '<a', rodada 3 nº 22) e o
    // próximo '>' conhecido é reaproveitado para os '<' seguintes, então
    // cada posição é varrida uma vez só, mesmo com '>' só no fim.
    if (semFecha) { partes.push('<'); i = abre + 1; continue; }
    if (fechaConhecido <= abre) fechaConhecido = html.indexOf('>', abre + 1);
    if (fechaConhecido === -1) { semFecha = true; partes.push('<'); i = abre + 1; continue; }
    const fecha = fechaConhecido;
    if (fecha - abre > 2048) { partes.push('<'); i = abre + 1; continue; }
    i = fecha + 1;
  }
  return partes.join('');
}

/** HTML simples → texto legível (sem executar nada). */
export function htmlParaTexto(html: string): string {
  const comQuebras = removerBlocosPerigosos(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h\d)>/gi, '\n');
  return removerTags(comQuebras)
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Escolhe a melhor parte de um multipart: text/plain; senão text/html convertido. */
function extrairTexto(corpo: string, cabecalhos: Map<string, string>, profundidade = 0): string {
  const tipo = (cabecalhos.get('content-type') ?? 'text/plain').toLowerCase();
  const fronteira = parametro(cabecalhos.get('content-type') ?? '', 'boundary');
  if (tipo.startsWith('multipart/') && fronteira && profundidade < 4) {
    const partes = corpo
      .split(`--${fronteira}`)
      .slice(1)
      .filter((p) => !p.startsWith('--'))
      .map((p) => separarCabecalhos(p.replace(/^\n/, '')));
    const texto = partes.find((p) => (p.cabecalhos.get('content-type') ?? 'text/plain').toLowerCase().startsWith('text/plain'));
    if (texto) return decodificarCorpo(texto.corpo, texto.cabecalhos);
    const aninhada = partes.find((p) => (p.cabecalhos.get('content-type') ?? '').toLowerCase().startsWith('multipart/'));
    if (aninhada) return extrairTexto(aninhada.corpo, aninhada.cabecalhos, profundidade + 1);
    const html = partes.find((p) => (p.cabecalhos.get('content-type') ?? '').toLowerCase().startsWith('text/html'));
    if (html) return htmlParaTexto(decodificarCorpo(html.corpo, html.cabecalhos));
    return '';
  }
  const decodificado = decodificarCorpo(corpo, cabecalhos);
  return tipo.startsWith('text/html') ? htmlParaTexto(decodificado) : decodificado;
}

/** "Fernanda Rocha <fernanda@empresa.com>" → nome e e-mail. */
export function parsearRemetente(valor: string): { nome: string; email: string } {
  const v = limparTextoExterno(decodificarCabecalho(valor.slice(0, MAX_VALOR_CABECALHO))).trim();
  const abre = v.indexOf('<');
  const fecha = abre >= 0 ? v.indexOf('>', abre + 1) : -1;
  if (abre >= 0 && fecha > abre) {
    const email = v.slice(abre + 1, fecha).trim().toLowerCase().slice(0, 254);
    let nome = v.slice(0, abre).trim();
    if (nome.startsWith('"') && nome.endsWith('"') && nome.length >= 2) nome = nome.slice(1, -1).trim();
    return { nome: limparTextoExterno(nome) || nomeDoEmail(email), email };
  }
  const arroba = v.indexOf('@');
  let email = v.toLowerCase();
  if (arroba > 0) {
    let ini = arroba;
    while (ini > 0 && /[\w.+-]/.test(v[ini - 1])) ini--;
    let fimE = arroba + 1;
    while (fimE < v.length && /[\w.-]/.test(v[fimE])) fimE++;
    email = v.slice(ini, fimE).toLowerCase();
  }
  return { nome: nomeDoEmail(email), email: email.slice(0, 254) };
}

/** "fernanda.rocha@empresa.com" → "Fernanda Rocha". */
export function nomeDoEmail(email: string): string {
  const local = email.split('@')[0] ?? email;
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ') || email;
}

/** Remove a citação do e-mail anterior e a assinatura padrão de celular. */
export function limparCorpo(corpo: string): string {
  const linhas = corpo.replace(/\r\n/g, '\n').split('\n');
  const corte = linhas.findIndex(
    (l) =>
      /^>/.test(l) ||
      /^Em .+ escreveu:\s*$/.test(l.trim()) ||
      /^On .+ wrote:\s*$/.test(l.trim()) ||
      /^-{2,}\s*Mensagem original/i.test(l.trim()) ||
      /^Enviado do meu (iPhone|Android|celular)/i.test(l.trim()),
  );
  return (corte === -1 ? linhas : linhas.slice(0, corte)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

let seqEmail = 0;

/** Lê um .eml simples. Lança Error com mensagem amigável se não parecer um e-mail. */
export function parsearEml(bruto: string, agora: Date = new Date()): EmailRecebido {
  const semBom = bruto.charCodeAt(0) === 0xfeff ? bruto.slice(1) : bruto;
  const { cabecalhos, corpo } = separarCabecalhos(semBom);
  const de = cabecalhos.get('from');
  if (!de) throw new Error('Arquivo sem remetente (cabeçalho From). Confira se é um .eml exportado do cliente de e-mail.');
  const brutoRemetente = parsearRemetente(de);
  // CRLF fora de nome/e-mail/assunto (header injection se um dia enviar de
  // verdade) e tetos: corpo/assunto gigantes não vão para o localStorage.
  const semCrlf = (s: string) => limparTextoExterno(s).replace(/[\r\n]+/g, ' ').trim();
  const nome = cortarTexto(semCrlf(brutoRemetente.nome), 120);
  const email = cortarTexto(semCrlf(brutoRemetente.email), 254);
  const assunto = cortarTexto(semCrlf(decodificarCabecalho(cabecalhos.get('subject') ?? '')) || '(sem assunto)', 300);
  const data = cabecalhos.get('date') ? new Date(cabecalhos.get('date')!) : agora;
  const texto = limparCorpo(extrairTexto(corpo, cabecalhos));
  return {
    id: `em-${agora.getTime().toString(36)}-${(++seqEmail).toString(36)}`,
    nome,
    email,
    assunto,
    corpo: cortarTexto(limparTextoExterno(texto), 50000),
    // Date fora da faixa [2000, amanhã] cai em agora: e-mail "do futuro"
    // (ano 9999) ficava eternamente no topo da caixa.
    recebidoEm:
      Number.isNaN(data.getTime()) || data.getTime() < Date.UTC(2000, 0, 1) || data.getTime() > agora.getTime() + 86_400_000
        ? agora.toISOString()
        : data.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// E-mail → chamado
// ---------------------------------------------------------------------------

const RE_CODIGO = /\[?\b(CH-\d{3,})\b\]?/i;

/** Código do chamado citado no assunto ("Re: [CH-1048] Outlook…") — resposta a um chamado existente. */
export function codigoNoAssunto(assunto: string): string | null {
  const m = RE_CODIGO.exec(assunto);
  return m ? m[1].toUpperCase() : null;
}

/** Tira "Re:", "Fwd:", "ENC:" e o código do assunto para virar título. */
export function limparAssunto(assunto: string): string {
  let t = assunto;
  for (let i = 0; i < 5; i++) t = t.replace(/^\s*(re|res|fw|fwd|enc|tr)\s*:\s*/i, '');
  return t.replace(/\[?\bCH-\d{3,}\b\]?\s*/i, '').replace(/\s+/g, ' ').trim();
}

export interface ChamadoDeEmail {
  titulo: string;
  descricao: string;
  solicitante: string;
  emailRemetente: string;
}

/**
 * Monta título/descrição válidos para o chamado: título vem do assunto (mínimo
 * de 8 caracteres), descrição vem do corpo (mínimo de 20) com o remetente.
 */
export function emailParaChamado(email: EmailRecebido, pessoasConhecidas: string[] = []): ChamadoDeEmail {
  const conhecida = pessoasConhecidas.find((p) => normalizarTexto(p) === normalizarTexto(email.nome));
  const solicitante = conhecida ?? email.nome;
  let titulo = limparAssunto(email.assunto);
  if (titulo.length < 8) titulo = `E-mail de ${solicitante}: ${titulo || 'sem assunto'}`;
  titulo = cortarTexto(limparTextoSeguro(titulo), 200);
  let descricao = cortarTexto(limparTextoSeguro(email.corpo).trim(), 20000);
  if (descricao.length < 20) descricao = `${descricao}\n\n(E-mail curto recebido de ${email.email}.)`.trim();
  return { titulo, descricao, solicitante, emailRemetente: email.email };
}

export interface EmailSaida {
  para: string;
  assunto: string;
  corpo: string;
}

/** Endereço fictício da central (domínio reservado .example — nunca entrega nada). */
export const ENDERECO_CENTRAL = 'suporte@helpdesk-pro.example';

/** E-mail de saída: assunto com o código (para a resposta voltar ao mesmo chamado) e rodapé. */
export function montarEmailSaida(
  chamado: Pick<Chamado, 'codigo' | 'titulo' | 'solicitante' | 'emailRemetente'>,
  texto: string,
  tecnico: string,
): EmailSaida {
  // Cabeçalho nunca carrega CRLF vindo de dado restaurado (injeção de header).
  const semQuebra = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
  const para = semQuebra(chamado.emailRemetente || `${chamado.solicitante} (sem e-mail cadastrado)`);
  return {
    para,
    assunto: semQuebra(`Re: [${chamado.codigo}] ${chamado.titulo}`),
    corpo: [
      texto.trim(),
      '',
      '—',
      `${tecnico} · Central de Suporte de TI`,
      `Responda este e-mail mantendo [${chamado.codigo}] no assunto para continuar o atendimento.`,
    ].join('\n'),
  };
}

// ---------------------------------------------------------------------------
// Caixa de entrada de exemplo (fictícia)
// ---------------------------------------------------------------------------

const H = 3_600_000;

/** E-mails de exemplo realistas (pessoas e domínio fictícios). */
export function caixaExemplo(agora: Date = new Date()): ItemCaixa[] {
  const ha = (h: number) => new Date(agora.getTime() - h * H).toISOString();
  return [
    {
      id: 'em-ex-1',
      nome: 'Carlos Mendes',
      email: 'carlos.mendes@empresa.example',
      assunto: 'Scanner da multifuncional não envia para o e-mail',
      corpo:
        'Bom dia, pessoal.\n\nDesde ontem o scanner da multifuncional do 2º andar não manda mais os documentos digitalizados para o meu e-mail. A tela mostra "Falha de envio SMTP". Preciso digitalizar os contratos de hoje para o jurídico.\n\nObrigado,\nCarlos',
      recebidoEm: ha(0.6),
      estado: 'novo',
    },
    {
      id: 'em-ex-2',
      nome: 'Mariana Duarte',
      email: 'mariana.duarte@empresa.example',
      assunto: 'URGENTE: recebi e-mail estranho pedindo senha',
      corpo:
        'Oi, TI.\n\nRecebi um e-mail dizendo que minha caixa ia ser desativada e cliquei no link antes de perceber. Abriu uma página igual à da Microsoft pedindo a senha, mas fechei sem digitar. O que eu faço agora?\n\nMariana — Comercial',
      recebidoEm: ha(1.4),
      estado: 'novo',
    },
    {
      id: 'em-ex-3',
      nome: 'Fernanda Rocha',
      email: 'fernanda.rocha@empresa.example',
      assunto: 'Excel travando ao abrir planilha do fechamento',
      corpo:
        'Olá!\n\nA planilha de fechamento mensal trava o Excel toda vez que abro a aba de conciliação. Já reiniciei o computador. É a segunda vez esta semana, estou ficando frustrada porque o prazo é amanhã.\n\nFernanda\nFinanceiro',
      recebidoEm: ha(2.2),
      estado: 'novo',
    },
    {
      id: 'em-ex-4',
      nome: 'Thiago Barros',
      email: 'thiago.barros@empresa.example',
      assunto: 'Pedido de monitor adicional',
      corpo:
        'Pessoal, quando puderem, gostaria de solicitar um segundo monitor para a minha estação. Trabalho com duas planilhas lado a lado e ajudaria bastante. Sem pressa.\n\nAbraço,\nThiago',
      recebidoEm: ha(5),
      estado: 'novo',
    },
    {
      id: 'em-ex-5',
      nome: 'Anderson Silva',
      email: 'anderson.silva@empresa.example',
      assunto: 'Re: [CH-1045] Internet caindo no setor de Expedição',
      corpo:
        'Caiu de novo agora há pouco, por uns 5 minutos. Os coletores perderam a conexão junto. Se precisar posso ficar aqui para testar com vocês.\n\nEm seg., Rafael Almeida escreveu:\n> Trocamos o switch, pode monitorar?',
      recebidoEm: ha(0.3),
      estado: 'novo',
    },
  ];
}

/** Exemplo de .eml para baixar e testar a importação (MIME com quoted-printable). */
export const EML_EXEMPLO = [
  'From: =?UTF-8?Q?Patr=C3=ADcia_Lima?= <patricia.lima@empresa.example>',
  'To: suporte@helpdesk-pro.example',
  'Subject: =?UTF-8?Q?Acesso_=C3=A0_pasta_do_RH_negado?=',
  'Date: Mon, 21 Dec 2026 09:12:00 -0300',
  'MIME-Version: 1.0',
  'Content-Type: multipart/alternative; boundary="fronteira-rh"',
  '',
  '--fronteira-rh',
  'Content-Type: text/plain; charset="UTF-8"',
  'Content-Transfer-Encoding: quoted-printable',
  '',
  'Bom dia! Desde a troca de computador n=C3=A3o consigo abrir a pasta \\\\servidor\\RH.',
  'Aparece "Acesso negado". Preciso dos holerites para o fechamento de hoje.',
  '',
  'Patr=C3=ADcia',
  '--fronteira-rh',
  'Content-Type: text/html; charset="UTF-8"',
  '',
  '<p>Bom dia! Desde a troca de computador não consigo abrir a pasta.</p>',
  '--fronteira-rh--',
  '',
].join('\r\n');

/** Categoria/prioridade não vêm do e-mail: quem decide é a triagem (e o técnico). */
export type ClassificacaoEmail = { categoria: Categoria; prioridade: Prioridade };

/** Alerta quando quem escreveu difere do solicitante do chamado citado. */
export function divergenciaRemetente(
  item: Pick<EmailRecebido, 'nome' | 'email'>,
  chamado: { solicitante: string; emailRemetente?: string | null },
): string | null {
  const email = item.email.trim().toLowerCase();
  if (chamado.emailRemetente && email && chamado.emailRemetente.trim().toLowerCase() === email) return null;
  if (normalizarTexto(item.nome) === normalizarTexto(chamado.solicitante)) return null;
  return `Atenção: o e-mail é de ${item.nome} <${item.email}>, mas o chamado é de ${chamado.solicitante}. Confira antes de anexar.`;
}
