// Regras de negócio do HelpDesk Pro — puras e testáveis, sem dependência de UI.
import {
  EXPEDIENTE_PADRAO,
  ehHorarioUtil,
  instanteDeParedeSp,
  minutosUteisEntre,
  partesSaoPaulo,
  proximoInicioExpediente,
  somarMinutosUteis,
  type Expediente,
} from './expediente';

export type Prioridade = 'baixa' | 'media' | 'alta' | 'critica';
export type Status = 'aberto' | 'em_atendimento' | 'aguardando_solicitante' | 'resolvido' | 'fechado';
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

/** Cargo fino dentro do papel (onda 4). Regras em lib/permissoes.ts. */
export type CargoId = 'admin' | 'tecnico_senior' | 'tecnico' | 'atendente' | 'solicitante' | 'auditor';

export interface Usuario {
  /** Presente apenas no modo Supabase (id do auth.users / perfis). */
  id?: string;
  nome: string;
  papel: 'tecnico' | 'solicitante';
  /** Cargo fino (permissões). Ausente = padrão do papel (técnico/solicitante). */
  cargo?: CargoId;
  departamento?: string;
  /** Empresa do solicitante (multi-empresa). Técnico atende todas: null/ausente. */
  empresaId?: string | null;
  /** Conta real desativada pelo administrador (perfis.ativo=false). */
  ativo?: boolean;
  /** E-mail da conta real (sessão do Supabase Auth). Ausente na demo. */
  email?: string;
  /** Foto de perfil pronta para exibir: URL assinada (conta real) ou dataURL (demo). */
  fotoUrl?: string;
}

/** Tipo de anexo aceito (8.23): imagem, PDF ou log/texto. SVG e executável ficam fora. */
export type TipoAnexo = 'imagem' | 'pdf' | 'texto';

/**
 * Arquivo anexado. `url` é um dataURL (modo demo) ou a URL assinada do
 * Storage privado (conta real). `tipo`/`tamanho` são opcionais: dado
 * antigo (só imagem) não tem nenhum dos dois e continua imagem — ver
 * `tipoDoAnexo`. Na conta real o banco guarda só nome+caminho, então o
 * tipo é derivado da extensão ao ler e o tamanho só aparece logo após o
 * envio (quando se sabe); não se inventa número.
 */
export interface Anexo {
  id: string;
  nome: string;
  url: string;
  tipo?: TipoAnexo;
  /** Tamanho em bytes, quando conhecido. */
  tamanho?: number;
}

export interface Comentario {
  id: string;
  autor: string;
  papel: 'solicitante' | 'tecnico';
  texto: string;
  criadoEm: string; // ISO
  anexos?: Anexo[];
  /** 'email': resposta registrada como e-mail (simulado nos dois modos) ou recebida por e-mail. */
  canal?: 'portal' | 'email';
  /** Comentário gerado por automação/macro de regra (não conta como primeira resposta humana). */
  automatico?: boolean;
  /** Nota interna da equipe: NUNCA aparece para o solicitante (regra em lib/fila.ts). */
  interna?: boolean;
  /** Técnicos mencionados com @ na nota interna (nomes). */
  mencoes?: string[];
}

export interface EventoHistorico {
  id: string;
  descricao: string;
  criadoEm: string;
  /** Quem fez (nome), quando se sabe. Ausente em dado antigo/automação: não se inventa. */
  autor?: string;
  /** Id de quem fez (conta real: historico.autor_id gravado pelo servidor). */
  autorId?: string | null;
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
  /** Id do solicitante na conta real (nome sozinho não identifica). */
  solicitanteId?: string | null;
  departamento: string;
  tecnico: string | null;
  /** Id do técnico na conta real; atribuição é por id, nome é exibição. */
  tecnicoId?: string | null;
  criadoEm: string;
  atualizadoEm: string;
  resolvidoEm: string | null;
  /** Quantas vezes o chamado saiu de Resolvido/Fechado de volta para um status ativo. */
  reaberturas: number;
  /** Quantas vezes o chamado foi marcado como Resolvido. */
  resolucoes: number;
  comentarios: Comentario[];
  historico: EventoHistorico[];
  /** Arquivos anexados na abertura do chamado (imagem, PDF ou log). */
  anexos?: Anexo[];
  /** Avaliação do solicitante (1–5) após a resolução; null/ausente = sem avaliação. */
  satisfacao?: number | null;
  /** Por onde o chamado chegou. Ausente = portal. */
  origem?: OrigemChamado;
  /** E-mail de quem escreveu, quando o chamado nasceu de um e-mail. */
  emailRemetente?: string | null;
  /** Serviço do catálogo (snapshot do nome e dos campos preenchidos). */
  servicoId?: string | null;
  servicoNome?: string | null;
  camposServico?: CampoPreenchido[];
  /** SLA próprio do serviço, em horas; vale o mais exigente entre ele e o da prioridade. */
  slaHoras?: number | null;
  /** Equipamento (ativo) vinculado. */
  ativoId?: string | null;
  /** O que a triagem automática sugeriu na abertura e se alguém corrigiu. */
  triagem?: RegistroTriagem | null;
  /** Empresa dona do chamado (multi-empresa). Ausente nos dados antigos. */
  empresaId?: string | null;
  /** Chamado pai (vínculo pai/filho, onda 1). Null/ausente = chamado comum. */
  paiId?: string | null;
  /** Se foi mesclado (duplicado), id do chamado principal que ficou valendo. */
  mescladoEmId?: string | null;
  /** Seguidores/CC (nomes): acompanham e são avisados das respostas públicas. */
  seguidores?: string[];
  /** Pausas do relógio de SLA (períodos aguardando o solicitante). */
  pausasSla?: PausaSla[];
  /** Tags livres da equipe (ex.: "vip", "recorrente"). */
  tags?: string[];
  /** Valores dos campos personalizados (id do campo → valor). */
  camposPersonalizados?: Record<string, string>;
}

/** Intervalo em que o relógio de resolução ficou parado esperando o solicitante. */
export interface PausaSla {
  inicio: string; // ISO
  /** null = pausa aberta (chamado aguardando agora). */
  fim: string | null;
}

export type OrigemChamado = 'portal' | 'email' | 'catalogo';

/**
 * Empresa de cada pessoa dos dados de exemplo (multi-empresa, onda 3).
 * Fica aqui para `normalizarChamado` carimbar chamados antigos salvos sem
 * empresa; as regras completas estão em lib/empresas.ts.
 */
export const EMPRESA_POR_SOLICITANTE_SEED: Record<string, string> = {
  'Fernanda Rocha': 'emp-vetor',
  'Carlos Mendes': 'emp-vetor',
  'Bruno Teixeira': 'emp-vetor',
  'Renata Alves': 'emp-vetor',
  'Mariana Duarte': 'emp-vetor',
  'Patrícia Lima': 'emp-vitta',
  'Camila Ribeiro': 'emp-vitta',
  'Lucas Ferreira': 'emp-vitta',
  'Felipe Costa': 'emp-vitta',
  'Anderson Silva': 'emp-horizonte',
  'Thiago Barros': 'emp-horizonte',
  'Juliana Prado': 'emp-horizonte',
};

/** Empresa do chamado, com o critério dos dados antigos (empresa do solicitante). */
export function empresaIdDoChamado(c: Pick<Chamado, 'empresaId' | 'solicitante'>): string {
  return c.empresaId || (Object.hasOwn(EMPRESA_POR_SOLICITANTE_SEED, c.solicitante) ? EMPRESA_POR_SOLICITANTE_SEED[c.solicitante] : undefined) || 'emp-vetor';
}

