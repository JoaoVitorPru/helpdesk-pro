// Regras de negócio do HelpDesk Pro — puras e testáveis, sem dependência de UI.

export type Prioridade = 'baixa' | 'media' | 'alta' | 'critica';
export type Status = 'aberto' | 'em_atendimento' | 'resolvido' | 'fechado';
export type Categoria =
  | 'Windows'
  | 'Microsoft 365'
  | 'Impressora'
  | 'Rede'
  | 'Active Directory'
  | 'Hardware'
  | 'Segurança'
  | 'Telefonia'
  | 'Sistemas'
  | 'Backup'
  | 'Outro';

export interface Usuario {
  /** Presente apenas no modo Supabase (id do auth.users / perfis). */
  id?: string;
  nome: string;
  papel: 'tecnico' | 'solicitante';
  departamento?: string;
}

/** Imagem anexada. `url` é um dataURL (modo demo) ou a URL pública do Storage (Supabase). */
export interface Anexo {
  id: string;
  nome: string;
  url: string;
}

export interface Comentario {
  id: string;
  autor: string;
  papel: 'solicitante' | 'tecnico';
  texto: string;
  criadoEm: string; // ISO
  anexos?: Anexo[];
}

export interface EventoHistorico {
  id: string;
  descricao: string;
  criadoEm: string;
}

export interface Chamado {
  id: string;
  codigo: string; // ex.: CH-1042
  titulo: string;
  descricao: string;
  categoria: Categoria;
  prioridade: Prioridade;
  status: Status;
  solicitante: string;
  departamento: string;
  tecnico: string | null;
  criadoEm: string;
  atualizadoEm: string;
  resolvidoEm: string | null;
  /** Quantas vezes o chamado saiu de Resolvido/Fechado de volta para um status ativo. */
  reaberturas: number;
  /** Quantas vezes o chamado foi marcado como Resolvido. */
  resolucoes: number;
  comentarios: Comentario[];
  historico: EventoHistorico[];
  /** Imagens anexadas na abertura do chamado. */
  anexos?: Anexo[];
  /** Avaliação do solicitante (1–5) após a resolução; null/ausente = sem avaliação. */
  satisfacao?: number | null;
}

export interface Artigo {
  id: string;
  titulo: string;
  categoria: Categoria;
  palavrasChave: string[];
  /** Passos numerados, um por linha ("1. ...") — linhas sem número são parágrafos. */
  conteudo: string;
}

export const PRIORIDADES: Prioridade[] = ['baixa', 'media', 'alta', 'critica'];
export const STATUS_LIST: Status[] = ['aberto', 'em_atendimento', 'resolvido', 'fechado'];
export const CATEGORIAS: Categoria[] = [
  'Windows',
  'Microsoft 365',
  'Impressora',
  'Rede',
  'Active Directory',
  'Hardware',
  'Segurança',
  'Telefonia',
  'Sistemas',
  'Backup',
  'Outro',
];

export const ROTULO_PRIORIDADE: Record<Prioridade, string> = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
  critica: 'Crítica',
};

export const ROTULO_STATUS: Record<Status, string> = {
  aberto: 'Aberto',
  em_atendimento: 'Em atendimento',
  resolvido: 'Resolvido',
  fechado: 'Fechado',
};

export type Periodo = 'hoje' | 'semana' | 'mes' | 'tudo';
export const PERIODOS: Periodo[] = ['hoje', 'semana', 'mes', 'tudo'];

export const ROTULO_PERIODO: Record<Periodo, string> = {
  hoje: 'Hoje',
  semana: 'Esta semana',
  mes: 'Este mês',
  tudo: 'Tudo',
};

/**
 * Início do período no fuso local:
 * - hoje: 00:00 de hoje
 * - semana: segunda-feira 00:00 da semana atual
 * - mes: dia 1 00:00 do mês atual
 * - tudo: null (sem corte)
 */
export function inicioPeriodo(periodo: Periodo, agora: Date = new Date()): Date | null {
  if (periodo === 'tudo') return null;
  const inicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  if (periodo === 'semana') {
    const diasDesdeSegunda = (inicio.getDay() + 6) % 7;
    inicio.setDate(inicio.getDate() - diasDesdeSegunda);
  } else if (periodo === 'mes') {
    inicio.setDate(1);
  }
  return inicio;
}

