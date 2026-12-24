// Assistente do técnico (onda 3): resumo automático, sugestão de resposta,
// busca aproximada na base e previsões simples.
//
// Honestidade: NÃO é um modelo de IA externo nem um agente autônomo. É
// processamento de texto local e explicável — extração de frases, TF-IDF
// (similaridade de palavras) e médias históricas. Por isso a interface chama
// de "resumo automático" / "sugestão", mostra as fontes e o técnico sempre
// pode corrigir, editar ou ignorar. O método está descrito no README.

import {
  empresaIdDoChamado,
  estadoSla,
  normalizarTexto,
  progressoSla,
  ROTULO_PRIORIDADE,
  ROTULO_STATUS,
  situacaoPrimeiraResposta,
  sugerirArtigos,
  type Artigo,
  type Chamado,
} from './domain';
import { montarRascunhoResposta } from './completude';

const PALAVRAS_VAZIAS = new Set([
  'para', 'com', 'sem', 'que', 'uma', 'uns', 'umas', 'nao', 'nos', 'nas', 'dos', 'das', 'por',
  'mais', 'muito', 'toda', 'todo', 'todos', 'esta', 'esse', 'essa', 'isso', 'meu', 'minha',
  'desde', 'ainda', 'quando', 'como', 'fica', 'estou', 'preciso', 'ontem', 'hoje', 'quer',
  'tem', 'foi', 'ser', 'ter', 'aos', 'pelo', 'pela', 'ele', 'ela', 'voce', 'seu', 'sua',
  'ola', 'oi', 'obrigado', 'obrigada', 'favor', 'chamado', 'problema',
]);

/** Palavras úteis do texto (sem acento, sem palavras vazias), com repetição. */
export function palavrasUteis(texto: string): string[] {
  return normalizarTexto(texto.slice(0, 20000))
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !PALAVRAS_VAZIAS.has(t));
}

function frequencias(palavras: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of palavras) m.set(p, (m.get(p) ?? 0) + 1);
  return m;
}

// ---------------------------------------------------------------------------
// Resumo automático (extrativo: escolhe as frases mais informativas)
// ---------------------------------------------------------------------------

export interface ResumoChamado {
  /** Frases-chave do pedido e das atualizações de quem pediu. */
  pontosChave: string[];
  /** O que o técnico já tentou/fez, frase a frase. */
  tentativas: string[];
  /** Próximo passo sugerido pelo estado atual do chamado. */
  proximoPasso: string;
  /** Como o resumo foi gerado (para a interface rotular sem exagero). */
  metodo: string;
}

function frases(texto: string): string[] {
  return texto
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((f) => f.trim())
    .filter((f) => f.length >= 12);
}

/** Pontua uma frase pela presença das palavras mais frequentes do chamado. */
function pontuarFrase(frase: string, pesos: Map<string, number>): number {
  const palavras = palavrasUteis(frase);
  if (palavras.length === 0) return 0;
  const soma = palavras.reduce((s, p) => s + (pesos.get(p) ?? 0), 0);
  return soma / Math.sqrt(palavras.length);
}

