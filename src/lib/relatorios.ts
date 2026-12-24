// Relatórios personalizáveis: a pessoa escolhe blocos (métricas) e período,
// salva visões com nome e exporta (CSV ou impressão/PDF). Puro.

import { instanteDeParedeSp } from './expediente';
import {
  CATEGORIAS,
  PRIORIDADES,
  ROTULO_PERIODO,
  ROTULO_PRIORIDADE,
  calcularMetricas,
  estadoSla,
  formatarDuracao,
  gerarCsv,
  fimPeriodo,
  inicioPeriodo,
  type CelulaCsv,
  type Chamado,
  type Periodo,
} from './domain';
import { equipeDoChamado, type AtribuicaoEquipe, type Equipe } from './equipes';
import { contratoDoCliente, formatarMinutos, type Apontamento, type Contrato } from './contratos';
import { estadoAprovacao, type Aprovacao } from './aprovacoes';
import type { Conversa } from './chat';

export type BlocoRelatorio =
  | 'resumo'
  | 'sla'
  | 'categorias'
  | 'prioridades'
  | 'tecnicos'
  | 'equipes'
  | 'horas'
  | 'satisfacao'
  | 'aprovacoes'
  | 'chat';

export const BLOCOS: { id: BlocoRelatorio; titulo: string; descricao: string }[] = [
  { id: 'resumo', titulo: 'Resumo', descricao: 'Total, abertos, encerrados e tempo médio' },
  { id: 'sla', titulo: 'SLA', descricao: 'Dentro, em risco, vencidos, cumpridos e estourados' },
  { id: 'categorias', titulo: 'Por categoria', descricao: 'Quantos chamados de cada assunto' },
  { id: 'prioridades', titulo: 'Por prioridade', descricao: 'Baixa, média, alta e crítica' },
  { id: 'tecnicos', titulo: 'Por técnico', descricao: 'Atribuídos e resolvidos por pessoa' },
  { id: 'equipes', titulo: 'Por equipe', descricao: 'Volume, ativos e vencidos por fila' },
  { id: 'horas', titulo: 'Horas por contrato', descricao: 'Tempo apontado contra o contratado' },
  { id: 'satisfacao', titulo: 'Satisfação', descricao: 'Média e distribuição das notas' },
  { id: 'aprovacoes', titulo: 'Aprovações', descricao: 'Pendentes, aprovadas e recusadas' },
  { id: 'chat', titulo: 'Chat ao vivo', descricao: 'Conversas e quantas viraram chamado' },
];

export type PeriodoRelatorio = Periodo | 'personalizado';

export interface VisaoRelatorio {
  id: string;
  nome: string;
  blocos: BlocoRelatorio[];
  periodo: PeriodoRelatorio;
  /** "AAAA-MM-DD", só no período personalizado (inclusive). */
  de?: string;
  ate?: string;
}

export const VISOES_PADRAO: VisaoRelatorio[] = [
  { id: 'vr-gestao-mensal', nome: 'Gestão mensal', blocos: ['resumo', 'sla', 'equipes', 'horas'], periodo: 'mes' },
  { id: 'vr-qualidade', nome: 'Qualidade do atendimento', blocos: ['sla', 'satisfacao', 'tecnicos'], periodo: 'tudo' },
];

export interface DadosRelatorio {
  chamados: Chamado[];
  equipes: Equipe[];
  atribuicoes: AtribuicaoEquipe[];
  contratos: Contrato[];
  apontamentos: Apontamento[];
  aprovacoes: Aprovacao[];
  conversas: Conversa[];
}

export interface SecaoRelatorio {
  id: BlocoRelatorio;
  titulo: string;
  cabecalho: string[];
  linhas: CelulaCsv[][];
  /** Mensagem quando não há dados. */
  vazio?: string;
}

export interface Relatorio {
  titulo: string;
  periodoRotulo: string;
  geradoEm: string;
  secoes: SecaoRelatorio[];
}

