// Calendário de atendimento (expediente + feriados) e aritmética de horas úteis.
// Puro: sem UI, sem armazenamento. O expediente vale SEMPRE no fuso fixo da
// empresa (America/Sao_Paulo), não no fuso do navegador de quem abre o app:
// um técnico viajando (ou um navegador em UTC) enxerga o mesmo relógio.

export type TipoFeriado = 'nacional' | 'facultativo' | 'personalizado';

export interface Feriado {
  /** Data local no formato AAAA-MM-DD. */
  data: string;
  nome: string;
  tipo: TipoFeriado;
  /** Feriado desligado não pausa o relógio (ex.: ponto facultativo em que a equipe trabalha). */
  ativo: boolean;
}

export interface Expediente {
  /** Dias de atendimento (0 = domingo … 6 = sábado). */
  dias: number[];
  /** Início e fim do expediente, em minutos desde 0h (480 = 8h, 1080 = 18h). */
  inicio: number;
  fim: number;
  feriados: Feriado[];
}

const MIN = 60_000;
const DIA_MAX_ITERACOES = 3660; // ~10 anos: trava de segurança contra calendário sem dia útil

export const NOMES_DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const NOMES_DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Fuso fixo do expediente/SLA (o da empresa, não o do navegador). */
export const FUSO_EMPRESA = 'America/Sao_Paulo';

const FORMATADOR_SP = new Intl.DateTimeFormat('en-US', {
  timeZone: FUSO_EMPRESA,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

export interface PartesParede {
  ano: number; mes: number; dia: number;
  hora: number; minuto: number; segundo: number;
  /** 0 = domingo … 6 = sábado, no relógio de parede de São Paulo. */
  diaSemana: number;
}

/** Relógio de parede de São Paulo para um instante (independe do navegador). */
export function partesSaoPaulo(d: Date): PartesParede {
  const partes: Record<string, number> = {};
  for (const parte of FORMATADOR_SP.formatToParts(d)) {
    if (parte.type !== 'literal') partes[parte.type] = Number(parte.value);
  }
  const parede = Date.UTC(partes.year, partes.month - 1, partes.day, partes.hour, partes.minute, partes.second);
  return {
    ano: partes.year, mes: partes.month, dia: partes.day,
    hora: partes.hour, minuto: partes.minute, segundo: partes.second,
    diaSemana: new Date(parede).getUTCDay(),
  };
}

/** Deslocamento de São Paulo em relação a UTC no instante (ms; hoje −3h). */
function deslocamentoSp(instante: number): number {
  const p = partesSaoPaulo(new Date(instante));
  const parede = Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo);
  // formatToParts não traz milissegundos: arredonda o instante ao segundo.
  return parede - Math.floor(instante / 1000) * 1000;
}

/**
 * Instante real de um horário de parede de São Paulo
 * (ex.: 2026-03-09 08:00 em SP = 11:00 UTC). Duas passadas para acertar
 * perto de virada de horário de verão, se ele um dia voltar.
 */
export function instanteDeParedeSp(ano: number, mes: number, dia: number, hora = 0, minuto = 0, segundo = 0): Date {
  const parede = Date.UTC(ano, mes - 1, dia, hora, minuto, segundo);
  let instante = parede - deslocamentoSp(parede);
  instante = parede - deslocamentoSp(instante);
  return new Date(instante);
}

/** "Pseudo-data": o relógio de parede de SP lido como UTC, para aritmética. */
function paredeComoUtc(d: Date): number {
  const p = partesSaoPaulo(d);
  const ms = ((d.getTime() % 1000) + 1000) % 1000;
  return Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo) + ms;
}

/** Volta da pseudo-data (parede SP como UTC) para o instante real. */
function utcComoInstante(paredeMs: number): Date {
  const d = new Date(paredeMs);
  const base = instanteDeParedeSp(
    d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(),
    d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(),
  );
  return new Date(base.getTime() + d.getUTCMilliseconds());
}