export function resumirChamado(chamado: Chamado, agora: Date = new Date()): ResumoChamado {
  const comentarios = [...chamado.comentarios].sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
  const textoTodo = `${chamado.titulo} ${chamado.descricao} ${comentarios.map((c) => c.texto).join(' ')}`;
  const pesos = frequencias(palavrasUteis(textoTodo));
  // Palavras do título pesam mais: são o assunto do chamado.
  for (const p of palavrasUteis(chamado.titulo)) pesos.set(p, (pesos.get(p) ?? 0) + 2);

  const doSolicitante = [
    ...frases(chamado.descricao),
    ...comentarios.filter((c) => c.papel === 'solicitante').flatMap((c) => frases(c.texto)),
  ];
  const pontosChave = doSolicitante
    .map((frase, i) => ({ frase, i, pontos: pontuarFrase(frase, pesos) }))
    .sort((a, b) => b.pontos - a.pontos || a.i - b.i)
    .slice(0, 3)
    .sort((a, b) => a.i - b.i)
    .map((r) => r.frase);

  const tentativas: string[] = [];
  for (const c of comentarios.filter((x) => x.papel === 'tecnico' && !x.automatico)) {
    // A frase mais informativa do comentário (não a saudação).
    const melhor = frases(c.texto)
      .map((frase) => ({ frase, pontos: pontuarFrase(frase, pesos) }))
      .sort((a, b) => b.pontos - a.pontos)[0]?.frase;
    if (melhor && !tentativas.includes(melhor)) tentativas.push(melhor);
  }

  return {
    pontosChave,
    tentativas: tentativas.slice(-4),
    proximoPasso: proximoPasso(chamado, agora),
    metodo: 'Resumo automático por extração de frases do próprio chamado — confira antes de usar.',
  };
}

function proximoPasso(chamado: Chamado, agora: Date): string {
  const sla = estadoSla(chamado, agora);
  const ultima = [...chamado.comentarios].sort((a, b) => a.criadoEm.localeCompare(b.criadoEm)).at(-1);
  if (chamado.status === 'resolvido' || chamado.status === 'fechado') {
    return chamado.satisfacao
      ? 'Chamado encerrado e avaliado. Nada pendente.'
      : 'Chamado encerrado. Aguardar a avaliação de quem pediu.';
  }
  if (!chamado.tecnico) {
    return sla === 'vencido'
      ? 'Assumir agora: o SLA já venceu e ninguém é responsável ainda.'
      : 'Assumir o chamado e dar a primeira resposta a quem pediu.';
  }
  if (sla === 'vencido') return 'SLA vencido: priorizar a resolução e avisar quem pediu sobre o atraso.';
  if (ultima?.papel === 'solicitante')
    return `Responder ${chamado.solicitante.split(' ')[0]}: a última mensagem é de quem pediu.`;
  const primeira = situacaoPrimeiraResposta(chamado, agora);
  if (!primeira.respondidoEm) return 'Dar a primeira resposta: quem pediu ainda não teve retorno.';
  if (sla === 'risco') return 'SLA em risco: concluir ou atualizar quem pediu antes do prazo.';
  return `Seguir o atendimento (prioridade ${ROTULO_PRIORIDADE[chamado.prioridade]} · ${ROTULO_STATUS[chamado.status].toLowerCase()}) e registrar o andamento.`;
}

/** Resumo de uma conversa (chat), no mesmo método extrativo. */
export function resumirConversa(
  mensagens: { autor: string; texto: string }[],
): { pontosChave: string[]; metodo: string } {
  const pesos = frequencias(palavrasUteis(mensagens.map((m) => m.texto).join(' ')));
  const todas = mensagens.flatMap((m) => frases(m.texto).map((frase) => ({ frase, autor: m.autor })));
  const pontosChave = todas
    .map((r, i) => ({ ...r, i, pontos: pontuarFrase(r.frase, pesos) }))
    .sort((a, b) => b.pontos - a.pontos || a.i - b.i)
    .slice(0, 3)
    .sort((a, b) => a.i - b.i)
    .map((r) => `${r.autor}: ${r.frase}`);
  return {
    pontosChave,
    metodo: 'Resumo automático por extração de frases da conversa — confira antes de usar.',
  };
}

// ---------------------------------------------------------------------------
// Chamados parecidos (TF-IDF + cosseno) e sugestão de resposta com fontes
// ---------------------------------------------------------------------------

export interface ChamadoParecido {
  chamado: Chamado;
  /** Similaridade de palavras, 0 a 1. */
  similaridade: number;
  /** Como foi resolvido (último comentário do técnico), quando houver. */
  solucao: string | null;
}

