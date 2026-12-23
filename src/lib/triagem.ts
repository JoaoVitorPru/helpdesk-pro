// Triagem automática por palavras — sugere categoria, prioridade, sentimento e
// urgência e explica o porquê. Sem modelo de IA nem API: regras transparentes
// que qualquer técnico consegue ler, corrigir e medir.

import {
  CATEGORIAS,
  PRIORIDADES,
  ROTULO_PRIORIDADE,
  normalizarTexto,
  type Categoria,
  type Chamado,
  type Prioridade,
  type RegistroTriagem,
  type Sentimento,
  type Urgencia,
} from './domain';

/** Termos por categoria (sem acento, minúsculos). Casam no início de palavra: "impressor" pega "impressora". */
const TERMOS_CATEGORIA: Record<Exclude<Categoria, 'Outro'>, string[]> = {
  Windows: ['windows', 'tela azul', 'reinicia', 'atualizacao do windows', 'windows update', 'desktop', 'area de trabalho', 'travando', 'trava ao ligar', 'driver', 'perfil do usuario', 'lento para ligar'],
  'Microsoft 365': ['outlook', 'teams', 'onedrive', 'sharepoint', 'microsoft 365', 'office', 'excel', 'planilha', 'word', 'caixa de e-mail', 'caixa compartilhada', 'e-mail', 'email', 'licenca do office'],
  Impressora: ['impressor', 'imprim', 'impressao', 'toner', 'atola', 'atolamento', 'etiqueta', 'cupom', 'scanner', 'digitaliz', 'papel preso'],
  Rede: ['internet', 'wi-fi', 'wifi', 'rede', 'conexao', 'cabo de rede', 'vpn', 'roteador', 'switch', 'sem comunicacao', 'caindo', 'ping', 'dns'],
  'Active Directory': ['active directory', 'senha expirada', 'conta bloqueada', 'bloqueou', 'acesso negado', 'permissao', 'grupo', 'usuario novo', 'novo colaborador', 'login', 'pasta compartilhada', 'conta no ad'],
  Hardware: ['notebook', 'monitor', 'mouse', 'teclado', 'headset', 'bateria', 'carregador', 'disco', 'memoria', 'hd ', 'ssd', 'fonte', 'nao liga', 'faixa', 'tela quebrada', 'webcam'],
  Segurança: ['virus', 'malware', 'ransomware', 'phishing', 'golpe', 'suspeito', 'invad', 'hacker', 'vazamento', 'antivirus', 'link estranho', 'cliquei no link', 'e-mail estranho', 'pagina falsa', 'mfa', 'autenticacao em dois'],
  Telefonia: ['ramal', 'telefone', 'tom de discagem', 'ligacao', 'ligacoes', 'celular corporativo', 'chip', 'voip', 'central telefonica', 'mudo'],
  Sistemas: ['erp', 'sistema de vendas', 'sistema interno', 'totvs', 'sap', 'nota fiscal', 'ponto eletronico', 'relogio de ponto', 'sistema de separacao', 'crm', 'modulo'],
  Backup: ['backup', 'restaurar', 'restauracao', 'recuperar arquivo', 'arquivo apagado', 'versao anterior', 'excluí sem querer', 'exclui sem querer', 'lixeira'],
};

/** Peso extra para termos muito específicos (evita "e-mail" puxar tudo para Microsoft 365). */
const TERMOS_FORTES = new Set([
  'outlook', 'teams', 'onedrive', 'excel', 'tela azul', 'impressor', 'atola', 'internet', 'wi-fi', 'wifi', 'ramal',
  'active directory', 'senha expirada', 'conta bloqueada', 'acesso negado', 'virus', 'ransomware', 'phishing',
  'backup', 'cliquei no link', 'mouse', 'monitor', 'ponto eletronico', 'relogio de ponto', 'windows update', 'erp', 'etiqueta',
]);

