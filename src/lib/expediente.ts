// Calendário de atendimento (expediente + feriados) e aritmética de horas úteis.
// Puro: sem UI, sem armazenamento. Datas no fuso local do navegador.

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

/** AAAA-MM-DD da data no fuso local. */
export function chaveData(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${dia}`;
}

/** Converte AAAA-MM-DD em Date local (00:00); null se inválida. */
export function dataDaChave(chave: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(chave);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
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
  return new Date(ano, mes - 1, dia);
}

function deslocar(d: Date, dias: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dias);
}

/**
 * Feriados nacionais do Brasil no ano (Lei 662/1949, Lei 6.802/1980 e Lei 14.759/2023)
 * mais os pontos facultativos nacionais de Carnaval e Corpus Christi, que vêm
 * desligados por padrão (cada empresa decide se para).
 */
export function feriadosNacionais(ano: number): Feriado[] {
  const p = pascoa(ano);
  const fixo = (mes: number, dia: number, nome: string): Feriado => ({
    data: chaveData(new Date(ano, mes - 1, dia)),
    nome,
    tipo: 'nacional',
    ativo: true,
  });
  const lista: Feriado[] = [
    fixo(1, 1, 'Confraternização Universal'),
    { data: chaveData(deslocar(p, -48)), nome: 'Carnaval (segunda)', tipo: 'facultativo', ativo: false },
    { data: chaveData(deslocar(p, -47)), nome: 'Carnaval (terça)', tipo: 'facultativo', ativo: false },
    { data: chaveData(deslocar(p, -2)), nome: 'Sexta-feira Santa', tipo: 'nacional', ativo: true },
    fixo(4, 21, 'Tiradentes'),
    fixo(5, 1, 'Dia do Trabalho'),
    { data: chaveData(deslocar(p, 60)), nome: 'Corpus Christi', tipo: 'facultativo', ativo: false },
    fixo(9, 7, 'Independência do Brasil'),
    fixo(10, 12, 'Nossa Senhora Aparecida'),
    fixo(11, 2, 'Finados'),
    fixo(11, 15, 'Proclamação da República'),
    fixo(11, 20, 'Dia Nacional de Zumbi e da Consciência Negra'),
    fixo(12, 25, 'Natal'),
  ];
  return lista.sort((a, b) => a.data.localeCompare(b.data));
}

const ANO_ATUAL = new Date().getFullYear();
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
  const faltam = [agora.getFullYear(), agora.getFullYear() + 1, agora.getFullYear() + 2].filter((a) => !anos.has(a));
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

/** Dia de atendimento: dia da semana configurado e sem feriado ativo. */
export function ehDiaUtil(d: Date, exp: Expediente, ativos: Set<string> = feriadosAtivos(exp)): boolean {
  return exp.dias.includes(d.getDay()) && !ativos.has(chaveData(d));
}

/** Instante dentro do expediente (início inclusivo, fim exclusivo). */
export function ehHorarioUtil(d: Date, exp: Expediente): boolean {
  if (!ehDiaUtil(d, exp)) return false;
  const minutos = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  return minutos >= exp.inicio && minutos < exp.fim;
}

function janelaDoDia(dia: Date, exp: Expediente): [number, number] {
  const base = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate());
  const ini = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, exp.inicio).getTime();
  const fim = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, exp.fim).getTime();
  return [ini, fim];
}

/** Minutos de expediente entre dois instantes (0 se fim <= início). */
export function minutosUteisEntre(inicio: Date, fim: Date, exp: Expediente): number {
  const a = inicio.getTime();
  const b = fim.getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || !(b > a) || infoExpediente(exp).erro) return 0;
  const ativos = feriadosAtivos(exp);
  let total = 0;
  let dia = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
  for (let i = 0; i < DIA_MAX_ITERACOES && dia.getTime() < b; i++) {
    if (ehDiaUtil(dia, exp, ativos)) {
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
  let cursor = inicio.getTime();
  let dia = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
  for (let i = 0; i < DIA_MAX_ITERACOES; i++) {
    if (ehDiaUtil(dia, exp, ativos)) {
      const [ji, jf] = janelaDoDia(dia, exp);
      const s = Math.max(cursor, ji);
      if (s < jf) {
        const disponivel = (jf - s) / MIN;
        if (disponivel >= restante) return new Date(s + restante * MIN);
        restante -= disponivel;
      }
    }
    dia = deslocar(dia, 1);
    cursor = dia.getTime();
  }
  return new Date(cursor);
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

/** "seg 08:00", "amanhã 08:00" ou "hoje 13:00" — quando o relógio volta a correr. */
export function rotuloRetomada(retoma: Date, agora: Date): string {
  const hora = retoma.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const hoje = chaveData(agora);
  const amanha = chaveData(deslocar(agora, 1));
  const chave = chaveData(retoma);
  if (chave === hoje) return `hoje ${hora}`;
  if (chave === amanha) return `amanhã ${hora}`;
  const dia = NOMES_DIAS_CURTOS[retoma.getDay()].toLowerCase();
  return `${dia} ${String(retoma.getDate()).padStart(2, '0')}/${String(retoma.getMonth() + 1).padStart(2, '0')} ${hora}`;
}