function dataLocal(ymd: string, fimDoDia: boolean): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  // Dia no relógio de São Paulo; 2026-02-31 não existe.
  const conferir = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (conferir.getUTCFullYear() !== Number(m[1]) || conferir.getUTCMonth() !== Number(m[2]) - 1 || conferir.getUTCDate() !== Number(m[3])) return null;
  const d = instanteDeParedeSp(Number(m[1]), Number(m[2]), Number(m[3]), fimDoDia ? 23 : 0, fimDoDia ? 59 : 0, fimDoDia ? 59 : 0);
  return fimDoDia ? new Date(d.getTime() + 999) : d;
}

/** Intervalo [inicio, fim] do período (null = sem limite). */
export function intervaloDoPeriodo(v: Pick<VisaoRelatorio, 'periodo' | 'de' | 'ate'>, agora: Date = new Date()): { inicio: Date | null; fim: Date | null } {
  if (v.periodo === 'personalizado') {
    return { inicio: v.de ? dataLocal(v.de, false) : null, fim: v.ate ? dataLocal(v.ate, true) : null };
  }
  const fim = fimPeriodo(v.periodo, agora);
  return { inicio: inicioPeriodo(v.periodo, agora), fim: fim ? new Date(fim.getTime() - 1) : null };
}

export function dentroDoIntervalo(iso: string, intervalo: { inicio: Date | null; fim: Date | null }): boolean {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return false;
  if (intervalo.inicio && t < intervalo.inicio.getTime()) return false;
  if (intervalo.fim && t > intervalo.fim.getTime()) return false;
  return true;
}

const fmtData = (ymd?: string) => (ymd ? ymd.split('-').reverse().join('/') : '…');

export function rotuloPeriodo(v: Pick<VisaoRelatorio, 'periodo' | 'de' | 'ate'>): string {
  if (v.periodo === 'personalizado') return `${fmtData(v.de)} a ${fmtData(v.ate)}`;
  return ROTULO_PERIODO[v.periodo];
}

export function validarVisao(v: Pick<VisaoRelatorio, 'id' | 'nome' | 'blocos' | 'periodo' | 'de' | 'ate'>, existentes: VisaoRelatorio[]): string | null {
  const nome = v.nome.trim();
  if (nome.length < 2) return 'Dê um nome à visão (ex.: “Gestão mensal”).';
  if (existentes.some((x) => x.id !== v.id && x.nome.trim().toLowerCase() === nome.toLowerCase())) return 'Já existe uma visão com esse nome.';
  if (v.blocos.length === 0) return 'Escolha pelo menos um bloco.';
  if (v.periodo === 'personalizado') {
    if (!v.de || !v.ate || !dataLocal(v.de, false) || !dataLocal(v.ate, true)) return 'Informe as duas datas do período.';
    if (v.de > v.ate) return 'A data inicial vem depois da final.';
  }
  return null;
}

const pct = (parte: number, total: number) => (total > 0 ? `${Math.round((parte / total) * 100)}%` : '—');