function vetorTfIdf(documentos: string[][]): Map<string, number>[] {
  const n = documentos.length;
  const df = new Map<string, number>();
  for (const doc of documentos) for (const p of new Set(doc)) df.set(p, (df.get(p) ?? 0) + 1);
  return documentos.map((doc) => {
    const tf = frequencias(doc);
    const v = new Map<string, number>();
    for (const [p, qtd] of tf) v.set(p, (qtd / Math.max(doc.length, 1)) * Math.log(1 + n / (df.get(p) ?? 1)));
    return v;
  });
}

function cosseno(a: Map<string, number>, b: Map<string, number>): number {
  let soma = 0;
  let normaA = 0;
  let normaB = 0;
  for (const v of a.values()) normaA += v * v;
  for (const v of b.values()) normaB += v * v;
  if (normaA === 0 || normaB === 0) return 0;
  for (const [p, v] of a) soma += v * (b.get(p) ?? 0);
  return soma / (Math.sqrt(normaA) * Math.sqrt(normaB));
}

const textoDoChamado = (c: Chamado) => palavrasUteis(`${c.titulo} ${c.descricao} ${c.categoria}`);

/**
 * Chamados já resolvidos parecidos com este, por similaridade de palavras
 * (TF-IDF). Só entram resolvidos/fechados de verdade — é a "memória" do suporte.
 */
export interface OpcoesParecidos {
  /** Empresas que desligaram o assistente (governança): o dado delas não
   *  alimenta resumo/sugestão/parecidos de chamado de outra empresa. */
  empresasSemAssistente?: string[];
}

export function chamadosParecidos(
  chamado: Chamado,
  todos: Chamado[],
  max = 3,
  opcoes: OpcoesParecidos = {},
): ChamadoParecido[] {
  const semAssistente = new Set(opcoes.empresasSemAssistente ?? []);
  const resolvidos = todos.filter(
    (c) =>
      c.id !== chamado.id &&
      (c.status === 'resolvido' || c.status === 'fechado') &&
      !semAssistente.has(empresaIdDoChamado(c)),
  );
  if (resolvidos.length === 0) return [];
  const vetores = vetorTfIdf([textoDoChamado(chamado), ...resolvidos.map(textoDoChamado)]);
  return resolvidos
    .map((c, i) => ({
      chamado: c,
      similaridade: cosseno(vetores[0], vetores[i + 1]),
      // Solução é só comentário PÚBLICO do técnico: nota interna nunca entra
      // (a sugestão cola este texto num rascunho para o solicitante — onda 3
      // da auditoria achou nota interna vazando por aqui).
      solucao:
        [...c.comentarios]
          .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm))
          .filter((x) => x.papel === 'tecnico' && !x.automatico && !x.interna)
          .at(-1)?.texto ?? null,
    }))
    .filter((r) => r.similaridade >= 0.08)
    .sort((a, b) => b.similaridade - a.similaridade)
    .slice(0, max);
}

/**
 * Qualidade medida da memória: para cada chamado resolvido, o parecido nº 1
 * (sem ele mesmo) era da mesma categoria? É o número exibido na interface —
 * medido nos dados atuais, sem promessa.
 */
export const LIMITE_AVALIADOS_PARECIDOS = 120;

/**
 * Qualidade medida da memória: para cada chamado resolvido, o parecido nº 1
 * (sem ele mesmo) era da mesma categoria? Amostra limitada aos resolvidos
 * mais recentes e TF-IDF calculado uma vez — antes era O(n²) com
 * retokenização a cada render (rodada 2: 400 resolvidos = 7,2 s).
 */