/** AAAA-MM-DD do instante no relógio de São Paulo. */
export function chaveData(d: Date): string {
  const p = partesSaoPaulo(d);
  return `${p.ano}-${String(p.mes).padStart(2, '0')}-${String(p.dia).padStart(2, '0')}`;
}

/** Converte AAAA-MM-DD no instante da meia-noite de São Paulo; null se inválida. */
export function dataDaChave(chave: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(chave);
  if (!m) return null;
  const d = instanteDeParedeSp(Number(m[1]), Number(m[2]), Number(m[3]));
  return chaveData(d) === chave ? d : null;
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
export function pascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return instanteDeParedeSp(ano, mes, dia);
}

function deslocar(d: Date, dias: number): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + dias));
}

/** AAAA-MM-DD de uma pseudo-data (parede como UTC) — feriados e Páscoa. */
function chavePseudo(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Feriados nacionais do Brasil no ano (Lei 662/1949, Lei 6.802/1980 e Lei 14.759/2023)
 * mais os pontos facultativos nacionais de Carnaval e Corpus Christi, que vêm
 * desligados por padrão (cada empresa decide se para).
 */
export function feriadosNacionais(ano: number): Feriado[] {
  const p = pascoa(ano);
  const fixo = (mes: number, dia: number, nome: string): Feriado => ({
    data: chavePseudo(new Date(Date.UTC(ano, mes - 1, dia))),
    nome,
    tipo: 'nacional',
    ativo: true,
  });
  const lista: Feriado[] = [
    fixo(1, 1, 'Confraternização Universal'),
    { data: chavePseudo(deslocar(p, -48)), nome: 'Carnaval (segunda)', tipo: 'facultativo', ativo: false },
    { data: chavePseudo(deslocar(p, -47)), nome: 'Carnaval (terça)', tipo: 'facultativo', ativo: false },
    { data: chavePseudo(deslocar(p, -2)), nome: 'Sexta-feira Santa', tipo: 'nacional', ativo: true },
    fixo(4, 21, 'Tiradentes'),
    fixo(5, 1, 'Dia do Trabalho'),
    { data: chavePseudo(deslocar(p, 60)), nome: 'Corpus Christi', tipo: 'facultativo', ativo: false },
    fixo(9, 7, 'Independência do Brasil'),
    fixo(10, 12, 'Nossa Senhora Aparecida'),
    fixo(11, 2, 'Finados'),
    fixo(11, 15, 'Proclamação da República'),
    fixo(11, 20, 'Dia Nacional de Zumbi e da Consciência Negra'),
    fixo(12, 25, 'Natal'),
  ];
  return lista.sort((a, b) => a.data.localeCompare(b.data));
}

const ANO_ATUAL = partesSaoPaulo(new Date()).ano;
export const EXPEDIENTE_PADRAO: Expediente = {
  dias: [1, 2, 3, 4, 5],
  inicio: 8 * 60,
  fim: 18 * 60,
  // Gerados por computus para o ano corrente e os dois seguintes.
  feriados: [ANO_ATUAL - 1, ANO_ATUAL, ANO_ATUAL + 1, ANO_ATUAL + 2].flatMap(feriadosNacionais),
};

/** Completa feriados nacionais dos anos que faltam (ex.: expediente salvo antigo). */
export function completarFeriados(exp: Expediente, agora: Date = new Date()): Expediente {
  const anos = new Set(exp.feriados.map((f) => Number(f.data.slice(0, 4))));
  const anoSp = partesSaoPaulo(agora).ano;
  const faltam = [anoSp, anoSp + 1, anoSp + 2].filter((a) => !anos.has(a));
  if (!faltam.length) return exp;
  return { ...exp, feriados: [...exp.feriados, ...faltam.flatMap(feriadosNacionais)].sort((a, b) => a.data.localeCompare(b.data)) };
}

/** Mensagem de erro de configuração, ou null se o expediente é utilizável. */
export function validarExpediente(exp: Expediente): string | null {
  if (!Array.isArray(exp.dias) || exp.dias.length === 0) return 'Escolha pelo menos um dia de atendimento.';
  if (exp.dias.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return 'Dia de atendimento inválido (use domingo a sábado).';
  if (new Set(exp.dias).size !== exp.dias.length) return 'Há dias de atendimento repetidos.';
  if (!Number.isFinite(exp.inicio) || !Number.isFinite(exp.fim) || exp.inicio < 0 || exp.fim > 24 * 60 || exp.inicio >= exp.fim)
    return 'O fim do expediente precisa ser depois do início (entre 0h e 24h).';
  if (!Array.isArray(exp.feriados) || exp.feriados.some((f) => !f || !dataDaChave(f.data) || typeof f.nome !== 'string' || typeof f.ativo !== 'boolean'))
    return 'Há feriado com data inválida.';
  return null;
}

/** Cache por identidade do expediente: validar+montar Set a cada chamado
 *  do dashboard era O(chamados × feriados) (rodada 3 nº 25). */
const cacheExpediente = new WeakMap<Expediente, { erro: string | null; ativos: Set<string> }>();
function infoExpediente(exp: Expediente): { erro: string | null; ativos: Set<string> } {
  let info = cacheExpediente.get(exp);
  if (!info) {
    info = {
      erro: validarExpediente(exp),
      ativos: new Set((exp.feriados ?? []).filter((f) => f.ativo).map((f) => f.data)),
    };
    cacheExpediente.set(exp, info);
  }
  return info;
}

function feriadosAtivos(exp: Expediente): Set<string> {
  return infoExpediente(exp).ativos;
}

export function feriadoDoDia(d: Date, exp: Expediente): Feriado | null {
  const chave = chaveData(d);
  return exp.feriados.find((f) => f.ativo && f.data === chave) ?? null;
}

/** Dia de atendimento (relógio de SP): dia configurado e sem feriado ativo. */
export function ehDiaUtil(d: Date, exp: Expediente, ativos: Set<string> = feriadosAtivos(exp)): boolean {
  const p = partesSaoPaulo(d);
  return exp.dias.includes(p.diaSemana) && !ativos.has(chaveData(d));
}

/** Instante dentro do expediente de SP (início inclusivo, fim exclusivo). */
export function ehHorarioUtil(d: Date, exp: Expediente): boolean {
  if (!ehDiaUtil(d, exp)) return false;
  const p = partesSaoPaulo(d);
  const minutos = p.hora * 60 + p.minuto + p.segundo / 60;
  return minutos >= exp.inicio && minutos < exp.fim;
}

/** Janela do dia em pseudo-ms (parede de SP como UTC). */
function janelaDoDia(diaParede: Date, exp: Expediente): [number, number] {
  const base = Date.UTC(diaParede.getUTCFullYear(), diaParede.getUTCMonth(), diaParede.getUTCDate());
  return [base + exp.inicio * MIN, base + exp.fim * MIN];
}

function diaUtilParede(diaParede: Date, exp: Expediente, ativos: Set<string>): boolean {
  return exp.dias.includes(diaParede.getUTCDay()) && !ativos.has(chavePseudo(diaParede));
}

/** Minutos de expediente (SP) entre dois instantes (0 se fim <= início). */
export function minutosUteisEntre(inicio: Date, fim: Date, exp: Expediente): number {
  if (!Number.isFinite(inicio.getTime()) || !Number.isFinite(fim.getTime()) || infoExpediente(exp).erro) return 0;
  const a = paredeComoUtc(inicio);
  const b = paredeComoUtc(fim);
  if (!(b > a)) return 0;
  const ativos = feriadosAtivos(exp);
  let total = 0;
  let dia = new Date(a);
  dia = new Date(Date.UTC(dia.getUTCFullYear(), dia.getUTCMonth(), dia.getUTCDate()));
  for (let i = 0; i < DIA_MAX_ITERACOES && dia.getTime() < b; i++) {
    if (diaUtilParede(dia, exp, ativos)) {
      const [ji, jf] = janelaDoDia(dia, exp);
      const s = Math.max(a, ji);
      const e = Math.min(b, jf);
      if (e > s) total += (e - s) / MIN;
    }
    dia = deslocar(dia, 1);
  }
  return total;
}

/**
 * Soma `minutos` de expediente a partir de `inicio`. Fora do expediente o
 * relógio fica parado: começa a contar no próximo início de expediente.
 */
export function somarMinutosUteis(inicio: Date, minutos: number, exp: Expediente): Date {
  // NaN/Infinity/data inválida: devolve a própria data (sem inventar 2036).
  if (!Number.isFinite(inicio.getTime()) || !Number.isFinite(minutos)) return new Date(inicio.getTime());
  if (infoExpediente(exp).erro) return new Date(inicio.getTime() + minutos * MIN);
  const ativos = feriadosAtivos(exp);
  let restante = Math.max(0, minutos);
  let cursor = paredeComoUtc(inicio);
  const inicioParede = new Date(cursor);
  let dia = new Date(Date.UTC(inicioParede.getUTCFullYear(), inicioParede.getUTCMonth(), inicioParede.getUTCDate()));
  for (let i = 0; i < DIA_MAX_ITERACOES; i++) {
    if (diaUtilParede(dia, exp, ativos)) {
      const [ji, jf] = janelaDoDia(dia, exp);
      const s = Math.max(cursor, ji);
      if (s < jf) {
        const disponivel = (jf - s) / MIN;
        if (disponivel >= restante) return utcComoInstante(s + restante * MIN);
        restante -= disponivel;
      }
    }
    dia = deslocar(dia, 1);
    cursor = dia.getTime();
  }
  return utcComoInstante(cursor);
}

/** Próximo instante em que o relógio volta a correr (o próprio `d` se já é expediente). */
export function proximoInicioExpediente(d: Date, exp: Expediente): Date {
  if (!Number.isFinite(d.getTime()) || ehHorarioUtil(d, exp) || infoExpediente(exp).erro) return d;
  return somarMinutosUteis(d, 0, exp);
}

export function formatarHoraMinutos(minutos: number): string {
  if (!Number.isFinite(minutos) || minutos < 0) return '—';
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

/** "Seg–Sex, 8h–18h" (ou a lista de dias quando não é contínua). */
export function descreverExpediente(exp: Expediente): string {
  const dias = [...exp.dias].sort((a, b) => a - b);
  const continuo = dias.length > 1 && dias.every((d, i) => i === 0 || d === dias[i - 1] + 1);
  const rotuloDias = continuo
    ? `${NOMES_DIAS_CURTOS[dias[0]]}–${NOMES_DIAS_CURTOS[dias[dias.length - 1]]}`
    : dias.map((d) => NOMES_DIAS_CURTOS[d]).join(', ');
  return `${rotuloDias}, ${formatarHoraMinutos(exp.inicio)}–${formatarHoraMinutos(exp.fim)}`;
}

/** "seg 08:00", "amanhã 08:00" ou "hoje 13:00" — no relógio de São Paulo. */
export function rotuloRetomada(retoma: Date, agora: Date): string {
  const p = partesSaoPaulo(retoma);
  const hora = `${String(p.hora).padStart(2, '0')}:${String(p.minuto).padStart(2, '0')}`;
  const hoje = chaveData(agora);
  const amanha = chavePseudo(deslocar(new Date(`${hoje}T00:00:00Z`), 1));
  const chave = chaveData(retoma);
  if (chave === hoje) return `hoje ${hora}`;
  if (chave === amanha) return `amanhã ${hora}`;
  const dia = NOMES_DIAS_CURTOS[p.diaSemana].toLowerCase();
  return `${dia} ${String(p.dia).padStart(2, '0')}/${String(p.mes).padStart(2, '0')} ${hora}`;
}