export interface CampoPreenchido {
  rotulo: string;
  valor: string;
}

export type Sentimento = 'negativo' | 'neutro' | 'positivo';
export type Urgencia = 'alta' | 'normal' | 'baixa';

export interface RegistroTriagem {
  categoria: Categoria;
  prioridade: Prioridade;
  sentimento: Sentimento;
  urgencia: Urgencia;
  motivos: string[];
  /** Quem abriu manteve a categoria/prioridade sugeridas? */
  categoriaAceita: boolean;
  prioridadeAceita: boolean;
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
export const STATUS_LIST: Status[] = ['aberto', 'em_atendimento', 'aguardando_solicitante', 'resolvido', 'fechado'];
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
  aguardando_solicitante: 'Aguardando solicitante',
  resolvido: 'Resolvido',
  fechado: 'Fechado',
};

/** Status em que o chamado ainda está na fila ativa (não encerrado). */
export function statusAtivo(status: Status): boolean {
  return status === 'aberto' || status === 'em_atendimento' || status === 'aguardando_solicitante';
}

export type Periodo = 'hoje' | 'semana' | 'mes' | 'tudo';
export const PERIODOS: Periodo[] = ['hoje', 'semana', 'mes', 'tudo'];

export const ROTULO_PERIODO: Record<Periodo, string> = {
  hoje: 'Hoje',
  semana: 'Esta semana',
  mes: 'Este mês',
  tudo: 'Tudo',
};

/**
 * Início do período no relógio de São Paulo (fuso fixo da empresa):
 * - hoje: 00:00 de hoje
 * - semana: segunda-feira 00:00 da semana atual
 * - mes: dia 1 00:00 do mês atual
 * - tudo: null (sem corte)
 */
export function inicioPeriodo(periodo: Periodo, agora: Date = new Date()): Date | null {
  if (periodo === 'tudo') return null;
  const p = partesSaoPaulo(agora);
  if (periodo === 'mes') return instanteDeParedeSp(p.ano, p.mes, 1);
  const diasDesdeSegunda = periodo === 'semana' ? (p.diaSemana + 6) % 7 : 0;
  const base = new Date(Date.UTC(p.ano, p.mes - 1, p.dia - diasDesdeSegunda));
  return instanteDeParedeSp(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate());
}

/** Mantém só os chamados criados a partir do início do período ('tudo' retorna todos). */
/** Fim (exclusivo) do período: criado no futuro não entra em hoje/semana/mês. */
export function fimPeriodo(periodo: Periodo, agora: Date = new Date()): Date | null {
  const inicio = inicioPeriodo(periodo, agora);
  if (!inicio) return null;
  const p = partesSaoPaulo(inicio);
  if (periodo === 'mes') return instanteDeParedeSp(p.ano, p.mes + 1, 1);
  const base = new Date(Date.UTC(p.ano, p.mes - 1, p.dia + (periodo === 'semana' ? 7 : 1)));
  return instanteDeParedeSp(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate());
}

export function filtrarPorPeriodo(
  chamados: Chamado[],
  periodo: Periodo,
  agora: Date = new Date(),
): Chamado[] {
  const inicio = inicioPeriodo(periodo, agora);
  const fim = fimPeriodo(periodo, agora);
  if (!inicio || !fim) return chamados;
  return chamados.filter((c) => {
    const t = new Date(c.criadoEm).getTime();
    return Number.isFinite(t) && t >= inicio.getTime() && t < fim.getTime();
  });
}

/** Data ISO válida de verdade (rejeita NaN e datas impossíveis já normalizadas). */
export function dataIsoValida(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !valor) return false;
  // Date.parse normaliza 2026-02-31 para março; conferir o calendário na mão.
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:[Zz]|[+-]\d{2}:?\d{2})?)?$/.exec(valor);
  if (!m) return false;
  // Faixa de sanidade: ano 9999/0001 envenena SLA, métricas e ordenação.
  const ano = Number(m[1]);
  if (ano < 2000 || ano > 2100) return false;
  if (!dataCalendarioValida(`${m[1]}-${m[2]}-${m[3]}`)) return false;
  if (m[4] !== undefined && (Number(m[4]) > 23 || Number(m[5]) > 59 || Number(m[6] ?? 0) > 60)) return false;
  return Number.isFinite(Date.parse(valor));
}