export function medirQualidadeParecidos(todos: Chamado[]): { avaliados: number; acertos: number; percentual: number | null } {
  const resolvidos = todos
    .filter((c) => c.status === 'resolvido' || c.status === 'fechado')
    .sort((a, b) => (b.resolvidoEm ?? b.atualizadoEm).localeCompare(a.resolvidoEm ?? a.atualizadoEm))
    .slice(0, LIMITE_AVALIADOS_PARECIDOS);
  if (resolvidos.length < 2) return { avaliados: 0, acertos: 0, percentual: null };
  const vetores = vetorTfIdf(resolvidos.map(textoDoChamado));
  let avaliados = 0;
  let acertos = 0;
  for (let i = 0; i < resolvidos.length; i++) {
    let melhor = -1;
    let melhorSim = 0.08;
    for (let j = 0; j < resolvidos.length; j++) {
      if (j === i) continue;
      const sim = cosseno(vetores[i], vetores[j]);
      if (sim >= melhorSim) { melhorSim = sim; melhor = j; }
    }
    if (melhor < 0) continue;
    avaliados += 1;
    if (resolvidos[melhor].categoria === resolvidos[i].categoria) acertos += 1;
  }
  return { avaliados, acertos, percentual: avaliados ? Math.round((acertos / avaliados) * 100) : null };
}

export interface SugestaoResposta {
  texto: string;
  fontes: { tipo: 'artigo' | 'chamado'; rotulo: string }[];
  confianca: 'alta' | 'media' | 'baixa';
}

/**
 * Rascunho de resposta combinando o melhor artigo da base com a solução de um
 * chamado parecido já resolvido. Sempre editável; as fontes vão junto para o
 * técnico conferir de onde veio cada parte.
 */
export function sugerirResposta(
  chamado: Chamado,
  artigos: Artigo[],
  todos: Chamado[],
  nomeTecnico: string,
  opcoes: OpcoesParecidos = {},
): SugestaoResposta | null {
  const artigo = sugerirArtigos(
    artigos,
    { titulo: chamado.titulo, descricao: chamado.descricao, categoria: chamado.categoria },
    1,
  )[0];
  const parecido = chamadosParecidos(chamado, todos, 1, opcoes)[0];
  if (!artigo && !parecido?.solucao) return null;

  const fontes: SugestaoResposta['fontes'] = [];
  let texto: string;
  if (artigo) {
    texto = montarRascunhoResposta(chamado, artigo, nomeTecnico);
    fontes.push({ tipo: 'artigo', rotulo: `Artigo “${artigo.titulo}”` });
  } else {
    const nome = chamado.solicitante.split(' ')[0];
    texto = `Olá, ${nome}, tudo bem?\n\nSobre o chamado ${chamado.codigo} (“${chamado.titulo}”): vou verificar e já te retorno com o próximo passo.\n\nAbraço,\n${nomeTecnico.trim()}`;
  }
  if (parecido?.solucao) {
    fontes.push({
      tipo: 'chamado',
      rotulo: `${parecido.chamado.codigo} · ${parecido.chamado.titulo} (${Math.round(parecido.similaridade * 100)}% parecido)`,
    });
    // A solução do caso parecido entra antes da despedida, marcada como referência.
    const referencia = `\n\nNum caso parecido (${parecido.chamado.codigo}), a solução foi: ${parecido.solucao}`;
    texto = texto.includes('\n\nAbraço,')
      ? texto.replace('\n\nAbraço,', `${referencia}\n\nAbraço,`)
      : `${texto}${referencia}`;
  }
  const confianca: SugestaoResposta['confianca'] =
    artigo && parecido && parecido.similaridade >= 0.25
      ? 'alta'
      : artigo || (parecido && parecido.similaridade >= 0.2)
        ? 'media'
        : 'baixa';
  return { texto, fontes, confianca };
}

// ---------------------------------------------------------------------------
// Busca aproximada na base (sinônimos + tolerância a erro de digitação)
// ---------------------------------------------------------------------------