/** Mantém só os chamados criados a partir do início do período ('tudo' retorna todos). */
export function filtrarPorPeriodo(
  chamados: Chamado[],
  periodo: Periodo,
  agora: Date = new Date(),
): Chamado[] {
  const inicio = inicioPeriodo(periodo, agora);
  if (!inicio) return chamados;
  const corte = inicio.getTime();
  return chamados.filter((c) => new Date(c.criadoEm).getTime() >= corte);
}

/** Prazo de resolução (SLA) em horas corridas, por prioridade. */
export const SLA_HORAS: Record<Prioridade, number> = {
  critica: 4,
  alta: 8,
  media: 24,
  baixa: 72,
};

export function prazoSla(chamado: Pick<Chamado, 'prioridade' | 'criadoEm'>): Date {
  const inicio = new Date(chamado.criadoEm).getTime();
  return new Date(inicio + SLA_HORAS[chamado.prioridade] * 60 * 60 * 1000);
}

export type EstadoSla = 'dentro' | 'risco' | 'vencido' | 'cumprido' | 'estourado';

/**
 * Estado do SLA:
 * - chamado encerrado: 'cumprido' se resolveu dentro do prazo, senão 'estourado'
 * - chamado ativo: 'vencido' se já passou do prazo, 'risco' se consumiu >= 75%
 *   do prazo, senão 'dentro'
 */
export function estadoSla(chamado: Chamado, agora: Date = new Date()): EstadoSla {
  const prazo = prazoSla(chamado).getTime();
  if (chamado.status === 'resolvido' || chamado.status === 'fechado') {
    const fim = chamado.resolvidoEm ? new Date(chamado.resolvidoEm).getTime() : prazo;
    return fim <= prazo ? 'cumprido' : 'estourado';
  }
  const inicio = new Date(chamado.criadoEm).getTime();
  const total = prazo - inicio;
  const consumido = agora.getTime() - inicio;
  if (consumido >= total) return 'vencido';
  if (consumido / total >= 0.75) return 'risco';
  return 'dentro';
}

export const ROTULO_SLA: Record<EstadoSla, string> = {
  dentro: 'Dentro do SLA',
  risco: 'SLA em risco',
  vencido: 'SLA vencido',
  cumprido: 'SLA cumprido',
  estourado: 'SLA estourado',
};

/** Transições de status permitidas no fluxo de atendimento. */
export const TRANSICOES: Record<Status, Status[]> = {
  aberto: ['em_atendimento', 'fechado'],
  em_atendimento: ['resolvido', 'aberto'],
  resolvido: ['fechado', 'em_atendimento'],
  fechado: ['aberto'],
};

export function transicaoValida(de: Status, para: Status): boolean {
  return TRANSICOES[de].includes(para);
}

/** Aplica uma transição retornando um novo chamado (imutável). Lança se inválida. */
export function aplicarTransicao(
  chamado: Chamado,
  para: Status,
  agora: Date = new Date(),
): Chamado {
  if (!transicaoValida(chamado.status, para)) {
    throw new Error(
      `Transição inválida: ${ROTULO_STATUS[chamado.status]} → ${ROTULO_STATUS[para]}`,
    );
  }
  const iso = agora.toISOString();
  const estavaEncerrado = chamado.status === 'resolvido' || chamado.status === 'fechado';
  const vaiParaAtivo = para === 'aberto' || para === 'em_atendimento';
  return {
    ...chamado,
    status: para,
    // `?? 0` tolera chamados antigos salvos no localStorage antes destes campos existirem.
    resolucoes: (chamado.resolucoes ?? 0) + (para === 'resolvido' ? 1 : 0),
    reaberturas: (chamado.reaberturas ?? 0) + (estavaEncerrado && vaiParaAtivo ? 1 : 0),
    atualizadoEm: iso,
    resolvidoEm:
      para === 'resolvido'
        ? iso
        : para === 'aberto' || para === 'em_atendimento'
          ? null
          : chamado.resolvidoEm,
    historico: [
      ...chamado.historico,
      {
        id: `ev-${agora.getTime()}-${chamado.historico.length}`,
        descricao: `Status alterado de ${ROTULO_STATUS[chamado.status]} para ${ROTULO_STATUS[para]}`,
        criadoEm: iso,
      },
    ],
  };
}