/** AAAA-MM-DD que existe no calendário (2026-02-31 não existe). */
export function dataCalendarioValida(valor: unknown): valor is string {
  if (typeof valor !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

/** Prazo de resolução (SLA) em horas, por prioridade. */
export const SLA_HORAS: Record<Prioridade, number> = {
  critica: 4,
  alta: 8,
  media: 24,
  baixa: 72,
};

/**
 * Como o relógio do SLA de resolução corre:
 * - 'corrido': 24×7 (padrão — suporte que atende a qualquer hora);
 * - 'comercial': só dentro do expediente; pausa à noite, no fim de semana e nos feriados.
 */
export type ModoSla = 'corrido' | 'comercial';

export interface PoliticaSla {
  modo: ModoSla;
  expediente: Expediente;
  /** Meta de resolução própria por empresa (horas por prioridade). Ausente = meta geral. */
  slaPorEmpresa?: SlaEmpresa[];
}

/** SLA próprio de uma empresa: só as prioridades informadas mudam. */
export interface SlaEmpresa {
  empresaId: string;
  horas: Partial<Record<Prioridade, number>>;
}

export const POLITICA_SLA_PADRAO: PoliticaSla = { modo: 'corrido', expediente: EXPEDIENTE_PADRAO };

let politicaAtual: PoliticaSla = POLITICA_SLA_PADRAO;

/** Define a política usada quando as funções de SLA não recebem uma explicitamente. */
export function definirPoliticaSla(politica: PoliticaSla): void {
  politicaAtual = politica;
}

export function politicaSlaAtual(): PoliticaSla {
  return politicaAtual;
}

type ChamadoSla = Pick<Chamado, 'prioridade' | 'criadoEm'> & {
  slaHoras?: number | null;
  empresaId?: string | null;
  solicitante?: string;
  pausasSla?: PausaSla[];
  status?: Status;
};

/**
 * Horas de SLA do chamado: meta da empresa (se configurada para a prioridade)
 * ou a geral, e vale o mais exigente entre ela e o SLA do serviço.
 */
export function horasSla(chamado: ChamadoSla, politica: PoliticaSla = politicaAtual): number {
  const empresaId = chamado.solicitante !== undefined
    ? empresaIdDoChamado({ empresaId: chamado.empresaId, solicitante: chamado.solicitante })
    : chamado.empresaId;
  const daEmpresa = empresaId
    ? politica.slaPorEmpresa?.find((e) => e.empresaId === empresaId)?.horas[chamado.prioridade]
    : undefined;
  const base = typeof daEmpresa === 'number' && Number.isFinite(daEmpresa) && daEmpresa >= 1
    ? Math.min(daEmpresa, 720)
    : SLA_HORAS[chamado.prioridade];
  const servico = chamado.slaHoras;
  return typeof servico === 'number' && Number.isFinite(servico) && servico >= 1 ? Math.min(base, Math.min(servico, 720)) : base;
}

/**
 * Prazo que o chamado de um serviço do catálogo realmente nasce tendo: o
 * menor entre o prazo da prioridade (ou o da empresa) e o prazo do serviço.
 * É este número que a vitrine mostra — mostrar só o do serviço prometia
 * mais tempo do que o chamado teria.
 */
export function prazoEfetivoServico(
  prioridade: Prioridade,
  slaHorasServico: number,
  empresaId?: string | null,
  politica: PoliticaSla = politicaAtual,
): number {
  return horasSla({ prioridade, criadoEm: '', slaHoras: slaHorasServico, empresaId: empresaId ?? null }, politica);
}

/** Pausas válidas e ordenadas (dado antigo/adulterado não envenena o relógio). */
export function pausasValidas(chamado: Pick<Chamado, 'pausasSla'>): PausaSla[] {
  if (!Array.isArray(chamado.pausasSla)) return [];
  return chamado.pausasSla
    .filter((p) => p && dataIsoValida(p.inicio) && (p.fim === null || dataIsoValida(p.fim)))
    .filter((p) => p.fim === null || new Date(p.fim).getTime() >= new Date(p.inicio).getTime())
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
    .slice(-100);
}

/** Ms de pausa dentro de [de, ate] (pausa aberta conta até `ate`). */
function pausaMsEntre(chamado: ChamadoSla, de: Date, ate: Date, politica: PoliticaSla): number {
  let total = 0;
  for (const pausa of pausasValidas(chamado as Chamado)) {
    const ini = Math.max(new Date(pausa.inicio).getTime(), de.getTime());
    const fim = Math.min(pausa.fim ? new Date(pausa.fim).getTime() : ate.getTime(), ate.getTime());
    if (fim <= ini) continue;
    total += politica.modo === 'comercial'
      ? minutosUteisEntre(new Date(ini), new Date(fim), politica.expediente) * 60_000
      : fim - ini;
  }
  return total;
}

/** O relógio de resolução está parado esperando o solicitante agora? */
export function aguardandoSolicitante(chamado: Pick<Chamado, 'status'>): boolean {
  return chamado.status === 'aguardando_solicitante';
}

/** Desde quando espera o solicitante (pausa aberta), ou null. */
export function aguardandoDesde(chamado: Chamado): Date | null {
  if (!aguardandoSolicitante(chamado)) return null;
  const aberta = pausasValidas(chamado).find((p) => p.fim === null);
  const iso = aberta?.inicio ?? chamado.atualizadoEm;
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d : null;
}

/** Tempo de SLA consumido até `ate`, sem os períodos aguardando o solicitante. */
function consumidoMs(chamado: ChamadoSla, ate: Date, politica: PoliticaSla): number {
  const inicio = new Date(chamado.criadoEm);
  const bruto = politica.modo === 'comercial'
    ? minutosUteisEntre(inicio, ate, politica.expediente) * 60_000
    : ate.getTime() - inicio.getTime();
  return Math.max(0, bruto - pausaMsEntre(chamado, inicio, ate, politica));
}

/**
 * Prazo de resolução já empurrado pelas pausas. Com pausa aberta o prazo
 * anda junto com o relógio (fica "congelado" a X horas de distância).
 */
export function prazoSla(chamado: ChamadoSla, politica: PoliticaSla = politicaAtual, agora: Date = new Date()): Date {
  const inicio = new Date(chamado.criadoEm);
  const horas = horasSla(chamado, politica);
  const pausaMin = pausaMsEntre(chamado, inicio, agora, politica) / 60_000;
  if (politica.modo === 'comercial') return somarMinutosUteis(inicio, horas * 60 + pausaMin, politica.expediente);
  return new Date(inicio.getTime() + (horas * 60 + pausaMin) * 60_000);
}

export type EstadoSla = 'dentro' | 'risco' | 'vencido' | 'cumprido' | 'estourado' | 'sem_resolucao' | 'invalido';

/**
 * Estado do SLA:
 * - chamado encerrado: 'cumprido' se resolveu dentro do prazo, senão 'estourado'
 * - chamado ativo: 'vencido' se já passou do prazo, 'risco' se consumiu >= 75%
 *   do prazo, senão 'dentro'
 * No modo comercial, "consumido" conta só minutos de expediente.
 */
export function estadoSla(
  chamado: Chamado,
  agora: Date = new Date(),
  politica: PoliticaSla = politicaAtual,
): EstadoSla {
  // Data de abertura inválida não é "dentro do prazo": é dado ruim, visível.
  if (!Number.isFinite(new Date(chamado.criadoEm).getTime())) return 'invalido';
  if (chamado.status === 'resolvido' || chamado.status === 'fechado') {
    // Fechado sem nunca resolver NÃO é SLA cumprido (nem estourado): é
    // encerramento sem resolução e fica fora do denominador da métrica.
    if (!chamado.resolvidoEm || !Number.isFinite(new Date(chamado.resolvidoEm).getTime()))
      return 'sem_resolucao';
    const consumido = consumidoMs(chamado, new Date(chamado.resolvidoEm), politica);
    return consumido <= horasSla(chamado, politica) * 3_600_000 ? 'cumprido' : 'estourado';
  }
  const total = horasSla(chamado, politica) * 3_600_000;
  const consumido = consumidoMs(chamado, agora, politica);
  if (consumido >= total) return 'vencido';
  if (consumido / total >= 0.75) return 'risco';
  return 'dentro';
}

/** Rodapé do cartão "SLA vencido": deixa claro que "em risco" são outros chamados, não os vencidos. */
export function rodapeSlaVencido(vencidos: number, emRisco: number): string {
  if (vencidos > 0) {
    if (emRisco === 0) return 'Nenhum outro em risco de vencer';
    return `+ ${emRisco} ${emRisco === 1 ? 'outro' : 'outros'} em risco de vencer`;
  }
  if (emRisco === 0) return 'Nenhum em risco de vencer';
  return `${emRisco} em risco de vencer`;
}

/** O relógio de SLA está parado agora (aguardando solicitante ou fora do expediente)? */
export function slaPausado(chamado: Chamado, agora: Date = new Date(), politica: PoliticaSla = politicaAtual): boolean {
  if (chamado.status === 'aguardando_solicitante') return true;
  if (politica.modo !== 'comercial') return false;
  if (chamado.status === 'resolvido' || chamado.status === 'fechado') return false;
  return !ehHorarioUtil(agora, politica.expediente);
}

export const ROTULO_SLA: Record<EstadoSla, string> = {
  dentro: 'Dentro do SLA',
  risco: 'SLA em risco',
  vencido: 'SLA vencido',
  cumprido: 'SLA cumprido',
  estourado: 'SLA estourado',
  sem_resolucao: 'Fechado sem resolução',
  invalido: 'Data de abertura inválida',
};

/** Transições de status permitidas no fluxo de atendimento. */
export const TRANSICOES: Record<Status, Status[]> = {
  aberto: ['em_atendimento', 'aguardando_solicitante', 'fechado'],
  em_atendimento: ['aguardando_solicitante', 'resolvido', 'aberto'],
  aguardando_solicitante: ['em_atendimento', 'resolvido', 'fechado'],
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
  const vaiParaAtivo = statusAtivo(para);
  // Entrar em "aguardando solicitante" abre a pausa do SLA; sair fecha.
  let pausas = pausasValidas(chamado);
  if (para === 'aguardando_solicitante' && chamado.status !== 'aguardando_solicitante') {
    pausas = [...pausas, { inicio: iso, fim: null }];
  } else if (chamado.status === 'aguardando_solicitante' && para !== 'aguardando_solicitante') {
    pausas = pausas.map((p) => (p.fim === null ? { ...p, fim: iso } : p));
    if (!pausas.length) pausas = [{ inicio: chamado.atualizadoEm, fim: iso }];
  }
  return {
    ...chamado,
    status: para,
    pausasSla: pausas,
    // `?? 0` tolera chamados antigos salvos no localStorage antes destes campos existirem.
    resolucoes: (chamado.resolucoes ?? 0) + (para === 'resolvido' ? 1 : 0),
    reaberturas: (chamado.reaberturas ?? 0) + (estavaEncerrado && vaiParaAtivo ? 1 : 0),
    atualizadoEm: iso,
    resolvidoEm:
      para === 'resolvido'
        ? iso
        : statusAtivo(para)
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
  aguardandoSolicitante: number;
  resolvidos: number;
  fechados: number;
  ativos: number;
  slaVencidos: number;
  slaEmRisco: number;
  /**
   * Tempo médio de resolução em horas (só chamados resolvidos/fechados), da
   * abertura à resolução em tempo corrido. INCLUI o tempo aguardando o
   * solicitante (decisão documentada: dado antigo não tem as pausas gravadas,
   * então descontar daria número diferente para casos iguais). As telas rotulam
   * "inclui espera do solicitante".
   */
  tempoMedioResolucaoHoras: number | null;
  /** % de chamados encerrados dentro do SLA = slaCumpridos ÷ slaEncerrados. */
  percentualSlaCumprido: number | null;
  /** Encerrados com resolução registrada e dentro do prazo. */
  slaCumpridos: number;
  /** Encerrados com resolução registrada (fechado sem resolver fica fora). */
  slaEncerrados: number;
  porPrioridade: Record<Prioridade, number>;
  porCategoria: Record<Categoria, number>;
  /** Soma de reaberturas registradas. */
  reaberturas: number;
  /** Soma de resoluções registradas (inclui novas resoluções após reabertura). */
  resolucoes: number;
  /** reaberturas / resolucoes * 100; null se não houve resoluções. */
  taxaReaberturaPercentual: number | null;
  /** Chamados criados por dia da semana (São Paulo): índice 0 = segunda … 6 = domingo. */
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
  const h = (new Date(c.resolvidoEm).getTime() - new Date(c.criadoEm).getTime()) / 3_600_000;
  return Number.isFinite(h) && h >= 0 ? h : null;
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
  let aguardando = 0;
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
    reaberturas += Math.max(0, Math.floor(c.reaberturas ?? 0) || 0);
    resolucoes += Math.max(0, Math.floor(c.resolucoes ?? 0) || 0);
    { const d = new Date(c.criadoEm); if (Number.isFinite(d.getTime())) porDiaSemana[(partesSaoPaulo(d).diaSemana + 6) % 7] += 1; }
    porPrioridade[c.prioridade] += 1;
    porCategoria[c.categoria] += 1;
    if (c.status === 'aberto') abertos += 1;
    if (c.status === 'em_atendimento') emAtendimento += 1;
    if (c.status === 'aguardando_solicitante') aguardando += 1;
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
    aguardandoSolicitante: aguardando,
    resolvidos,
    fechados,
    ativos: abertos + emAtendimento + aguardando,
    slaVencidos,
    slaEmRisco,
    tempoMedioResolucaoHoras: qtdResolucao ? somaResolucao / qtdResolucao : null,
    percentualSlaCumprido: slaEncerrados ? (slaCumpridos / slaEncerrados) * 100 : null,
    slaCumpridos,
    slaEncerrados,
    porPrioridade,
    porCategoria,
    reaberturas,
    resolucoes,
    // Denominador nunca menor que o numerador (fechado sem resolver e
    // reaberto não tem resolução registrada): taxa fica em 0–100%.
    taxaReaberturaPercentual: resolucoes || reaberturas ? Math.min(100, (reaberturas / Math.max(resolucoes, reaberturas)) * 100) : null,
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
    const resolvidoEm = new Date(c.resolvidoEm!).getTime();
    if (resolvidoEm > agora.getTime()) continue; // resolução no futuro não conta
    if (corte !== null && resolvidoEm < corte) continue;
    const acc = porTecnico.get(c.tecnico) ?? { soma: 0, qtd: 0 };
    acc.soma += horas;
    acc.qtd += 1;
    porTecnico.set(c.tecnico, acc);
  }
  return [...porTecnico.entries()]
    .map(([tecnico, { soma, qtd }]) => ({ tecnico, resolvidos: qtd, tempoMedioHoras: soma / qtd }))
    .sort((a, b) => b.resolvidos - a.resolvidos || a.tempoMedioHoras - b.tempoMedioHoras);
}


/** Cache do texto de busca por chamado (identidade do objeto; chamado novo = texto novo). */
const alvoBuscaChamado = new WeakMap<Chamado, { publico: string; completo: string }>();

/**
 * Texto pesquisável de um chamado: código (com e sem hífen), título,
 * descrição, pessoas, departamento, categoria, tags e comentários.
 * `completo` inclui notas internas — só para quem pode lê-las (técnico);
 * `publico` nunca inclui nota interna, para a busca do solicitante não
 * revelar nem a existência do texto interno.
 */
export function alvoBuscaDoChamado(c: Chamado, completo: boolean): string {
  let cache = alvoBuscaChamado.get(c);
  if (!cache) {
    const base = `${c.codigo} ${c.codigo.replace(/[^a-z0-9]/gi, '')} ${c.titulo} ${c.descricao} ${c.solicitante} ${c.tecnico ?? ''} ${c.departamento} ${c.categoria} ${(c.tags ?? []).join(' ')}`;
    const publicos = c.comentarios.filter((cm) => !cm.interna).map((cm) => cm.texto).join(' ');
    const internos = c.comentarios.filter((cm) => cm.interna).map((cm) => cm.texto).join(' ');
    cache = {
      publico: normalizarTexto(`${base} ${publicos}`),
      completo: normalizarTexto(`${base} ${publicos} ${internos}`),
    };
    alvoBuscaChamado.set(c, cache);
  }
  return completo ? cache.completo : cache.publico;
}

/**
 * Casa o termo com o chamado: cada palavra precisa aparecer (ordem livre,
 * sem acento/caixa) e o código casa sem hífen ("ch1048" acha CH-1048).
 */
export function chamadoCasaBusca(c: Chamado, termo: string, completo = false): boolean {
  const t = normalizarTexto(termo.trim());
  if (!t) return true;
  const alvo = alvoBuscaDoChamado(c, completo);
  return t.split(/\s+/).filter(Boolean).every((parte) => alvo.includes(parte.replace(/-/g, '')) || alvo.includes(parte));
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
  /** Só chamados desta empresa (multi-empresa). Vazio = todas. */
  empresaId?: string;
  /** Só chamados com esta tag. Vazio = todas. */
  tag?: string;
  /**
   * Recorte "Precisa de você agora" da tela Hoje (lib/hoje.ts → precisaDeVoce).
   * Aplicado pela tela da fila (filtrarFila), porque depende de agora e de quem está logado.
   */
  precisaDeVoce?: boolean;
  /** Só chamados desta equipe (resolvido na tela da fila, que conhece equipes/atribuições). */
  equipeId?: string;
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
  empresaId: '',
  tag: '',
  precisaDeVoce: false,
  equipeId: '',
};

/** Filtra e ordena (padrão: SLA mais perto primeiro — ver `ordenarChamados`). */
export function filtrarChamados(
  chamados: Chamado[],
  filtros: Filtros,
  ordem: OrdemFila = 'sla',
  agora: Date = new Date(),
): Chamado[] {
  const termo = filtros.busca.trim();
  const filtrados = chamados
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
      if (filtros.empresaId && empresaIdDoChamado(c) !== filtros.empresaId) return false;
      if (filtros.tag && !(c.tags ?? []).some((t) => t.toLowerCase() === filtros.tag!.toLowerCase())) return false;
      // Fila é tela da equipe: nota interna entra na busca (quem lê a fila pode lê-la).
      if (termo && !chamadoCasaBusca(c, termo, true)) return false;
      return true;
    });
  return ordenarChamados(filtrados, ordem, agora);
}