/** Sinais de prioridade: impacto coletivo, bloqueio do trabalho, pressão de prazo, risco de segurança e leveza. */
const SINAIS = {
  impacto: ['todos', 'toda a equipe', 'equipe inteira', 'loja', 'expedicao', 'clientes', 'pedidos', 'movimento', 'producao', 'outros setores', 'diretoria', 'portaria'],
  /** "setor" sozinho é sinal fraco: "pasta do setor" não quer dizer que o setor parou. */
  impactoFraco: ['setor', 'equipe', 'colegas'],
  bloqueio: ['parad', 'parou', 'nao emite', 'fora do ar', 'cai ', 'caindo', 'bloque', 'nao consigo', 'em branco', 'tela azul', 'sem comunicacao', 'perdi trabalho', 'nao funciona', 'nao abre', 'mudo', 'ninguem me ouve'],
  prazo: ['hoje', 'meio-dia', 'meio dia', 'urgente', 'agora', 'imediat', 'prazo', 'fechamento', 'amanha', 'reuniao daqui', 'o quanto antes'],
  seguranca: ['virus', 'ransomware', 'invad', 'vazamento', 'senha vazada', 'cliquei no link', 'dados de clientes'],
  leve: ['lento', 'lenta', 'quando puder', 'sem pressa', 'duvida', 'gostaria', 'mouse', 'teclado', 'pilha', 'sugestao', 'melhoria', 'demora'],
} as const;

const NEGATIVO = ['absurdo', 'de novo', 'novamente', 'outra vez', 'pela terceira', 'pela segunda', 'pessimo', 'horrivel', 'ninguem resolve', 'cansad', 'frustr', 'inaceitavel', 'perdi', 'ja foi resolvido uma vez', 'voltou a falhar', 'nao aguento', 'irritad'];
const POSITIVO = ['obrigad', 'agradeco', 'parabens', 'otimo atendimento', 'valeu'];
const URGENCIA = ['urgente', 'agora', 'imediat', 'hoje', 'meio-dia', 'meio dia', 'o quanto antes', 'prazo', 'reuniao daqui', 'amanha cedo'];

function casa(texto: string, termo: string): boolean {
  let i = texto.indexOf(termo);
  while (i !== -1) {
    if (i === 0 || !/[a-z0-9]/.test(texto[i - 1])) return true;
    i = texto.indexOf(termo, i + 1);
  }
  return false;
}

const NEGACOES = ['nao e ', 'nao esta ', 'nao ficou ', 'nao parece ', 'sem ser ', 'nada de ', 'nao '];
/** Termo negado logo antes ("não é urgente") não conta como sinal. */
function negado(texto: string, termo: string): boolean {
  let i = texto.indexOf(termo);
  while (i !== -1) {
    const antes = texto.slice(Math.max(0, i - 16), i);
    if (NEGACOES.some((n) => antes.endsWith(n) || antes.includes(` ${n}`))) return true;
    i = texto.indexOf(termo, i + 1);
  }
  return false;
}
function achados(texto: string, termos: readonly string[]): string[] {
  return termos.filter((t) => {
    const termo = normalizarTexto(t);
    return casa(texto, termo) && !negado(texto, termo);
  });
}

const aspas = (lista: string[]) => lista.slice(0, 3).map((t) => `“${t.trim()}”`).join(', ');

export type Confianca = 'alta' | 'media' | 'baixa';

export interface ResultadoTriagem {
  categoria: Categoria;
  prioridade: Prioridade;
  sentimento: Sentimento;
  urgencia: Urgencia;
  confianca: Confianca;
  /** Frases curtas explicando cada sugestão. */
  motivos: string[];
  /** Pontuação de prioridade (soma dos sinais), útil para depurar regras. */
  pontos: number;
}