export interface Metricas {
  total: number;
  abertos: number;
  emAtendimento: number;
  resolvidos: number;
  fechados: number;
  ativos: number;
  slaVencidos: number;
  slaEmRisco: number;
  /** Tempo médio de resolução em horas (só chamados resolvidos/fechados). */
  tempoMedioResolucaoHoras: number | null;
  /** % de chamados encerrados dentro do SLA. */
  percentualSlaCumprido: number | null;
  porPrioridade: Record<Prioridade, number>;
  porCategoria: Record<Categoria, number>;
  /** Soma de reaberturas registradas. */
  reaberturas: number;
  /** Soma de resoluções registradas (inclui novas resoluções após reabertura). */
  resolucoes: number;
  /** reaberturas / resolucoes * 100; null se não houve resoluções. */
  taxaReaberturaPercentual: number | null;
  /** Chamados criados por dia da semana (fuso local): índice 0 = segunda … 6 = domingo. */
  porDiaSemana: number[];
  /** Tempo médio de resolução por categoria, da maior média para a menor. */
  tempoMedioPorCategoria: TempoCategoria[];
  /** Média das avaliações de satisfação (1–5); null se ninguém avaliou. */
  satisfacaoMedia: number | null;
  /** Quantidade de chamados avaliados. */
  avaliacoes: number;
}

export interface TempoCategoria {
  categoria: Categoria;
  quantidade: number;
  mediaHoras: number;
}

export const DIAS_SEMANA = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

/** Horas entre abertura e resolução; null se o chamado não está encerrado com resolvidoEm. */
function horasResolucao(c: Chamado): number | null {
  if ((c.status !== 'resolvido' && c.status !== 'fechado') || !c.resolvidoEm) return null;
  return (new Date(c.resolvidoEm).getTime() - new Date(c.criadoEm).getTime()) / 3_600_000;
}

export function calcularMetricas(chamados: Chamado[], agora: Date = new Date()): Metricas {
  const porPrioridade = Object.fromEntries(PRIORIDADES.map((p) => [p, 0])) as Record<
    Prioridade,
    number
  >;
  const porCategoria = Object.fromEntries(CATEGORIAS.map((c) => [c, 0])) as Record<
    Categoria,
    number
  >;
  let abertos = 0;
  let emAtendimento = 0;
  let resolvidos = 0;
  let fechados = 0;
  let slaVencidos = 0;
  let slaEmRisco = 0;
  let somaResolucao = 0;
  let qtdResolucao = 0;
  let slaCumpridos = 0;
  let slaEncerrados = 0;
  let reaberturas = 0;
  let resolucoes = 0;
  const porDiaSemana = [0, 0, 0, 0, 0, 0, 0];
  const tempoCategoria = new Map<Categoria, { soma: number; qtd: number }>();
  const satisfacao = mediaSatisfacao(chamados);

  for (const c of chamados) {
    reaberturas += c.reaberturas ?? 0;
    resolucoes += c.resolucoes ?? 0;
    porDiaSemana[(new Date(c.criadoEm).getDay() + 6) % 7] += 1;
    porPrioridade[c.prioridade] += 1;
    porCategoria[c.categoria] += 1;
    if (c.status === 'aberto') abertos += 1;
    if (c.status === 'em_atendimento') emAtendimento += 1;
    if (c.status === 'resolvido') resolvidos += 1;
    if (c.status === 'fechado') fechados += 1;

    const sla = estadoSla(c, agora);
    if (sla === 'vencido') slaVencidos += 1;
    if (sla === 'risco') slaEmRisco += 1;
    if (sla === 'cumprido' || sla === 'estourado') {
      slaEncerrados += 1;
      if (sla === 'cumprido') slaCumpridos += 1;
    }
    const horas = horasResolucao(c);
    if (horas !== null) {
      somaResolucao += horas;
      qtdResolucao += 1;
      const acc = tempoCategoria.get(c.categoria) ?? { soma: 0, qtd: 0 };
      acc.soma += horas;
      acc.qtd += 1;
      tempoCategoria.set(c.categoria, acc);
    }
  }

  const tempoMedioPorCategoria: TempoCategoria[] = [...tempoCategoria.entries()]
    .map(([categoria, { soma, qtd }]) => ({ categoria, quantidade: qtd, mediaHoras: soma / qtd }))
    .sort((a, b) => b.mediaHoras - a.mediaHoras);

  return {
    total: chamados.length,
    abertos,
    emAtendimento,
    resolvidos,
    fechados,
    ativos: abertos + emAtendimento,
    slaVencidos,
    slaEmRisco,
    tempoMedioResolucaoHoras: qtdResolucao ? somaResolucao / qtdResolucao : null,
    percentualSlaCumprido: slaEncerrados ? (slaCumpridos / slaEncerrados) * 100 : null,
    porPrioridade,
    porCategoria,
    reaberturas,
    resolucoes,
    taxaReaberturaPercentual: resolucoes ? (reaberturas / resolucoes) * 100 : null,
    porDiaSemana,
    tempoMedioPorCategoria,
    satisfacaoMedia: satisfacao.media,
    avaliacoes: satisfacao.avaliacoes,
  };
}