const SINONIMOS: Record<string, string[]> = {
  senha: ['login', 'acesso', 'bloqueada', 'expirada', 'credencial'],
  login: ['senha', 'acesso', 'entrar'],
  internet: ['rede', 'wifi', 'conexao', 'vpn'],
  wifi: ['rede', 'internet', 'sem fio'],
  impressora: ['imprimir', 'impressao', 'atolamento', 'toner', 'etiqueta'],
  imprimir: ['impressora', 'impressao'],
  email: ['outlook', 'correio', 'caixa'],
  lento: ['desempenho', 'lentidao', 'travando', 'demora'],
  travando: ['lento', 'congelando', 'travado'],
  tela: ['monitor', 'azul', 'video'],
  som: ['audio', 'microfone', 'headset', 'teams'],
  microfone: ['audio', 'som', 'headset'],
  arquivo: ['pasta', 'onedrive', 'compartilhada', 'permissao'],
  pasta: ['arquivo', 'compartilhada', 'permissao', 'acesso'],
  acesso: ['permissao', 'login', 'senha', 'negado'],
  atualizar: ['update', 'atualizacao', 'windows'],
  computador: ['notebook', 'desktop', 'maquina', 'pc'],
  notebook: ['computador', 'laptop'],
  mouse: ['periferico', 'teclado'],
  telefone: ['ramal', 'telefonia', 'ligacao'],
  ramal: ['telefone', 'telefonia'],
  backup: ['copia', 'restaurar', 'arquivos'],
  virus: ['seguranca', 'antivirus', 'malware', 'phishing'],
};