/** Sugere categoria/prioridade e detecta sentimento/urgência a partir do texto do chamado. */
export function triar(entrada: { titulo: string; descricao?: string }): ResultadoTriagem {
  const titulo = normalizarTexto(entrada.titulo);
  const texto = normalizarTexto(`${entrada.titulo} ${entrada.descricao ?? ''}`);
  const motivos: string[] = [];

  // Categoria: termos no título valem o dobro.
  let melhor: { categoria: Categoria; pontos: number; termos: string[] } = { categoria: 'Outro', pontos: 0, termos: [] };
  let segundo = 0;
  for (const categoria of CATEGORIAS) {
    if (categoria === 'Outro') continue;
    const termos = achados(texto, TERMOS_CATEGORIA[categoria]);
    const pontos = termos.reduce(
      (s, t) => s + (TERMOS_FORTES.has(t) ? 2 : 1) * (casa(titulo, normalizarTexto(t)) ? 2 : 1),
      0,
    );
    if (pontos > melhor.pontos) {
      segundo = melhor.pontos;
      melhor = { categoria, pontos, termos };
    } else if (pontos > segundo) {
      segundo = pontos;
    }
  }
  const confianca: Confianca =
    melhor.pontos === 0 ? 'baixa' : melhor.pontos >= 4 && melhor.pontos >= segundo * 2 ? 'alta' : 'media';
  motivos.push(
    melhor.pontos > 0
      ? `Categoria ${melhor.categoria}: o texto cita ${aspas(melhor.termos)}.`
      : 'Categoria Outro: nenhum termo conhecido no texto — vale revisar.',
  );

  // Prioridade por sinais.
  const impactoForte = achados(texto, SINAIS.impacto);
  const impactoFraco = achados(texto, SINAIS.impactoFraco);
  const impacto = [...impactoForte, ...impactoFraco];
  const bloqueio = achados(texto, SINAIS.bloqueio);
  const prazo = achados(texto, SINAIS.prazo);
  const seguranca = achados(texto, SINAIS.seguranca);
  const leve = achados(texto, SINAIS.leve);
  const pontos =
    (impactoForte.length ? 2 : impactoFraco.length ? 1 : 0) +
    (bloqueio.length ? 2 : 0) +
    Math.min(2, prazo.length) +
    (seguranca.length ? 3 : 0) -
    (leve.length ? 2 : 0);
  const prioridade: Prioridade = pontos >= 5 ? 'critica' : pontos >= 3 ? 'alta' : pontos <= -1 ? 'baixa' : 'media';
  const razoes: string[] = [];
  if (impacto.length) razoes.push(`afeta mais gente (${aspas(impacto)})`);
  if (bloqueio.length) razoes.push(`trabalho bloqueado (${aspas(bloqueio)})`);
  if (prazo.length) razoes.push(`prazo próximo (${aspas(prazo)})`);
  if (seguranca.length) razoes.push(`risco de segurança (${aspas(seguranca)})`);
  if (leve.length) razoes.push(`sinais de baixo impacto (${aspas(leve)})`);
  motivos.push(
    `Prioridade ${ROTULO_PRIORIDADE[prioridade]}: ${razoes.length ? razoes.join('; ') : 'sem sinais fortes de impacto ou prazo'}.`,
  );

  const neg = achados(texto, NEGATIVO);
  const pos = achados(texto, POSITIVO);
  const exclamacoes = (entrada.descricao ?? '').includes('!!');
  const sentimento: Sentimento = neg.length || exclamacoes ? 'negativo' : pos.length ? 'positivo' : 'neutro';
  if (sentimento === 'negativo')
    motivos.push(`Sentimento negativo: ${neg.length ? aspas(neg) : 'pontuação exaltada (“!!”)'} — responda com cuidado.`);
  else if (sentimento === 'positivo') motivos.push(`Sentimento positivo: ${aspas(pos)}.`);

  const urg = achados(texto, URGENCIA);
  const urgencia: Urgencia = urg.length || seguranca.length ? 'alta' : leve.length && !bloqueio.length ? 'baixa' : 'normal';
  if (urgencia === 'alta') motivos.push(`Urgência alta: ${aspas([...urg, ...seguranca])}.`);

  return { categoria: melhor.categoria, prioridade, sentimento, urgencia, confianca, motivos, pontos };
}

/** Registro salvo no chamado: o que foi sugerido e se a pessoa manteve. */
export function registrarTriagem(
  sugestao: ResultadoTriagem,
  escolhido: { categoria: Categoria; prioridade: Prioridade },
): RegistroTriagem {
  return {
    categoria: sugestao.categoria,
    prioridade: sugestao.prioridade,
    sentimento: sugestao.sentimento,
    urgencia: sugestao.urgencia,
    motivos: sugestao.motivos,
    categoriaAceita: sugestao.categoria === escolhido.categoria,
    prioridadeAceita: sugestao.prioridade === escolhido.prioridade,
  };
}