// ---------------------------------------------------------------------------
// Ordem da fila (lista e quadro usam a mesma)
// ---------------------------------------------------------------------------

export type OrdemFila = 'sla' | 'antigos' | 'novos' | 'prioridade' | 'atualizados';
export const ORDENS_FILA: OrdemFila[] = ['sla', 'antigos', 'novos', 'prioridade', 'atualizados'];
export const ROTULO_ORDEM: Record<OrdemFila, string> = {
  sla: 'SLA mais perto',
  antigos: 'Mais antigos',
  novos: 'Mais novos',
  prioridade: 'Prioridade',
  atualizados: 'Atualizados há pouco',
};

const PESO_PRIORIDADE: Record<Prioridade, number> = { critica: 0, alta: 1, media: 2, baixa: 3 };

/** ms do campo ISO; inválido vira null (nunca NaN na comparação). */
function msOuNull(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : null;
}

/** Compara dois números onde null (sem dado) vai sempre para o fim. */
function crescenteNuloNoFim(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

/**
 * Prazo de resolução que ainda resta, em ms (negativo = vencido há tanto).
 * Usa o mesmo relógio do SLA (pausas e expediente): no modo comercial a
 * comparação é pelo instante de parede em que o prazo cai. null = sem prazo
 * calculável (data de abertura inválida).
 */
export function slaRestanteMs(chamado: Chamado, agora: Date = new Date(), politica: PoliticaSla = politicaAtual): number | null {
  if (msOuNull(chamado.criadoEm) === null) return null;
  const prazo = prazoSla(chamado, politica, agora).getTime();
  return Number.isFinite(prazo) ? prazo - agora.getTime() : null;
}

/**
 * Ordena a fila. Regras (valem para todas as ordens):
 * 1. Ativos (aberto, em atendimento, aguardando) sempre antes de resolvidos/fechados —
 *    encerrado nunca fura a fila ativa.
 * 2. Dentro dos ativos, conforme a ordem escolhida:
 *    - 'sla' (padrão): prazo de SLA restante crescente — vencido há mais tempo
 *      primeiro, depois em risco, depois folgado. Empate: o mais antigo primeiro.
 *      Sem prazo calculável (abertura inválida) vai para o fim dos ativos: não some
 *      e não sobe para o topo por engano.
 *    - 'antigos': abertura mais antiga primeiro (quem espera há mais tempo).
 *    - 'novos': abertura mais recente primeiro.
 *    - 'prioridade': crítica → baixa; empate pelo SLA restante e depois o mais antigo.
 *    - 'atualizados': última atualização mais recente primeiro.
 * 3. Encerrados: os resolvidos/fechados mais recentemente primeiro (ou a ordem
 *    escolhida, quando for por data de abertura/atualização).
 * Desempate final pelo código, para a ordem não "pular" entre renderizações.
 */
export function ordenarChamados(
  chamados: Chamado[],
  ordem: OrdemFila = 'sla',
  agora: Date = new Date(),
  politica: PoliticaSla = politicaAtual,
): Chamado[] {
  const restante = new Map<string, number | null>();
  const resto = (c: Chamado) => {
    if (!restante.has(c.id)) restante.set(c.id, slaRestanteMs(c, agora, politica));
    return restante.get(c.id)!;
  };
  // Instantes pré-calculados uma vez por chamado: parsear ISO dentro do
  // comparador custava ~330 ms para ordenar 10 mil em qualquer ordem
  // (medido na Onda 6, src/lib/carga.test.ts).
  const criadoMs = new Map<Chamado, number | null>();
  const atualizadoMs = new Map<Chamado, number | null>();
  const encerradoMs = new Map<Chamado, number | null>();
  for (const c of chamados) {
    criadoMs.set(c, msOuNull(c.criadoEm));
    atualizadoMs.set(c, msOuNull(c.atualizadoEm));
    encerradoMs.set(c, neg(msOuNull(c.resolvidoEm) ?? atualizadoMs.get(c)!));
  }
  const maisAntigo = (a: Chamado, b: Chamado) => crescenteNuloNoFim(criadoMs.get(a)!, criadoMs.get(b)!);
  const maisNovo = (a: Chamado, b: Chamado) => crescenteNuloNoFim(neg(criadoMs.get(a)!), neg(criadoMs.get(b)!));
  const atualizado = (a: Chamado, b: Chamado) => crescenteNuloNoFim(neg(atualizadoMs.get(a)!), neg(atualizadoMs.get(b)!));
  const porSla = (a: Chamado, b: Chamado) => crescenteNuloNoFim(resto(a), resto(b));
  const encerradoEm = (c: Chamado) => encerradoMs.get(c)!;
  return [...chamados].sort((a, b) => {
    const ativoA = statusAtivo(a.status) ? 0 : 1;
    const ativoB = statusAtivo(b.status) ? 0 : 1;
    if (ativoA !== ativoB) return ativoA - ativoB;
    let r = 0;
    if (ativoA === 0) {
      if (ordem === 'sla') r = porSla(a, b) || maisAntigo(a, b);
      else if (ordem === 'antigos') r = maisAntigo(a, b);
      else if (ordem === 'novos') r = maisNovo(a, b);
      else if (ordem === 'prioridade') r = PESO_PRIORIDADE[a.prioridade] - PESO_PRIORIDADE[b.prioridade] || porSla(a, b) || maisAntigo(a, b);
      else r = atualizado(a, b);
    } else {
      if (ordem === 'antigos') r = maisAntigo(a, b);
      else if (ordem === 'novos') r = maisNovo(a, b);
      else if (ordem === 'atualizados') r = atualizado(a, b);
      else if (ordem === 'prioridade') r = PESO_PRIORIDADE[a.prioridade] - PESO_PRIORIDADE[b.prioridade] || crescenteNuloNoFim(encerradoEm(a), encerradoEm(b));
      else r = crescenteNuloNoFim(encerradoEm(a), encerradoEm(b));
    }
    return r || a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true });
  });
}

