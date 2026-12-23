// E-mail → chamado: leitura simples de .eml (RFC 5322 / MIME básico), conversão
// em chamado, encadeamento de respostas pelo código no assunto e montagem do
// e-mail de saída. Puro: nada aqui envia ou recebe e-mail de verdade.

import { normalizarTexto, type Categoria, type Chamado, type Prioridade } from './domain';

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

// ---------------------------------------------------------------------------
// Decodificação
// ---------------------------------------------------------------------------

function bytesParaTexto(bytes: number[], charset = 'utf-8'): string {
  try {
    return new TextDecoder(charset.toLowerCase()).decode(new Uint8Array(bytes));
  } catch {
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
  }
}

function base64ParaBytes(b64: string): number[] {
  const limpo = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  try {
    const bin = atob(limpo);
    return Array.from(bin, (ch) => ch.charCodeAt(0));
  } catch {
    return [];
  }
}

/** Quoted-printable → texto (respeita quebras "soft" `=\n`). */
export function decodificarQuotedPrintable(texto: string, charset = 'utf-8'): string {
  const semSoft = texto.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < semSoft.length; i++) {
    const ch = semSoft[i];
    if (ch === '=' && /^[0-9A-Fa-f]{2}$/.test(semSoft.slice(i + 1, i + 3))) {
      bytes.push(parseInt(semSoft.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(...new TextEncoder().encode(ch));
    }
  }
  return bytesParaTexto(bytes, charset);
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

function separarCabecalhos(bruto: string): { cabecalhos: Map<string, string>; corpo: string } {
  const texto = bruto.replace(/\r\n/g, '\n');
  const fim = texto.search(/\n\s*\n/);
  const parteCab = fim === -1 ? texto : texto.slice(0, fim);
  const corpo = fim === -1 ? '' : texto.slice(fim).replace(/^\n\s*\n/, '');
  const cabecalhos = new Map<string, string>();
  let atual = '';
  for (const linha of parteCab.split('\n')) {
    if (/^[ \t]/.test(linha) && atual) {
      // Cabeçalho dobrado (continua na linha seguinte).
      cabecalhos.set(atual, `${cabecalhos.get(atual)} ${linha.trim()}`);
      continue;
    }
    const m = /^([\w-]+):\s*(.*)$/.exec(linha);
    if (m) {
      atual = m[1].toLowerCase();
      if (!cabecalhos.has(atual)) cabecalhos.set(atual, m[2]);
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
  let saida = '';
  let i = 0;
  while (i < html.length) {
    const abreScript = minusculo.indexOf('<script', i);
    const abreStyle = minusculo.indexOf('<style', i);
    const abre =
      abreScript === -1 ? abreStyle : abreStyle === -1 ? abreScript : Math.min(abreScript, abreStyle);
    if (abre === -1) {
      saida += html.slice(i);
      break;
    }
    const tag = minusculo.startsWith('<script', abre) ? 'script' : 'style';
    saida += html.slice(i, abre);
    const fecha = minusculo.indexOf(`</${tag}>`, abre);
    if (fecha === -1) break; // bloco sem fechamento: descarta o resto
    i = fecha + tag.length + 3;
  }
  return saida;
}

/** HTML simples → texto legível (sem executar nada). */
export function htmlParaTexto(html: string): string {
  return removerBlocosPerigosos(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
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
  const v = decodificarCabecalho(valor).trim();
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(v);
  if (m) {
    const email = m[2].trim().toLowerCase();
    return { nome: m[1].trim() || nomeDoEmail(email), email };
  }
  const email = (/[\w.+-]+@[\w.-]+/.exec(v)?.[0] ?? v).toLowerCase();
  return { nome: nomeDoEmail(email), email };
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
  const { cabecalhos, corpo } = separarCabecalhos(bruto);
  const de = cabecalhos.get('from');
  if (!de) throw new Error('Arquivo sem remetente (cabeçalho From). Confira se é um .eml exportado do cliente de e-mail.');
  const brutoRemetente = parsearRemetente(de);
  // CRLF fora de nome/e-mail/assunto (header injection se um dia enviar de
  // verdade) e tetos: corpo/assunto gigantes não vão para o localStorage.
  const semCrlf = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
  const nome = semCrlf(brutoRemetente.nome).slice(0, 120);
  const email = semCrlf(brutoRemetente.email).slice(0, 254);
  const assunto = (semCrlf(decodificarCabecalho(cabecalhos.get('subject') ?? '')) || '(sem assunto)').slice(0, 300);
  const data = cabecalhos.get('date') ? new Date(cabecalhos.get('date')!) : agora;
  const texto = limparCorpo(extrairTexto(corpo, cabecalhos));
  return {
    id: `em-${agora.getTime().toString(36)}-${(++seqEmail).toString(36)}`,
    nome,
    email,
    assunto,
    corpo: texto.slice(0, 50000),
    recebidoEm: Number.isNaN(data.getTime()) ? agora.toISOString() : data.toISOString(),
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
  titulo = titulo.slice(0, 200);
  let descricao = email.corpo.trim();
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
  const para = chamado.emailRemetente || `${chamado.solicitante} (sem e-mail cadastrado)`;
  return {
    para,
    assunto: `Re: [${chamado.codigo}] ${chamado.titulo}`,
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
