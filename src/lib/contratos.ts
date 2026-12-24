// Contratos de horas por cliente/departamento e apontamento de tempo nos chamados.
// Saldo do mês e alertas de consumo (80% = atenção, 100% = esgotado). Puro.

import type { Chamado } from './domain';
import { chaveData } from './expediente';

export interface Contrato {
  id: string;
  /** Cliente interno: o departamento do chamado (ex.: Financeiro). */
  cliente: string;
  /** Horas contratadas por mês. */
  horasMes: number;
  observacao?: string;
  /** Empresa do contrato (multi-empresa). Ausente nos dados antigos. */
  empresaId?: string | null;
}

export interface Apontamento {
  id: string;
  /** Contrato consumido (por id: renomear o cliente não zera o consumo). */
  contratoId?: string | null;
  /** Empresa do chamado no apontamento. */
  empresaId?: string | null;
  chamadoCodigo: string;
  /** Departamento do chamado no momento do apontamento (é por ele que o contrato é consumido). */
  departamento: string;
  minutos: number;
  tecnico: string;
  /** Quando o trabalho aconteceu (ISO). */
  em: string;
  descricao: string;
}

export type NivelConsumo = 'ok' | 'atencao' | 'esgotado';

export const LIMIAR_ATENCAO = 0.8;
export const LIMIAR_ESGOTADO = 1;
export const MAX_MINUTOS_APONTAMENTO = 12 * 60;

export const ROTULO_NIVEL: Record<NivelConsumo, string> = {
  ok: 'Dentro do contratado',
  atencao: 'Atenção: 80% consumido',
  esgotado: 'Horas esgotadas',
};

export const CONTRATOS_PADRAO: Contrato[] = [
  { id: 'ct-financeiro', cliente: 'Financeiro', horasMes: 10, empresaId: 'emp-vetor' },
  { id: 'ct-comercial', cliente: 'Comercial', horasMes: 8, empresaId: 'emp-horizonte' },
  { id: 'ct-administrativo', cliente: 'Administrativo', horasMes: 6, empresaId: 'emp-vetor' },
  { id: 'ct-rh', cliente: 'Recursos Humanos', horasMes: 4, empresaId: 'emp-vitta' },
  { id: 'ct-marketing', cliente: 'Marketing', horasMes: 6, empresaId: 'emp-vitta' },
  { id: 'ct-expedicao', cliente: 'Expedição', horasMes: 4, empresaId: 'emp-horizonte' },
];

/** "AAAA-MM" no relógio de São Paulo. */
export function chaveMes(data: Date): string {
  return chaveData(data).slice(0, 7);
}

/** Apontamentos de exemplo da demonstração, todos no mês corrente e nunca no futuro. */
export function apontamentosExemplo(agora: Date = new Date()): Apontamento[] {
  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1, 9, 0).getTime();
  const quando = (horasAtras: number) => new Date(Math.max(inicioMes, agora.getTime() - horasAtras * 3_600_000)).toISOString();
  const base: Omit<Apontamento, 'id' | 'em'>[] = [
    { chamadoCodigo: 'CH-1048', departamento: 'Financeiro', minutos: 240, tecnico: 'Alex Ribeiro', descricao: 'Recriação do perfil do Outlook e testes' },
    { chamadoCodigo: 'CH-1041', departamento: 'Financeiro', minutos: 270, tecnico: 'Marina Costa', descricao: 'Diagnóstico de desempenho e limpeza de inicialização' },
    { chamadoCodigo: 'CH-1035', departamento: 'Recursos Humanos', minutos: 200, tecnico: 'Marina Costa', descricao: 'Análise da comunicação do relógio de ponto' },
    { chamadoCodigo: 'CH-1046', departamento: 'Recursos Humanos', minutos: 60, tecnico: 'Marina Costa', descricao: 'Liberação de acesso ao sistema de vendas' },
    { chamadoCodigo: 'CH-1043', departamento: 'Comercial', minutos: 45, tecnico: 'Alex Ribeiro', descricao: 'Desbloqueio de conta e orientação' },
    { chamadoCodigo: 'CH-1042', departamento: 'Comercial', minutos: 90, tecnico: 'Beatriz Santos', descricao: 'Ajuste de dispositivos de áudio do Teams' },
    { chamadoCodigo: 'CH-1045', departamento: 'Expedição', minutos: 150, tecnico: 'Rafael Almeida', descricao: 'Troca de cabo e teste do switch' },
  ];
  return base.map((a, i) => ({ ...a, id: `ap-ex-${i + 1}`, em: quando(2 + i * 5) }));
}

export function validarApontamento(minutos: number, descricao: string): string | null {
  if (!Number.isFinite(minutos) || !Number.isInteger(minutos) || minutos <= 0) return 'Informe os minutos trabalhados (número inteiro maior que zero).';
  if (minutos > MAX_MINUTOS_APONTAMENTO) return 'Um apontamento vai até 12 horas (720 min). Divida em mais de um.';
  if (descricao.trim().length < 3) return 'Descreva em poucas palavras o que foi feito.';
  return null;
}