function neg(n: number | null): number | null {
  return n === null ? null : -n;
}

export function formatarDuracao(horas: number): string {
  if (!Number.isFinite(horas) || horas < 0) return '—';
  if (horas < 1) return `${Math.max(1, Math.round(horas * 60))} min`;
  if (horas < 48) return `${horas.toFixed(1).replace('.', ',')} h`;
  return `${(horas / 24).toFixed(1).replace('.', ',')} dias`;
}

export function tempoRestanteSla(
  chamado: Chamado,
  agora: Date = new Date(),
  politica: PoliticaSla = politicaAtual,
): string {
  if (!Number.isFinite(new Date(chamado.criadoEm).getTime())) return 'Data de abertura inválida';
  if (chamado.status === 'resolvido' || chamado.status === 'fechado') {
    const e = estadoSla(chamado, agora, politica);
    return e === 'cumprido' ? 'Resolvido no prazo' : e === 'sem_resolucao' ? 'Fechado sem resolução registrada' : 'Resolvido fora do prazo';
  }
  if (chamado.status === 'aguardando_solicitante') {
    const total = horasSla(chamado, politica);
    const consumido = consumidoMs(chamado, agora, politica) / 3_600_000;
    const restante = total - consumido;
    return restante < 0
      ? `Vencido há ${formatarDuracao(-restante)} · relógio pausado aguardando o solicitante`
      : `Vence em ${formatarDuracao(restante)} · relógio pausado aguardando o solicitante`;
  }
  if (politica.modo === 'comercial') {
    const total = horasSla(chamado, politica);
    const consumido = consumidoMs(chamado, agora, politica) / 3_600_000;
    const pausa = slaPausado(chamado, agora, politica) ? ' · relógio pausado' : '';
    if (consumido >= total) return `Vencido há ${formatarDuracao(consumido - total)} úteis${pausa}`;
    return `Vence em ${formatarDuracao(total - consumido)} úteis${pausa}`;
  }
  const diffHoras = (prazoSla(chamado, politica, agora).getTime() - agora.getTime()) / 3_600_000;
  if (diffHoras < 0) return `Vencido há ${formatarDuracao(-diffHoras)}`;
  return `Vence em ${formatarDuracao(diffHoras)}`;
}