export interface RankingTecnico {
  tecnico: string;
  resolvidos: number;
  tempoMedioHoras: number;
}

/**
 * Ranking de técnicos pelos chamados resolvidos/fechados cuja resolução (resolvidoEm)
 * caiu dentro do período ('tudo' = sem corte). Ordena por resolvidos (desc) e, no
 * empate, pelo menor tempo médio de resolução. Técnicos sem resoluções não aparecem.
 */
export function rankingTecnicos(
  chamados: Chamado[],
  periodo: Periodo,
  agora: Date = new Date(),
): RankingTecnico[] {
  const inicio = inicioPeriodo(periodo, agora);
  const corte = inicio ? inicio.getTime() : null;
  const porTecnico = new Map<string, { soma: number; qtd: number }>();
  for (const c of chamados) {
    if (!c.tecnico) continue;
    const horas = horasResolucao(c);
    if (horas === null) continue;
    if (corte !== null && new Date(c.resolvidoEm!).getTime() < corte) continue;
    const acc = porTecnico.get(c.tecnico) ?? { soma: 0, qtd: 0 };
    acc.soma += horas;
    acc.qtd += 1;
    porTecnico.set(c.tecnico, acc);
  }
  return [...porTecnico.entries()]
    .map(([tecnico, { soma, qtd }]) => ({ tecnico, resolvidos: qtd, tempoMedioHoras: soma / qtd }))
    .sort((a, b) => b.resolvidos - a.resolvidos || a.tempoMedioHoras - b.tempoMedioHoras);
}

export interface Filtros {
  busca: string;
  status: Status | 'todos';
  prioridade: Prioridade | 'todas';
  categoria: Categoria | 'todas';
  apenasAtivos: boolean;
  /** Só chamados sem técnico atribuído. */
  semTecnico?: boolean;
  /** Só prioridade alta ou crítica. */
  urgentes?: boolean;
  /** Só chamados em que a pessoa é o técnico responsável ou o solicitante. */
  responsavel?: string;
}

export const FILTROS_VAZIOS: Filtros = {
  busca: '',
  status: 'todos',
  prioridade: 'todas',
  categoria: 'todas',
  apenasAtivos: false,
  semTecnico: false,
  urgentes: false,
  responsavel: '',
};