function secao(id: BlocoRelatorio, d: DadosRelatorio, doPeriodo: Chamado[], intervalo: { inicio: Date | null; fim: Date | null }, agora: Date): SecaoRelatorio {
  const titulo = BLOCOS.find((b) => b.id === id)!.titulo;
  const m = calcularMetricas(doPeriodo, agora);
  switch (id) {
    case 'resumo':
      return {
        id,
        titulo,
        cabecalho: ['Indicador', 'Valor'],
        linhas: [
          ['Chamados no período', m.total],
          ['Abertos', m.abertos],
          ['Em atendimento', m.emAtendimento],
          ['Resolvidos', m.resolvidos],
          ['Fechados', m.fechados],
          ['Tempo médio de resolução', m.tempoMedioResolucaoHoras === null ? '—' : formatarDuracao(m.tempoMedioResolucaoHoras)],
          ['Taxa de reabertura', m.taxaReaberturaPercentual === null ? '—' : `${Math.round(m.taxaReaberturaPercentual)}%`],
        ],
      };
    case 'sla': {
      const cont = { dentro: 0, risco: 0, vencido: 0, cumprido: 0, estourado: 0, sem_resolucao: 0, invalido: 0 };
      for (const c of doPeriodo) cont[estadoSla(c, agora)]++;
      return {
        id,
        titulo,
        cabecalho: ['Situação', 'Chamados'],
        linhas: [
          ['Dentro do prazo (ativos)', cont.dentro],
          ['Em risco (ativos)', cont.risco],
          ['Vencidos (ativos)', cont.vencido],
          ['Encerrados no prazo', cont.cumprido],
          ['Encerrados fora do prazo', cont.estourado],
          ['Fechados sem resolução', cont.sem_resolucao],
          ...(cont.invalido ? [['Data de abertura inválida', cont.invalido] as [string, number]] : []),
          ['SLA cumprido', m.percentualSlaCumprido === null ? '—' : `${Math.round(m.percentualSlaCumprido)}%`],
        ],
      };
    }
    case 'categorias': {
      const linhas = CATEGORIAS.filter((c) => m.porCategoria[c] > 0)
        .sort((a, b) => m.porCategoria[b] - m.porCategoria[a])
        .map((c): CelulaCsv[] => [c, m.porCategoria[c], pct(m.porCategoria[c], m.total)]);
      return { id, titulo, cabecalho: ['Categoria', 'Chamados', '% do total'], linhas, vazio: 'Nenhum chamado no período.' };
    }
    case 'prioridades':
      return {
        id,
        titulo,
        cabecalho: ['Prioridade', 'Chamados', '% do total'],
        linhas: PRIORIDADES.map((p) => [ROTULO_PRIORIDADE[p], m.porPrioridade[p], pct(m.porPrioridade[p], m.total)]),
      };
    case 'tecnicos': {
      const mapa = new Map<string, { atribuidos: number; resolvidos: number }>();
      for (const c of doPeriodo) {
        const nome = c.tecnico ?? 'Sem técnico';
        const t = mapa.get(nome) ?? { atribuidos: 0, resolvidos: 0 };
        t.atribuidos++;
        if (c.status === 'resolvido' || c.status === 'fechado') t.resolvidos++;
        mapa.set(nome, t);
      }
      const linhas = [...mapa.entries()]
        .sort((a, b) => b[1].resolvidos - a[1].resolvidos || b[1].atribuidos - a[1].atribuidos)
        .map(([nome, t]): CelulaCsv[] => [nome, t.atribuidos, t.resolvidos]);
      return { id, titulo, cabecalho: ['Técnico', 'Atribuídos', 'Resolvidos/fechados'], linhas, vazio: 'Nenhum chamado no período.' };
    }
    case 'equipes': {
      const linhas = d.equipes.map((e): CelulaCsv[] => {
        const da = doPeriodo.filter((c) => equipeDoChamado(c, d.equipes, d.atribuicoes)?.id === e.id);
        const ativos = da.filter((c) => c.status === 'aberto' || c.status === 'em_atendimento' || c.status === 'aguardando_solicitante');
        return [e.nome, da.length, ativos.length, ativos.filter((c) => estadoSla(c, agora) === 'vencido').length];
      });
      return { id, titulo, cabecalho: ['Equipe', 'Chamados', 'Ativos', 'Vencidos'], linhas, vazio: 'Nenhuma equipe cadastrada.' };
    }
    case 'horas': {
      const aps = d.apontamentos.filter((a) => dentroDoIntervalo(a.em, intervalo));
      const linhasContrato = d.contratos.map((contrato): CelulaCsv[] => {
        // Casa por id do contrato (renomear não zera); nome só p/ apontamento antigo.
        const min = aps
          .filter((a) => (a.contratoId ? a.contratoId === contrato.id : a.departamento === contrato.cliente && (!contrato.empresaId || !a.empresaId || a.empresaId === contrato.empresaId)))
          .reduce((s, a) => s + (Number.isFinite(a.minutos) ? Math.max(0, a.minutos) : 0), 0);
        return [contrato.cliente, formatarMinutos(min), `${contrato.horasMes} h/mês`, pct(min, contrato.horasMes * 60)];
      });
      const semContrato = [...new Set(aps.filter((a) => !a.contratoId && !contratoDoCliente(d.contratos, a.departamento, a.empresaId)).map((a) => a.departamento))]
        .map((cliente): CelulaCsv[] => {
          const min = aps.filter((a) => !a.contratoId && a.departamento === cliente).reduce((s, a) => s + Math.max(0, a.minutos || 0), 0);
          return [cliente, formatarMinutos(min), 'sem contrato', '—'];
        });
      const linhas = [...linhasContrato, ...semContrato]
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      return {
        id,
        titulo,
        cabecalho: ['Cliente', 'Apontado no período', 'Contratado', '% de 1 mês'],
        linhas,
        vazio: 'Nenhum contrato ou apontamento.',
      };
    }
    case 'satisfacao': {
      const notas = doPeriodo.map((c) => c.satisfacao).filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5);
      const linhas: CelulaCsv[][] = [
        ['Média', m.satisfacaoMedia === null ? '—' : m.satisfacaoMedia.toFixed(1).replace('.', ',')],
        ['Avaliações', notas.length],
        ...[5, 4, 3, 2, 1].map((n): CelulaCsv[] => [`Nota ${n}`, notas.filter((x) => x === n).length]),
      ];
      return { id, titulo, cabecalho: ['Indicador', 'Valor'], linhas };
    }
    case 'aprovacoes': {
      const codigos = new Set(doPeriodo.map((c) => c.codigo));
      const doP = d.aprovacoes.filter((a) => codigos.has(a.chamadoCodigo));
      const cont = { pendente: 0, aprovada: 0, recusada: 0 };
      for (const a of doP) cont[estadoAprovacao(a)]++;
      return {
        id,
        titulo,
        cabecalho: ['Situação', 'Pedidos'],
        linhas: [
          ['Aguardando aprovação', cont.pendente],
          ['Aprovados', cont.aprovada],
          ['Recusados', cont.recusada],
        ],
      };
    }
    case 'chat': {
      const doP = d.conversas.filter((c) => dentroDoIntervalo(c.criadaEm, intervalo));
      return {
        id,
        titulo,
        cabecalho: ['Indicador', 'Valor'],
        linhas: [
          ['Conversas', doP.length],
          ['Aguardando técnico', doP.filter((c) => c.estado === 'aguardando').length],
          ['Encerradas', doP.filter((c) => c.estado === 'encerrada').length],
          ['Viraram chamado', doP.filter((c) => c.chamadoCodigo).length],
          ['Com visitante simulado', doP.filter((c) => c.origem === 'simulada').length],
        ],
      };
    }
  }
}