// ---------------------------------------------------------------------------
// Primeira resposta (sempre em horas de expediente)
// ---------------------------------------------------------------------------

/** Meta de primeira resposta humana do técnico, em horas de expediente. */
export const META_PRIMEIRA_RESPOSTA_HORAS: Record<Prioridade, number> = {
  critica: 0.5,
  alta: 1,
  media: 4,
  baixa: 8,
};

export type EstadoPrimeiraResposta = 'aguardando' | 'risco' | 'vencida' | 'cumprida' | 'violada';

export const ROTULO_PRIMEIRA_RESPOSTA: Record<EstadoPrimeiraResposta, string> = {
  aguardando: 'Aguardando 1ª resposta',
  risco: '1ª resposta em risco',
  vencida: '1ª resposta atrasada',
  cumprida: '1ª resposta no prazo',
  violada: '1ª resposta fora do prazo',
};

/** Primeiro comentário humano de técnico (resposta automática não conta). */
export function primeiraResposta(chamado: Chamado): Comentario | null {
  return (
    [...chamado.comentarios]
      .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm))
      .find((c) => c.papel === 'tecnico' && !c.automatico && !c.interna) ?? null
  );
}

export interface SituacaoPrimeiraResposta {
  estado: EstadoPrimeiraResposta;
  metaHoras: number;
  /** Horas de expediente consumidas até a resposta (ou até agora). */
  horasUteis: number;
  prazo: Date;
  respondidoEm: string | null;
  /** Relógio parado agora (fora do expediente) — só para quem aguarda. */
  pausado: boolean;
  retomaEm: Date | null;
}

export function situacaoPrimeiraResposta(
  chamado: Chamado,
  agora: Date = new Date(),
  expediente: Expediente = politicaAtual.expediente,
): SituacaoPrimeiraResposta {
  const metaHoras = META_PRIMEIRA_RESPOSTA_HORAS[chamado.prioridade];
  const inicio = new Date(chamado.criadoEm);
  const prazo = somarMinutosUteis(inicio, metaHoras * 60, expediente);
  const resposta = primeiraResposta(chamado);
  if (resposta) {
    const horas = minutosUteisEntre(inicio, new Date(resposta.criadoEm), expediente) / 60;
    return {
      estado: horas <= metaHoras ? 'cumprida' : 'violada',
      metaHoras,
      horasUteis: horas,
      prazo,
      respondidoEm: resposta.criadoEm,
      pausado: false,
      retomaEm: null,
    };
  }
  const horas = minutosUteisEntre(inicio, agora, expediente) / 60;
  const encerrado = chamado.status === 'resolvido' || chamado.status === 'fechado';
  // Encerrado sem resposta humana NÃO é primeira resposta cumprida.
  if (encerrado) {
    return { estado: 'violada', metaHoras, horasUteis: horas, prazo, respondidoEm: null, pausado: false, retomaEm: null };
  }
  const pausado = !ehHorarioUtil(agora, expediente);
  const estado: EstadoPrimeiraResposta = horas >= metaHoras ? 'vencida' : horas / metaHoras >= 0.75 ? 'risco' : 'aguardando';
  return {
    estado,
    metaHoras,
    horasUteis: horas,
    prazo,
    respondidoEm: null,
    pausado,
    retomaEm: pausado ? proximoInicioExpediente(agora, expediente) : null,
  };
}

export interface ResumoPrimeiraResposta {
  respondidos: number;
  noPrazo: number;
  percentualNoPrazo: number | null;
  /** Média de horas úteis até a primeira resposta. */
  mediaHorasUteis: number | null;
  aguardando: number;
  atrasados: number;
}

export function resumoPrimeiraResposta(
  chamados: Chamado[],
  agora: Date = new Date(),
  expediente: Expediente = politicaAtual.expediente,
): ResumoPrimeiraResposta {
  let respondidos = 0;
  let noPrazo = 0;
  let soma = 0;
  let aguardando = 0;
  let atrasados = 0;
  for (const c of chamados) {
    const s = situacaoPrimeiraResposta(c, agora, expediente);
    if (s.respondidoEm) {
      respondidos += 1;
      soma += s.horasUteis;
      if (s.estado === 'cumprida') noPrazo += 1;
    } else if (s.estado === 'vencida' || s.estado === 'violada') {
      atrasados += 1;
    } else if (s.estado === 'aguardando' || s.estado === 'risco') {
      aguardando += 1;
    }
  }
  return {
    respondidos,
    noPrazo,
    percentualNoPrazo: respondidos ? (noPrazo / respondidos) * 100 : null,
    mediaHorasUteis: respondidos ? soma / respondidos : null,
    aguardando,
    atrasados,
  };
}