export interface Acuracia {
  total: number;
  categoria: { acertos: number; percentual: number | null };
  prioridade: { acertos: number; percentual: number | null };
  /** Prioridade sugerida a no máximo um nível da real (ex.: alta x crítica). */
  prioridadeUmNivel: { acertos: number; percentual: number | null };
  erros: { codigo: string; titulo: string; campo: 'categoria' | 'prioridade'; esperado: string; sugerido: string }[];
}

const pct = (a: number, t: number) => (t ? (a / t) * 100 : null);

/**
 * Mede a triagem contra chamados já classificados por pessoas (o "gabarito" é a
 * categoria/prioridade atual de cada chamado). Use dados que não serviram para
 * escrever as regras, senão a métrica fica otimista.
 */
export function medirAcuracia(chamados: Pick<Chamado, 'codigo' | 'titulo' | 'descricao' | 'categoria' | 'prioridade'>[]): Acuracia {
  let cat = 0;
  let pri = 0;
  let umNivel = 0;
  const erros: Acuracia['erros'] = [];
  for (const c of chamados) {
    const t = triar(c);
    if (t.categoria === c.categoria) cat += 1;
    else erros.push({ codigo: c.codigo, titulo: c.titulo, campo: 'categoria', esperado: c.categoria, sugerido: t.categoria });
    if (t.prioridade === c.prioridade) pri += 1;
    else erros.push({ codigo: c.codigo, titulo: c.titulo, campo: 'prioridade', esperado: ROTULO_PRIORIDADE[c.prioridade], sugerido: ROTULO_PRIORIDADE[t.prioridade] });
    if (Math.abs(PRIORIDADES.indexOf(t.prioridade) - PRIORIDADES.indexOf(c.prioridade)) <= 1) umNivel += 1;
  }
  const total = chamados.length;
  return {
    total,
    categoria: { acertos: cat, percentual: pct(cat, total) },
    prioridade: { acertos: pri, percentual: pct(pri, total) },
    prioridadeUmNivel: { acertos: umNivel, percentual: pct(umNivel, total) },
    erros,
  };
}

export interface AceitacaoTriagem {
  avaliados: number;
  categoriaMantida: number;
  prioridadeMantida: number;
  percentualCategoria: number | null;
  percentualPrioridade: number | null;
}

/** Em uso real: quantas sugestões as pessoas mantiveram ao abrir o chamado. */
export function aceitacaoTriagem(chamados: Pick<Chamado, 'triagem'>[]): AceitacaoTriagem {
  const com = chamados.filter((c) => c.triagem);
  const cat = com.filter((c) => c.triagem!.categoriaAceita).length;
  const pri = com.filter((c) => c.triagem!.prioridadeAceita).length;
  return {
    avaliados: com.length,
    categoriaMantida: cat,
    prioridadeMantida: pri,
    percentualCategoria: pct(cat, com.length),
    percentualPrioridade: pct(pri, com.length),
  };
}

export const ROTULO_SENTIMENTO: Record<Sentimento, string> = {
  negativo: 'Tom negativo',
  neutro: 'Tom neutro',
  positivo: 'Tom positivo',
};

export const ROTULO_URGENCIA: Record<Urgencia, string> = {
  alta: 'Urgência alta',
  normal: 'Urgência normal',
  baixa: 'Urgência baixa',
};

/**
 * Em uso real: a sugestão bateu com a classificação final (depois de o técnico
 * revisar)? É a métrica mais honesta, porque o gabarito é a decisão da equipe.
 */
export function acuraciaFinal(chamados: Pick<Chamado, 'triagem' | 'categoria' | 'prioridade'>[]): {
  avaliados: number;
  categoria: number | null;
  prioridade: number | null;
} {
  const com = chamados.filter((c) => c.triagem);
  return {
    avaliados: com.length,
    categoria: pct(com.filter((c) => c.triagem!.categoria === c.categoria).length, com.length),
    prioridade: pct(com.filter((c) => c.triagem!.prioridade === c.prioridade).length, com.length),
  };
}