/** Monta o relatório na ordem dos blocos do catálogo (não na ordem de clique). */
export function montarRelatorio(v: VisaoRelatorio, d: DadosRelatorio, agora: Date = new Date()): Relatorio {
  const intervalo = intervaloDoPeriodo(v, agora);
  const doPeriodo = d.chamados.filter((c) => dentroDoIntervalo(c.criadoEm, intervalo));
  const ordem = BLOCOS.map((b) => b.id).filter((id) => v.blocos.includes(id));
  return {
    titulo: v.nome.trim() || 'Relatório',
    periodoRotulo: rotuloPeriodo(v),
    geradoEm: agora.toISOString(),
    secoes: ordem.map((id) => secao(id, d, doPeriodo, intervalo, agora)),
  };
}

/** CSV com todas as seções, uma após a outra, separadas por linha em branco. */
export function relatorioParaCsv(r: Relatorio): string {
  const linhas: CelulaCsv[][] = [[r.titulo], [`Período: ${r.periodoRotulo}`], [`Gerado em: ${new Date(r.geradoEm).toLocaleString('pt-BR')}`]];
  for (const s of r.secoes) {
    linhas.push([], [s.titulo], s.cabecalho, ...(s.linhas.length ? s.linhas : [[s.vazio ?? 'Sem dados']]));
  }
  return gerarCsv(linhas);
}

export function novaVisaoId(agora: Date = new Date()): string {
  return `vr-${agora.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