export function filtrarChamados(chamados: Chamado[], filtros: Filtros): Chamado[] {
  const termo = filtros.busca.trim().toLowerCase();
  return chamados
    .filter((c) => {
      if (filtros.apenasAtivos && (c.status === 'resolvido' || c.status === 'fechado'))
        return false;
      if (filtros.semTecnico && c.tecnico) return false;
      if (filtros.urgentes && c.prioridade !== 'alta' && c.prioridade !== 'critica') return false;
      if (filtros.responsavel && c.tecnico !== filtros.responsavel && c.solicitante !== filtros.responsavel)
        return false;
      if (filtros.status !== 'todos' && c.status !== filtros.status) return false;
      if (filtros.prioridade !== 'todas' && c.prioridade !== filtros.prioridade) return false;
      if (filtros.categoria !== 'todas' && c.categoria !== filtros.categoria) return false;
      if (termo) {
        const alvo =
          `${c.codigo} ${c.titulo} ${c.descricao} ${c.solicitante} ${c.tecnico ?? ''}`.toLowerCase();
        if (!alvo.includes(termo)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const peso: Record<Prioridade, number> = { critica: 0, alta: 1, media: 2, baixa: 3 };
      const ativoA = a.status === 'aberto' || a.status === 'em_atendimento' ? 0 : 1;
      const ativoB = b.status === 'aberto' || b.status === 'em_atendimento' ? 0 : 1;
      if (ativoA !== ativoB) return ativoA - ativoB;
      if (peso[a.prioridade] !== peso[b.prioridade])
        return peso[a.prioridade] - peso[b.prioridade];
      return new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime();
    });
}

export function formatarDuracao(horas: number): string {
  if (horas < 1) return `${Math.max(1, Math.round(horas * 60))} min`;
  if (horas < 48) return `${horas.toFixed(1).replace('.', ',')} h`;
  return `${(horas / 24).toFixed(1).replace('.', ',')} dias`;
}

export function tempoRestanteSla(chamado: Chamado, agora: Date = new Date()): string {
  const prazo = prazoSla(chamado).getTime();
  const diffHoras = (prazo - agora.getTime()) / 3_600_000;
  if (chamado.status === 'resolvido' || chamado.status === 'fechado') {
    return estadoSla(chamado, agora) === 'cumprido' ? 'Resolvido no prazo' : 'Resolvido fora do prazo';
  }
  if (diffHoras < 0) return `Vencido há ${formatarDuracao(-diffHoras)}`;
  return `Vence em ${formatarDuracao(diffHoras)}`;
}

/** Chamados de dados antigos (localStorage) ganham os campos novos com valores padrão. */
export function normalizarChamado(c: Chamado): Chamado {
  const encerrado = c.status === 'resolvido' || c.status === 'fechado';
  const nota = c.satisfacao;
  return {
    ...c,
    reaberturas: c.reaberturas ?? 0,
    resolucoes: c.resolucoes ?? (encerrado ? 1 : 0),
    comentarios: (c.comentarios ?? []).map((cm) => ({ ...cm, anexos: cm.anexos ?? [] })),
    historico: c.historico ?? [],
    anexos: c.anexos ?? [],
    satisfacao: typeof nota === 'number' && nota >= 1 && nota <= 5 ? Math.round(nota) : null,
  };
}

// ---------------------------------------------------------------------------
// Satisfação
// ---------------------------------------------------------------------------

export const ROTULO_NOTA = ['', 'Muito ruim', 'Ruim', 'Regular', 'Bom', 'Excelente'];

export function mediaSatisfacao(chamados: Chamado[]): { media: number | null; avaliacoes: number } {
  let soma = 0;
  let qtd = 0;
  for (const c of chamados) {
    const nota = c.satisfacao;
    if (typeof nota === 'number' && nota >= 1 && nota <= 5) {
      soma += nota;
      qtd += 1;
    }
  }
  return { media: qtd ? soma / qtd : null, avaliacoes: qtd };
}

/** Só o solicitante do chamado pode avaliar, e só depois de resolvido/fechado. */
export function podeAvaliar(chamado: Chamado, nomeUsuario: string): boolean {
  return (
    (chamado.status === 'resolvido' || chamado.status === 'fechado') &&
    chamado.solicitante === nomeUsuario
  );
}

/** Registra a nota (inteiro de 1 a 5) retornando um novo chamado; lança se inválida. */
export function avaliarChamado(chamado: Chamado, nota: number, agora: Date = new Date()): Chamado {
  if (!Number.isInteger(nota) || nota < 1 || nota > 5) {
    throw new Error('A nota deve ser um número inteiro de 1 a 5.');
  }
  if (chamado.status !== 'resolvido' && chamado.status !== 'fechado') {
    throw new Error('Só é possível avaliar chamados resolvidos ou fechados.');
  }
  const iso = agora.toISOString();
  return {
    ...chamado,
    satisfacao: nota,
    atualizadoEm: iso,
    historico: [
      ...chamado.historico,
      {
        id: `ev-${agora.getTime()}-${chamado.historico.length}`,
        descricao: `Atendimento avaliado pelo solicitante: ${nota} de 5 (${ROTULO_NOTA[nota]})`,
        criadoEm: iso,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// SLA — progresso consumido
// ---------------------------------------------------------------------------

/**
 * Fração do prazo de SLA consumida (0 a 1+). Para chamados encerrados congela no
 * momento da resolução; valores acima de 1 indicam prazo estourado.
 */
export function progressoSla(chamado: Chamado, agora: Date = new Date()): number {
  const inicio = new Date(chamado.criadoEm).getTime();
  const total = prazoSla(chamado).getTime() - inicio;
  const encerrado = chamado.status === 'resolvido' || chamado.status === 'fechado';
  const fim = encerrado && chamado.resolvidoEm ? new Date(chamado.resolvidoEm).getTime() : agora.getTime();
  return Math.max(0, (fim - inicio) / total);
}

// ---------------------------------------------------------------------------
// Base de conhecimento
// ---------------------------------------------------------------------------

const PALAVRAS_VAZIAS = new Set([
  'para', 'com', 'sem', 'que', 'uma', 'uns', 'umas', 'nao', 'nos', 'nas', 'dos', 'das', 'por',
  'mais', 'muito', 'toda', 'todo', 'todos', 'esta', 'esse', 'essa', 'isso', 'meu', 'minha',
  'desde', 'ainda', 'quando', 'como', 'esta', 'esta', 'fica', 'estou', 'preciso', 'problema',
  'ontem', 'hoje', 'quer', 'tem', 'foi', 'ser', 'ter', 'aos', 'pelo', 'pela', 'ele', 'ela',
]);

/** Minúsculas e sem acentos, para comparar textos em português. */
export function normalizarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function tokens(texto: string): string[] {
  return normalizarTexto(texto)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !PALAVRAS_VAZIAS.has(t));
}

/** Verifica se `chave` aparece no texto começando em limite de palavra. */
function contemPalavra(texto: string, chave: string): boolean {
  let i = texto.indexOf(chave);
  while (i !== -1) {
    if (i === 0 || !/[a-z0-9]/.test(texto[i - 1])) return true;
    i = texto.indexOf(chave, i + 1);
  }
  return false;
}

/** Pontuação de relevância de um artigo para um texto (0 = irrelevante). */
function pontuarArtigo(
  artigo: Artigo,
  texto: string,
  tokensTexto: Set<string>,
  categoria?: Categoria,
): number {
  let pontos = 0;
  for (const chave of artigo.palavrasChave) {
    const k = normalizarTexto(chave);
    if (!k) continue;
    if (contemPalavra(texto, k)) pontos += k.includes(' ') ? 4 : 3;
    else if (tokens(k).some((t) => tokensTexto.has(t))) pontos += 1;
  }
  for (const t of new Set(tokens(artigo.titulo))) {
    if (tokensTexto.has(t)) pontos += 2;
  }
  // Categoria só desempata: sozinha não torna um artigo relevante.
  if (pontos > 0 && categoria && artigo.categoria === categoria) pontos += 1;
  return pontos;
}

/**
 * Sugere até `max` artigos relevantes para o que a pessoa está escrevendo no
 * chamado (título, descrição e categoria), do mais para o menos relevante.
 * Exige um mínimo de evidência (pontuação >= 3) para evitar sugestões aleatórias.
 */
export function sugerirArtigos(
  artigos: Artigo[],
  entrada: { titulo: string; descricao?: string; categoria?: Categoria },
  max = 3,
): Artigo[] {
  const texto = normalizarTexto(`${entrada.titulo} ${entrada.descricao ?? ''}`);
  const tokensTexto = new Set(tokens(texto));
  if (tokensTexto.size === 0) return [];
  return artigos
    .map((artigo) => ({ artigo, pontos: pontuarArtigo(artigo, texto, tokensTexto, entrada.categoria) }))
    .filter((r) => r.pontos >= 3)
    .sort((a, b) => b.pontos - a.pontos || a.artigo.titulo.localeCompare(b.artigo.titulo, 'pt-BR'))
    .slice(0, max)
    .map((r) => r.artigo);
}

/** Busca textual (título, palavras-chave, conteúdo) com filtro de categoria opcional. */
export function buscarArtigos(
  artigos: Artigo[],
  termo: string,
  categoria: Categoria | 'todas' = 'todas',
): Artigo[] {
  const t = normalizarTexto(termo.trim());
  return artigos.filter((a) => {
    if (categoria !== 'todas' && a.categoria !== categoria) return false;
    if (!t) return true;
    const alvo = normalizarTexto(`${a.titulo} ${a.palavrasChave.join(' ')} ${a.conteudo}`);
    return t.split(/\s+/).every((parte) => alvo.includes(parte));
  });
}

export type ResultadoBusca =
  | { tipo: 'chamado'; id: string; titulo: string; detalhe: string }
  | { tipo: 'artigo'; id: string; titulo: string; detalhe: string };

/** Busca global (Ctrl+K): chamados por código/título e artigos por título/palavras-chave. */
export function buscaGlobal(
  chamados: Chamado[],
  artigos: Artigo[],
  termo: string,
  max = 8,
): ResultadoBusca[] {
  const t = normalizarTexto(termo.trim());
  if (!t) return [];
  const doChamado = chamados
    .filter((c) => normalizarTexto(`${c.codigo} ${c.titulo}`).includes(t))
    .sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime())
    .map<ResultadoBusca>((c) => ({
      tipo: 'chamado',
      id: c.id,
      titulo: `${c.codigo} · ${c.titulo}`,
      detalhe: `${ROTULO_STATUS[c.status]} · ${c.solicitante}`,
    }));
  const doArtigo = artigos
    .filter((a) => normalizarTexto(`${a.titulo} ${a.palavrasChave.join(' ')}`).includes(t))
    .map<ResultadoBusca>((a) => ({
      tipo: 'artigo',
      id: a.id,
      titulo: a.titulo,
      detalhe: `Base de conhecimento · ${a.categoria}`,
    }));
  return [...doChamado.slice(0, Math.ceil(max / 2) + 2), ...doArtigo].slice(0, max);
}

export type BlocoArtigo =
  | { tipo: 'passo'; texto: string }
  | { tipo: 'texto'; texto: string }
  | { tipo: 'secao'; rotulo: string; texto: string };

const ROTULOS_SECAO = ['Sintomas', 'Causa provável', 'Quando escalar'];

/** Separa o conteúdo do artigo em seções (Sintomas/Causa/Quando escalar), passos e parágrafos. */
export function parsearConteudo(conteudo: string): BlocoArtigo[] {
  return conteudo
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l): BlocoArtigo => {
      const m = /^\d+[.)]\s*(.*)$/.exec(l);
      if (m) return { tipo: 'passo', texto: m[1] };
      const secao = ROTULOS_SECAO.find((r) => l.startsWith(`${r}:`));
      if (secao) return { tipo: 'secao', rotulo: secao, texto: l.slice(secao.length + 1).trim() };
      return { tipo: 'texto', texto: l };
    });
}

// ---------------------------------------------------------------------------
// Anexos
// ---------------------------------------------------------------------------

export const LIMITE_ANEXO_BYTES = 5 * 1024 * 1024;

/** Valida um arquivo candidato a anexo: só imagens, até 5 MB. Retorna a mensagem de erro ou null. */
export function validarImagem(arquivo: { type: string; size: number; name?: string }): string | null {
  if (!arquivo.type.startsWith('image/')) {
    return `“${arquivo.name ?? 'Arquivo'}” não é uma imagem. Anexe apenas imagens (PNG, JPG, WebP…).`;
  }
  if (arquivo.size > LIMITE_ANEXO_BYTES) {
    return `“${arquivo.name ?? 'Imagem'}” passa de 5 MB. Escolha uma imagem menor.`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Exportação CSV
// ---------------------------------------------------------------------------

export type CelulaCsv = string | number | null | undefined;

function escaparCelula(valor: CelulaCsv, separador: string): string {
  if (valor === null || valor === undefined) return '';
  let texto = String(valor);
  // Evita "injeção de fórmula" ao abrir no Excel/Planilhas (texto começando com = + - @).
  if (typeof valor === 'string' && /^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  if (texto.includes(separador) || /["\n\r]/.test(texto)) {
    return `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

/** Gera CSV (separador ";" por padrão, padrão do Excel em pt-BR; linhas terminam em \r\n). */
export function gerarCsv(linhas: CelulaCsv[][], separador = ';'): string {
  return linhas.map((l) => l.map((c) => escaparCelula(c, separador)).join(separador)).join('\r\n');
}

export function chamadosParaCsv(chamados: Chamado[], agora: Date = new Date()): string {
  const cabecalho = [
    'Código',
    'Título',
    'Categoria',
    'Prioridade',
    'Status',
    'SLA',
    'Solicitante',
    'Departamento',
    'Técnico',
    'Aberto em',
    'Resolvido em',
    'Reaberturas',
    'Satisfação',
  ];
  const linhas = chamados.map((c) => [
    c.codigo,
    c.titulo,
    c.categoria,
    ROTULO_PRIORIDADE[c.prioridade],
    ROTULO_STATUS[c.status],
    ROTULO_SLA[estadoSla(c, agora)],
    c.solicitante,
    c.departamento,
    c.tecnico ?? '',
    c.criadoEm,
    c.resolvidoEm ?? '',
    c.reaberturas ?? 0,
    c.satisfacao ?? '',
  ]);
  return gerarCsv([cabecalho, ...linhas]);
}

const arredondar = (n: number | null, casas = 1): CelulaCsv =>
  n === null ? '' : Number(n.toFixed(casas)).toString().replace('.', ',');

/** Resumo do dashboard em CSV (indicador;valor), incluindo distribuições. */
export function resumoParaCsv(m: Metricas): string {
  const linhas: CelulaCsv[][] = [
    ['Indicador', 'Valor'],
    ['Total de chamados', m.total],
    ['Abertos', m.abertos],
    ['Em atendimento', m.emAtendimento],
    ['Resolvidos', m.resolvidos],
    ['Fechados', m.fechados],
    ['SLA vencido', m.slaVencidos],
    ['SLA em risco', m.slaEmRisco],
    ['Tempo médio de resolução (h)', arredondar(m.tempoMedioResolucaoHoras)],
    ['SLA cumprido (%)', arredondar(m.percentualSlaCumprido)],
    ['Taxa de reabertura (%)', arredondar(m.taxaReaberturaPercentual)],
    ['Satisfação média (1-5)', arredondar(m.satisfacaoMedia, 2)],
    ['Avaliações', m.avaliacoes],
    ...PRIORIDADES.map((p) => [`Prioridade ${ROTULO_PRIORIDADE[p]}`, m.porPrioridade[p]]),
    ...CATEGORIAS.map((c) => [`Categoria ${c}`, m.porCategoria[c]]),
    ...m.tempoMedioPorCategoria.map((t) => [
      `Tempo médio — ${t.categoria} (h)`,
      arredondar(t.mediaHoras),
    ]),
  ];
  return gerarCsv(linhas);
}

// ---------------------------------------------------------------------------
// Filtros salvos
// ---------------------------------------------------------------------------

export interface FiltroSalvo {
  id: string;
  nome: string;
  filtros: Filtros;
  /** Filtros prontos do sistema não podem ser excluídos. */
  pronto?: boolean;
}

/** Os dois filtros prontos; "Meus urgentes" depende de quem está logado. */
export function filtrosProntos(nomeUsuario: string): FiltroSalvo[] {
  return [
    {
      id: 'pronto-meus-urgentes',
      nome: 'Meus urgentes',
      pronto: true,
      filtros: { ...FILTROS_VAZIOS, apenasAtivos: true, urgentes: true, responsavel: nomeUsuario },
    },
    {
      id: 'pronto-sem-tecnico',
      nome: 'Sem técnico',
      pronto: true,
      filtros: { ...FILTROS_VAZIOS, apenasAtivos: true, semTecnico: true },
    },
  ];
}

/** Compara dois conjuntos de filtros (campos ausentes valem o padrão). */
export function filtrosIguais(a: Filtros, b: Filtros): boolean {
  const x = { ...FILTROS_VAZIOS, ...a };
  const y = { ...FILTROS_VAZIOS, ...b };
  return (Object.keys(FILTROS_VAZIOS) as (keyof Filtros)[]).every((k) => x[k] === y[k]);
}