/** Chamados de dados antigos (localStorage) ganham os campos novos com valores padrão. */
export function normalizarChamado(c: Chamado): Chamado {
  const encerrado = c.status === 'resolvido' || c.status === 'fechado';
  const nota = c.satisfacao;
  return {
    ...c,
    reaberturas: Math.max(0, Math.floor(c.reaberturas ?? 0) || 0),
    resolucoes: Math.max(0, Math.floor(c.resolucoes ?? (encerrado && c.resolvidoEm ? 1 : 0)) || 0),
    comentarios: (c.comentarios ?? []).map((cm) => ({ ...cm, anexos: cm.anexos ?? [] })),
    historico: c.historico ?? [],
    anexos: c.anexos ?? [],
    satisfacao: typeof nota === 'number' && Number.isInteger(nota) && nota >= 1 && nota <= 5 ? nota : null,
    origem: c.origem ?? 'portal',
    camposServico: c.camposServico ?? [],
    ativoId: c.ativoId ?? null,
    servicoId: c.servicoId ?? null,
    triagem: c.triagem ?? null,
    paiId: c.paiId ?? null,
    mescladoEmId: c.mescladoEmId ?? null,
    seguidores: Array.isArray(c.seguidores) ? [...new Set(c.seguidores.filter((x) => typeof x === 'string' && x.trim()))].slice(0, 50) : [],
    pausasSla: pausasValidas(c),
    tags: Array.isArray(c.tags)
      ? [...new Set(c.tags.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 40)))].slice(0, 20)
      : [],
    camposPersonalizados:
      c.camposPersonalizados && typeof c.camposPersonalizados === 'object' && !Array.isArray(c.camposPersonalizados)
        ? Object.fromEntries(
            Object.entries(c.camposPersonalizados)
              .filter(([k, v]) => k && !['__proto__', 'constructor', 'prototype'].includes(k) && typeof v === 'string')
              .slice(0, 30)
              .map(([k, v]) => [k.slice(0, 100), (v as string).slice(0, 500)]),
          )
        : {},
    empresaId: c.empresaId ?? (Object.hasOwn(EMPRESA_POR_SOLICITANTE_SEED, c.solicitante) ? EMPRESA_POR_SOLICITANTE_SEED[c.solicitante] : null),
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
    if (typeof nota === 'number' && Number.isInteger(nota) && nota >= 1 && nota <= 5) {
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
export function progressoSla(
  chamado: Chamado,
  agora: Date = new Date(),
  politica: PoliticaSla = politicaAtual,
): number {
  const total = horasSla(chamado, politica) * 3_600_000;
  const encerrado = chamado.status === 'resolvido' || chamado.status === 'fechado';
  const fim = encerrado && chamado.resolvidoEm ? new Date(chamado.resolvidoEm) : agora;
  const fracao = consumidoMs(chamado, fim, politica) / total;
  // Nunca NaN/Infinity nem percentual astronômico na tela (teto exibível 1000%).
  return Number.isFinite(fracao) ? Math.min(10, Math.max(0, fracao)) : 0;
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
  if (typeof texto !== 'string') return '';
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

/** Cache do texto normalizado de busca por artigo (identidade do objeto). */
const alvoBuscaArtigo = new WeakMap<Artigo, string>();

/** Busca textual (título, palavras-chave, conteúdo) com filtro de categoria opcional. */
export function buscarArtigos(
  artigos: Artigo[],
  termo: string,
  categoria: Categoria | 'todas' = 'todas',
): Artigo[] {
  const t = normalizarTexto(termo.trim());
  const partes = t.split(/\s+/).filter(Boolean);
  return artigos.filter((a) => {
    if (categoria !== 'todas' && a.categoria !== categoria) return false;
    if (!t) return true;
    // Alvo normalizado uma vez por artigo (WeakMap): renormalizar o
    // conteúdo inteiro a cada tecla era O(artigos × conteúdo) por busca.
    let alvo = alvoBuscaArtigo.get(a);
    if (alvo === undefined) {
      alvo = normalizarTexto(`${a.titulo ?? ''} ${(a.palavrasChave ?? []).join(' ')} ${a.conteudo ?? ''}`);
      alvoBuscaArtigo.set(a, alvo);
    }
    return partes.every((parte) => alvo.includes(parte));
  });
}

export type ResultadoBusca =
  | { tipo: 'chamado'; id: string; titulo: string; detalhe: string }
  | { tipo: 'artigo'; id: string; titulo: string; detalhe: string };

/**
 * Todos os chamados que casam com o termo (mesmos campos da fila:
 * descrição, comentários, pessoas, tags; código sem hífen; palavras em
 * qualquer ordem). Notas internas só entram com `incluirNotasInternas`
 * (técnico) — para o solicitante, nem a existência delas vaza pela busca.
 */
export function buscarChamadosGlobal(
  chamados: Chamado[],
  termo: string,
  opcoes: { incluirNotasInternas?: boolean } = {},
): Chamado[] {
  if (!termo.trim()) return [];
  return chamados
    .filter((c) => chamadoCasaBusca(c, termo, Boolean(opcoes.incluirNotasInternas)))
    .sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime());
}

/** Busca global (Ctrl+K): chamados (todos os campos) e artigos, com teto de exibição. */
export function buscaGlobal(
  chamados: Chamado[],
  artigos: Artigo[],
  termo: string,
  max = 8,
  opcoes: { incluirNotasInternas?: boolean } = {},
): ResultadoBusca[] {
  const t = normalizarTexto(termo.trim());
  if (!t) return [];
  const doChamado = buscarChamadosGlobal(chamados, termo, opcoes).map<ResultadoBusca>((c) => ({
    tipo: 'chamado',
    id: c.id,
    titulo: `${c.codigo} · ${c.titulo}`,
    detalhe: `${ROTULO_STATUS[c.status]} · ${c.solicitante}`,
  }));
  const partes = t.split(/\s+/).filter(Boolean);
  const doArtigo = artigos
    .filter((a) => {
      const alvo = normalizarTexto(`${a.titulo} ${a.palavrasChave.join(' ')} ${a.conteudo ?? ''}`);
      return partes.every((parte) => alvo.includes(parte));
    })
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
  if (typeof conteudo !== 'string') return [];
  // Teto de blocos: artigo gigante (ex.: vindo do banco) não vira dezenas
  // de milhares de nós React.
  return conteudo
    .slice(0, 200_000)
    .split('\n')
    .slice(0, 2_000)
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

/**
 * Teto de PDF/log na demonstração: o arquivo fica guardado neste
 * navegador (localStorage, ~5 MB no total, em base64 — 1 MB vira
 * ~1,4 MB de texto). Além do teto por arquivo, o repositório local
 * confere o espaço que sobra antes de aceitar; na conta real vale os
 * 5 MB do bucket.
 */
export const LIMITE_ANEXO_DEMO_BYTES = 1024 * 1024;

const TIPOS_IMAGEM_ACEITOS = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/** Extensão minúscula do nome/caminho (sem query), ou '' se não houver. */
export function extensaoDoNome(nome: string): string {
  const limpo = nome.split(/[?#]/)[0];
  const m = /\.([a-z0-9]{1,10})$/i.exec(limpo.trim());
  return m ? m[1].toLowerCase() : '';
}

/**
 * Tipo de um anexo já guardado. Campo explícito válido vence; sem ele,
 * deriva do dataURL ou da extensão do nome/caminho. Dado antigo sem tipo
 * é imagem (era o único tipo possível até a 8.22).
 */
export function tipoDoAnexo(anexo: Pick<Anexo, 'nome' | 'url'> & { tipo?: unknown }): TipoAnexo {
  if (anexo.tipo === 'imagem' || anexo.tipo === 'pdf' || anexo.tipo === 'texto') return anexo.tipo;
  if (/^data:application\/pdf[;,]/i.test(anexo.url)) return 'pdf';
  if (/^data:text\/plain[;,]/i.test(anexo.url)) return 'texto';
  const ext = extensaoDoNome(anexo.nome) || extensaoDoNome(anexo.url);
  if (ext === 'pdf') return 'pdf';
  if (ext === 'log' || ext === 'txt') return 'texto';
  return 'imagem';
}

/**
 * Classifica um arquivo candidato pelo tipo declarado + extensão. É só a
 * primeira peneira: o conteúdo é conferido de verdade em lib/arquivo.ts
 * (assinatura %PDF-, texto sem binário, magic bytes da imagem) — MIME
 * declarado sozinho nunca basta. Retorna o tipo ou a mensagem de erro.
 */
export function classificarAnexo(
  arquivo: { type: string; size: number; name?: string },
): { tipo: TipoAnexo } | { erro: string } {
  const nome = arquivo.name ?? 'Arquivo';
  const ext = extensaoDoNome(arquivo.name ?? '');
  const declarado = arquivo.type.toLowerCase().split(';')[0].trim();
  let tipo: TipoAnexo | null = null;
  if (TIPOS_IMAGEM_ACEITOS.includes(declarado)) {
    tipo = 'imagem';
  } else if (declarado === 'application/pdf' || (ext === 'pdf' && (declarado === '' || declarado === 'application/octet-stream'))) {
    tipo = 'pdf';
  } else if ((ext === 'log' || ext === 'txt') && (declarado === '' || declarado === 'text/plain' || declarado === 'application/octet-stream')) {
    // Texto exige extensão .log/.txt: text/html renomeado não entra, e o
    // conteúdo ainda é conferido (HTML disfarçado é recusado lá).
    tipo = 'texto';
  }
  if (!tipo) {
    return { erro: `“${nome}” não é aceito. Anexe imagem, PDF ou log (.log/.txt), até 5 MB cada.` };
  }
  if (arquivo.size <= 0) return { erro: `“${nome}” está vazio. Escolha outro arquivo.` };
  if (arquivo.size > LIMITE_ANEXO_BYTES) {
    return { erro: `“${nome}” passa de 5 MB. Escolha um arquivo menor.` };
  }
  return { tipo };
}

/** Valida um arquivo candidato a anexo (imagem, PDF ou log). Retorna a mensagem de erro ou null. */
export function validarAnexo(arquivo: { type: string; size: number; name?: string }): string | null {
  const r = classificarAnexo(arquivo);
  return 'erro' in r ? r.erro : null;
}

/** Só imagem (contextos que não aceitam PDF/log, ex.: foto). */
export function validarImagem(arquivo: { type: string; size: number; name?: string }): string | null {
  // Lista fechada (sem SVG: é XML e pode carregar script).
  if (!TIPOS_IMAGEM_ACEITOS.includes(arquivo.type)) {
    return `“${arquivo.name ?? 'Arquivo'}” não é uma imagem. Anexe apenas imagens (PNG, JPG, WebP…).`;
  }
  if (arquivo.size > LIMITE_ANEXO_BYTES) {
    return `“${arquivo.name ?? 'Imagem'}” passa de 5 MB. Escolha uma imagem menor.`;
  }
  return null;
}

/** Tamanho legível em pt-BR ("12 KB", "1,4 MB"). */
export function formatarTamanho(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1).replace('.', ',') : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)} MB`;
}

/** URL de anexo: blob/data: do tipo aceito (demo) ou https do Storage do
 *  Supabase (URL assinada). https arbitrário viraria pixel de rastreio no
 *  chamado; data: de outro tipo (text/html, SVG) nunca abre. */
let hostStorageProjeto: string | null = null;
/** Host exato do projeto Supabase (ex.: abc.supabase.co); sem ele, https é recusado. */
export function definirHostStorage(host: string | null): void {
  hostStorageProjeto = host?.trim().toLowerCase() || null;
}

const DATA_URL_DO_TIPO: Record<TipoAnexo, RegExp> = {
  // data: só base64 — charset/texto cru podia carregar SVG disfarçado de
  // png (rodada 3 nº 1) ou HTML disfarçado de log.
  imagem: /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i,
  pdf: /^data:application\/pdf;base64,[a-z0-9+/=\s]+$/i,
  texto: /^data:text\/plain;base64,[a-z0-9+/=\s]+$/i,
};

const EXTENSOES_DO_TIPO: Record<TipoAnexo, string[]> = {
  imagem: ['png', 'jpg', 'jpeg', 'gif', 'webp'],
  pdf: ['pdf'],
  texto: ['log', 'txt'],
};

export function urlAnexoSegura(
  url: string,
  tipo: TipoAnexo,
  hostProjeto: string | null = hostStorageProjeto,
): string {
  if (!url || typeof url !== 'string') return '';
  if (/^data:/i.test(url)) return DATA_URL_DO_TIPO[tipo].test(url) ? url : '';
  // blob: só da própria origem (blob é origin-bound; de outra origem é lixo).
  if (/^blob:/i.test(url)) {
    return typeof location !== 'undefined' && url.toLowerCase().startsWith(`blob:${location.origin}/`) ? url : '';
  }
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !hostProjeto) return '';
    if (u.hostname.toLowerCase() !== hostProjeto.toLowerCase()) return '';
    // Sem credencial embutida, sem porta arbitrária, sem %2f/%5c escapando
    // do prefixo conferido (rodada 3 nº 2).
    if (u.username || u.password) return '';
    if (u.port !== '' && u.port !== '443') return '';
    if (/%2f|%5c/i.test(u.pathname)) return '';
    if (!u.pathname.startsWith('/storage/v1/object/sign/anexos/')) return '';
    // A extensão do caminho tem que combinar com o tipo exibido: PDF que
    // aponta para .html (ou imagem para .pdf) é dado adulterado.
    if (!EXTENSOES_DO_TIPO[tipo].includes(extensaoDoNome(u.pathname))) return '';
    return url;
  } catch {
    return '';
  }
}

export function urlImagemSegura(url: string, hostProjeto: string | null = hostStorageProjeto): string {
  return urlAnexoSegura(url, 'imagem', hostProjeto);
}

// ---------------------------------------------------------------------------
// Exportação CSV
// ---------------------------------------------------------------------------

export type CelulaCsv = string | number | null | undefined;

function escaparCelula(valor: CelulaCsv, separador: string): string {
  if (valor === null || valor === undefined) return '';
  // NaN/Infinity viram célula vazia, não texto que quebra a soma na planilha.
  if (typeof valor === 'number' && !Number.isFinite(valor)) return '';
  let texto = String(valor);
  // Remove controles bidi/zero-width/BOM: spoofing visual e fórmula
  // escondida atrás de invisível (\u200B=2+2) não passam (rodada 3 nº 24).
  // ZWJ/ZWNJ ficam (emoji e escrita persa/árabe legítimos).
  texto = texto.replace(/[\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\uFFF9-\uFFFB]/g, '');
  // Teto por célula: exportação não explode a memória com campo gigante.
  if (texto.length > 5_000) texto = `${texto.slice(0, 5_000)}…`;
  // Evita "injeção de fórmula" ao abrir no Excel/Planilhas (texto começando com = + - @),
  // mesmo atrás de espaços/invisíveis restantes.
  const inicio = texto.replace(/^[\s\u200C\u200D]+/, '');
  if (typeof valor === 'string' && (/^[=+\-@|\t\r]/.test(inicio) || /^%0[ad]/i.test(inicio))) texto = `'${texto}`;
  if (texto.includes(separador) || /["\n\r]/.test(texto)) {
    return `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

/** Gera CSV (separador ";" por padrão, padrão do Excel em pt-BR; linhas terminam em \r\n). */
export function gerarCsv(linhas: CelulaCsv[][], separador = ';'): string {
  return linhas.map((l) => l.map((c) => escaparCelula(c, separador)).join(separador)).join('\r\n');
}

export function chamadosParaCsv(chamados: Chamado[], agora: Date = new Date(), nomeEmpresa?: (id: string) => string | undefined): string {
  const dataLegivel = (iso: string | null | undefined) => {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isFinite(d.getTime())
      ? d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : iso;
  };
  const cabecalho = [
    'Código',
    'Título',
    'Categoria',
    'Prioridade',
    'Status',
    'SLA',
    'Solicitante',
    'Empresa',
    'Departamento',
    'Técnico',
    'Aberto em',
    'Resolvido em',
    'Reaberturas',
    'Satisfação',
    'Tags',
  ];
  const linhas = chamados.map((c) => [
    c.codigo,
    c.titulo.slice(0, 500),
    c.categoria,
    ROTULO_PRIORIDADE[c.prioridade],
    ROTULO_STATUS[c.status],
    ROTULO_SLA[estadoSla(c, agora)],
    c.solicitante.slice(0, 200),
    nomeEmpresa?.(empresaIdDoChamado(c)) ?? empresaIdDoChamado(c),
    c.departamento,
    c.tecnico ?? '',
    dataLegivel(c.criadoEm),
    dataLegivel(c.resolvidoEm),
    c.reaberturas ?? 0,
    c.satisfacao ?? '',
    (c.tags ?? []).join(', '),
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
    ['Aguardando solicitante', m.aguardandoSolicitante],
    ['Resolvidos', m.resolvidos],
    ['Fechados', m.fechados],
    ['SLA vencido', m.slaVencidos],
    ['SLA em risco', m.slaEmRisco],
    ['Tempo médio de resolução (h, inclui espera do solicitante)', arredondar(m.tempoMedioResolucaoHoras)],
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