/** Distância de edição até 1 (uma troca/inserção/remoção) — tolera typo curto. */
export function quaseIgual(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let diferencas = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      diferencas++;
      if (diferencas > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  return diferencas + (a.length - i) + (b.length - j) <= 1;
}

export interface ResultadoBuscaAproximada {
  artigo: Artigo;
  pontos: number;
  /** Por que apareceu (ex.: “sinônimo de internet: rede”). */
  motivos: string[];
}

/**
 * Busca na base entendendo sinônimos e erro de digitação de 1 letra.
 * Resultado exato sempre pontua mais que sinônimo, que pontua mais que typo.
 */
export function buscarArtigosAproximado(
  artigos: Artigo[],
  termo: string,
  max = 12,
): ResultadoBuscaAproximada[] {
  const buscadas = palavrasUteis(termo);
  if (buscadas.length === 0) return [];
  const resultados: ResultadoBuscaAproximada[] = [];
  for (const artigo of artigos) {
    const doTitulo = new Set(palavrasUteis(artigo.titulo));
    const dasChaves = new Set(palavrasUteis(artigo.palavrasChave.join(' ')));
    const doConteudo = new Set(palavrasUteis(artigo.conteudo));
    let pontos = 0;
    const motivos: string[] = [];
    for (const palavra of buscadas) {
      if (doTitulo.has(palavra) || dasChaves.has(palavra)) {
        pontos += 5;
      } else if (doConteudo.has(palavra)) {
        pontos += 2;
      } else {
        const sinonimo = (Object.hasOwn(SINONIMOS, palavra) ? SINONIMOS[palavra] : []).find(
          (s) => doTitulo.has(s) || dasChaves.has(s) || doConteudo.has(s),
        );
        if (sinonimo) {
          pontos += 3;
          motivos.push(`“${palavra}” ≈ ${sinonimo}`);
          continue;
        }
        const typo = [...doTitulo, ...dasChaves].find((p) => p.length >= 5 && quaseIgual(palavra, p));
        if (typo) {
          pontos += 2;
          motivos.push(`você quis dizer “${typo}”?`);
        }
      }
    }
    if (pontos > 0) resultados.push({ artigo, pontos, motivos });
  }
  return resultados
    .sort((a, b) => b.pontos - a.pontos || a.artigo.titulo.localeCompare(b.artigo.titulo, 'pt-BR'))
    .slice(0, max);
}

// ---------------------------------------------------------------------------
// Previsões simples (médias históricas, explicáveis)
// ---------------------------------------------------------------------------

export interface RiscoEstouro {
  chamado: Chamado;
  /** 0–97: estimativa, não certeza. */
  probabilidade: number;
  motivos: string[];
}

/**
 * Quem tende a estourar o SLA: combina quanto do prazo já foi consumido,
 * prioridade, falta de responsável e primeira resposta pendente.
 */
export function preverEstouroSla(chamados: Chamado[], agora: Date = new Date(), max = 5): RiscoEstouro[] {
  const riscos: RiscoEstouro[] = [];
  for (const c of chamados) {
    if (c.status === 'resolvido' || c.status === 'fechado') continue;
    const progresso = progressoSla(c, agora);
    const motivos: string[] = [];
    let probabilidade = Math.min(progresso, 1.2) * 65;
    if (progresso >= 1) motivos.push('prazo já vencido');
    else if (progresso >= 0.75) motivos.push(`${Math.round(progresso * 100)}% do prazo consumido`);
    if (!c.tecnico) {
      probabilidade += 15;
      motivos.push('sem técnico responsável');
    }
    if (c.prioridade === 'critica' || c.prioridade === 'alta') {
      probabilidade += 8;
      motivos.push(`prioridade ${ROTULO_PRIORIDADE[c.prioridade].toLowerCase()}`);
    }
    if (!situacaoPrimeiraResposta(c, agora).respondidoEm) {
      probabilidade += 7;
      motivos.push('sem primeira resposta');
    }
    if (c.reaberturas > 0) {
      probabilidade += 5;
      motivos.push('já foi reaberto');
    }
    probabilidade = Math.round(Math.min(probabilidade, 97));
    if (probabilidade >= 40) riscos.push({ chamado: c, probabilidade, motivos });
  }
  return riscos.sort((a, b) => b.probabilidade - a.probabilidade).slice(0, max);
}

export interface PrevisaoVolume {
  /** Esperado por dia nos próximos dias (média do mesmo dia da semana, 4 semanas). */
  porDia: { data: string; esperado: number }[];
  mediaDiaria: number;
  /** Variação % dos últimos 7 dias contra os 7 anteriores; null sem base. */
  tendenciaPct: number | null;
  base: string;
}

export function preverVolume(chamados: Chamado[], agora: Date = new Date(), dias = 7): PrevisaoVolume {
  const DIA = 86_400_000;
  const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime();
  const porDiaSemana = Array.from({ length: 7 }, () => ({ soma: 0, ocorrencias: 0 }));
  let ultimos7 = 0;
  let anteriores7 = 0;
  let total28 = 0;
  for (const c of chamados) {
    const t = new Date(c.criadoEm).getTime();
    const idadeDias = Math.floor((inicioHoje - t) / DIA);
    if (idadeDias < 0 || idadeDias >= 28) continue;
    total28 += 1;
    const diaSemana = new Date(c.criadoEm).getDay();
    porDiaSemana[diaSemana].soma += 1;
    if (idadeDias < 7) ultimos7 += 1;
    else if (idadeDias < 14) anteriores7 += 1;
  }
  for (let d = 0; d < 28; d++) {
    porDiaSemana[new Date(inicioHoje - d * DIA).getDay()].ocorrencias += 1;
  }
  const mediaDiaria = total28 / 28;
  const porDia = Array.from({ length: dias }, (_, i) => {
    const data = new Date(inicioHoje + i * DIA); // inclui hoje
    const stats = porDiaSemana[data.getDay()];
    const esperado = stats.ocorrencias > 0 && total28 > 0 ? stats.soma / stats.ocorrencias : mediaDiaria;
    const ymd = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
    return { data: ymd, esperado: Math.round(esperado * 10) / 10 };
  });
  return {
    porDia,
    mediaDiaria: Math.round(mediaDiaria * 10) / 10,
    tendenciaPct:
      anteriores7 > 0 ? Math.round(((ultimos7 - anteriores7) / anteriores7) * 100) : null,
    base: 'Média dos últimos 28 dias, por dia da semana. Estimativa simples, não promessa.',
  };
}