export function novoApontamento(
  chamado: Pick<Chamado, 'codigo' | 'departamento'> & { empresaId?: string | null },
  minutos: number,
  descricao: string,
  tecnico: string,
  agora: Date = new Date(),
  contratoId?: string | null,
): Apontamento {
  return {
    id: `ap-${agora.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    contratoId: contratoId ?? null,
    empresaId: chamado.empresaId ?? null,
    chamadoCodigo: chamado.codigo,
    departamento: chamado.departamento,
    minutos,
    tecnico,
    em: agora.toISOString(),
    descricao: descricao.trim(),
  };
}

export function contratoDoCliente(contratos: Contrato[], cliente: string, empresaId?: string | null): Contrato | null {
  const alvo = cliente.trim().toLowerCase();
  const candidatos = contratos.filter((c) => c.cliente.trim().toLowerCase() === alvo);
  if (empresaId) return candidatos.find((c) => c.empresaId === empresaId) ?? candidatos.find((c) => !c.empresaId) ?? null;
  return candidatos[0] ?? null;
}

export function apontamentosDoMes(apontamentos: Apontamento[], cliente: string, mes: string, contrato?: Contrato): Apontamento[] {
  const alvo = cliente.trim().toLowerCase();
  return apontamentos.filter((a) => {
    if (chaveMes(new Date(a.em)) !== mes) return false;
    // Por id quando o apontamento tem contrato; nome só para dados antigos.
    if (contrato && a.contratoId) return a.contratoId === contrato.id;
    if (contrato?.empresaId && a.empresaId && a.empresaId !== contrato.empresaId) return false;
    return a.departamento.trim().toLowerCase() === alvo;
  });
}

export function minutosDoChamado(apontamentos: Apontamento[], codigo: string): number {
  return apontamentos.filter((a) => a.chamadoCodigo === codigo).reduce((s, a) => s + a.minutos, 0);
}

export function nivelConsumo(usadoMin: number, contratadoMin: number): NivelConsumo {
  // NaN não é "ok": contrato quebrado aparece como esgotado/atenção, não saudável.
  if (!Number.isFinite(usadoMin) || !Number.isFinite(contratadoMin)) return 'esgotado';
  if (contratadoMin <= 0) return usadoMin > 0 ? 'esgotado' : 'ok';
  const pct = usadoMin / contratadoMin;
  if (pct >= LIMIAR_ESGOTADO) return 'esgotado';
  if (pct >= LIMIAR_ATENCAO) return 'atencao';
  return 'ok';
}

export interface SituacaoContrato {
  contrato: Contrato;
  mes: string;
  usadoMin: number;
  contratadoMin: number;
  /** Pode ficar negativo (excedente). */
  saldoMin: number;
  /** 0–∞ (1 = 100%). */
  pct: number;
  nivel: NivelConsumo;
}

export function situacaoContrato(contrato: Contrato, apontamentos: Apontamento[], agora: Date = new Date()): SituacaoContrato {
  const mes = chaveMes(agora);
  const usadoMin = apontamentosDoMes(apontamentos, contrato.cliente, mes, contrato).reduce((s, a) => s + (Number.isFinite(a.minutos) ? Math.max(0, a.minutos) : 0), 0);
  const contratadoMin = Number.isFinite(contrato.horasMes) ? Math.max(0, Math.round(contrato.horasMes * 60)) : 0;
  return {
    contrato,
    mes,
    usadoMin,
    contratadoMin,
    saldoMin: contratadoMin - usadoMin,
    pct: contratadoMin > 0 ? usadoMin / contratadoMin : usadoMin > 0 ? 1 : 0,
    nivel: nivelConsumo(usadoMin, contratadoMin),
  };
}

/**
 * Alerta quando um apontamento faz o contrato cruzar 80% ou 100% no mês.
 * Retorna null se o nível não mudou (não repete o aviso a cada apontamento).
 */
export function alertaAoApontar(
  contrato: Contrato,
  antes: Apontamento[],
  novo: Apontamento,
  agora: Date = new Date(),
): { nivel: Exclude<NivelConsumo, 'ok'>; mensagem: string } | null {
  const a = situacaoContrato(contrato, antes, agora);
  const d = situacaoContrato(contrato, [...antes, novo], agora);
  if (d.nivel === a.nivel || d.nivel === 'ok') return null;
  const pct = Math.round(d.pct * 100);
  if (d.nivel === 'esgotado') {
    return {
      nivel: 'esgotado',
      mensagem: `Contrato de ${contrato.cliente} esgotado: ${formatarMinutos(d.usadoMin)} de ${formatarMinutos(d.contratadoMin)} (${pct}%) neste mês.`,
    };
  }
  return {
    nivel: 'atencao',
    mensagem: `Contrato de ${contrato.cliente} chegou a ${pct}% das horas do mês (saldo ${formatarMinutos(d.saldoMin)}).`,
  };
}

/** 90 → "1 h 30 min"; 45 → "45 min"; 120 → "2 h"; negativos ganham "−". */
export function formatarMinutos(min: number): string {
  if (!Number.isFinite(min)) return '—';
  const sinal = min < 0 ? '−' : '';
  const abs = Math.abs(Math.round(min));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h === 0) return `${sinal}${m} min`;
  return `${sinal}${h} h${m ? ` ${m} min` : ''}`;
}

export function validarContrato(c: Pick<Contrato, 'id' | 'cliente' | 'horasMes'>, existentes: Contrato[]): string | null {
  if (c.cliente.trim().length < 2) return 'Informe o cliente ou departamento.';
  if (!Number.isFinite(c.horasMes) || c.horasMes < 0.5 || c.horasMes > 744) return 'Horas por mês entre 0,5 e 744.';
  const empresa = (c as Contrato).empresaId ?? null;
  if (existentes.some((x) => x.id !== c.id && (x.empresaId ?? null) === empresa && x.cliente.trim().toLowerCase() === c.cliente.trim().toLowerCase()))
    return 'Já existe contrato para esse cliente nesta empresa.';
  return null;
}
