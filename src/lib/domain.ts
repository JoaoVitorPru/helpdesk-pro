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
  | 'Outro';

export interface Comentario {
  id: string;
  autor: string;
  papel: 'solicitante' | 'tecnico';
  texto: string;
  criadoEm: string; // ISO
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
  comentarios: Comentario[];
  historico: EventoHistorico[];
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
  return {
    ...chamado,
    status: para,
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

  for (const c of chamados) {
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
    if ((c.status === 'resolvido' || c.status === 'fechado') && c.resolvidoEm) {
      somaResolucao +=
        (new Date(c.resolvidoEm).getTime() - new Date(c.criadoEm).getTime()) / 3_600_000;
      qtdResolucao += 1;
    }
  }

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
  };
}

export interface Filtros {
  busca: string;
  status: Status | 'todos';
  prioridade: Prioridade | 'todas';
  categoria: Categoria | 'todas';
  apenasAtivos: boolean;
}

export function filtrarChamados(chamados: Chamado[], filtros: Filtros): Chamado[] {
  const termo = filtros.busca.trim().toLowerCase();
  return chamados
    .filter((c) => {
      if (filtros.apenasAtivos && (c.status === 'resolvido' || c.status === 'fechado'))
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
