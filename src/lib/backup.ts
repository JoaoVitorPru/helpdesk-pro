// Backup e restauração (onda 4) — pacote JSON versionado, regras puras.
//
// O backup da demonstração guarda chamados + todos os cadastros de operação
// num arquivo só, com versão de formato e resumo do conteúdo. Restaurar
// valida o arquivo antes (formato, versão, contagens) e só substitui depois
// da confirmação — arquivo errado nunca apaga os dados atuais.
//
// Na conta real, o backup de verdade é o do Supabase (backups automáticos do
// plano + pg_dump); a tela documenta isso e o pacote aqui cobre os cadastros
// deste navegador. Nada é enviado para servidor nenhum por esta função.

import { normalizarChamado, type Chamado } from './domain';
import type { DadosOperacao } from './operacao';

export const FORMATO_BACKUP = 'helpdesk-pro-backup';
export const VERSAO_BACKUP = 1;
/** Tetos de restauração: arquivo gigante não pode travar nem estourar o navegador. */
export const LIMITE_BACKUP_BYTES = 10 * 1024 * 1024;
export const LIMITE_CHAMADOS_BACKUP = 5000;

export interface PacoteBackup {
  formato: typeof FORMATO_BACKUP;
  versao: number;
  /** Versão do app que gerou o arquivo. */
  app: string;
  geradoEm: string;
  geradoPor: string;
  escopo: 'demo' | 'conta';
  chamados: Chamado[];
  operacao: DadosOperacao;
}

export interface RegistroBackup {
  id: string;
  em: string;
  por: string;
  tipo: 'exportado' | 'restaurado';
  /** Nome do arquivo (exportado) ou do arquivo restaurado. */
  arquivo: string;
  chamados: number;
  /** Tamanho aproximado do pacote em KB. */
  tamanhoKb: number;
}

export function montarBackup(
  chamados: Chamado[],
  operacao: DadosOperacao,
  quem: string,
  escopo: 'demo' | 'conta',
  appVersao: string,
  agora: Date = new Date(),
): PacoteBackup {
  return {
    formato: FORMATO_BACKUP,
    versao: VERSAO_BACKUP,
    app: appVersao,
    geradoEm: agora.toISOString(),
    geradoPor: quem,
    escopo,
    chamados,
    operacao,
  };
}

export function nomeArquivoBackup(agora: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `helpdesk-pro-backup-${agora.getFullYear()}${p(agora.getMonth() + 1)}${p(agora.getDate())}-${p(agora.getHours())}${p(agora.getMinutes())}.json`;
}

export interface ResumoBackup {
  geradoEm: string;
  geradoPor: string;
  escopo: string;
  app: string;
  chamados: number;
  chamadosAtivos: number;
  problemas: number;
  mudancas: number;
  empresas: number;
  ativos: number;
  macros: number;
  servicos: number;
  regras: number;
  turnosPlantao: number;
}

export function resumirBackup(p: PacoteBackup): ResumoBackup {
  const op = p.operacao as Partial<DadosOperacao>;
  const conta = (lista: unknown) => (Array.isArray(lista) ? lista.length : 0);
  return {
    geradoEm: p.geradoEm,
    geradoPor: p.geradoPor,
    escopo: p.escopo === 'demo' ? 'Demonstração' : 'Conta real (cadastros deste navegador)',
    app: p.app,
    chamados: p.chamados.length,
    chamadosAtivos: p.chamados.filter((c) => c.status === 'aberto' || c.status === 'em_atendimento').length,
    problemas: conta(op.problemas),
    mudancas: conta(op.mudancas),
    empresas: conta(op.empresas),
    ativos: conta(op.ativos),
    macros: conta(op.macros),
    servicos: conta(op.servicos),
    regras: conta(op.regras),
    turnosPlantao: conta(op.plantoes),
  };
}

export type ResultadoValidacao =
  | { ok: true; pacote: PacoteBackup }
  | { ok: false; erro: string };

/**
 * Valida um arquivo de backup antes de restaurar. Recusa: JSON inválido,
 * outro formato, versão futura desconhecida, chamados sem código/título e
 * operação que não seja objeto. Chamados são normalizados (campos novos de
 * versões futuras ganham padrão, como no resto do app).
 */
export function validarBackup(bruto: unknown): ResultadoValidacao {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto))
    return { ok: false, erro: 'Este arquivo não é um backup do HelpDesk Pro.' };
  const p = bruto as Partial<PacoteBackup>;
  if (p.formato !== FORMATO_BACKUP)
    return { ok: false, erro: 'Formato não reconhecido. Escolha um arquivo gerado em “Backup e restauração”.' };
  if (typeof p.versao !== 'number' || p.versao < 1)
    return { ok: false, erro: 'Backup sem versão de formato. Gere um backup novo e tente de novo.' };
  if (p.versao > VERSAO_BACKUP)
    return {
      ok: false,
      erro: `Este backup é da versão ${p.versao} do formato e este app entende até a ${VERSAO_BACKUP}. Atualize o app antes de restaurar.`,
    };
  if (!Array.isArray(p.chamados))
    return { ok: false, erro: 'Backup sem a lista de chamados.' };
  if (p.chamados.length > LIMITE_CHAMADOS_BACKUP)
    return { ok: false, erro: `Backup com chamados demais (${p.chamados.length}). Nada foi alterado.` };
  const STATUS = ['aberto', 'em_atendimento', 'resolvido', 'fechado'];
  const PRIORIDADES = ['baixa', 'media', 'alta', 'critica'];
  const codigos = new Set<string>();
  for (const brutoC of p.chamados) {
    const c = brutoC as Chamado;
    if (
      !c || typeof c !== 'object' || typeof c.codigo !== 'string' || typeof c.titulo !== 'string' ||
      c.titulo.length > 500 || !STATUS.includes(c.status) || !PRIORIDADES.includes(c.prioridade) ||
      (c.comentarios !== undefined && !Array.isArray(c.comentarios)) ||
      (c.anexos !== undefined && !Array.isArray(c.anexos)) ||
      (Array.isArray(c.comentarios) && c.comentarios.length > 1000) ||
      (Array.isArray(c.anexos) && c.anexos.length > 50)
    )
      return { ok: false, erro: 'Backup com chamado inválido. Nada foi alterado.' };
    if (codigos.has(c.codigo))
      return { ok: false, erro: 'Backup com código de chamado duplicado. Nada foi alterado.' };
    codigos.add(c.codigo);
  }
  if (!p.operacao || typeof p.operacao !== 'object' || Array.isArray(p.operacao))
    return { ok: false, erro: 'Backup sem os cadastros de operação.' };
  // Cada cadastro é lista de objetos (ou a política, objeto): item null/
  // primitivo derrubaria a tela a cada abertura depois de restaurado.
  for (const [parte, valor] of Object.entries(p.operacao as unknown as Record<string, unknown>)) {
    if (parte === 'politica') {
      const pol = valor as { expediente?: { feriados?: unknown } } | null;
      if (!pol || typeof pol !== 'object' || !Array.isArray(pol.expediente?.feriados))
        return { ok: false, erro: 'Backup com política de SLA inválida. Nada foi alterado.' };
    } else if (
      !Array.isArray(valor) || valor.length > 5000 ||
      valor.some((i) => i === null || typeof i !== 'object' || Array.isArray(i))
    ) {
      return { ok: false, erro: `Backup com cadastro inválido (${parte}). Nada foi alterado.` };
    }
  }
  return {
    ok: true,
    pacote: {
      formato: FORMATO_BACKUP,
      versao: p.versao,
      app: typeof p.app === 'string' ? p.app : 'desconhecida',
      geradoEm: typeof p.geradoEm === 'string' ? p.geradoEm : new Date().toISOString(),
      geradoPor: typeof p.geradoPor === 'string' ? p.geradoPor : 'desconhecido',
      escopo: p.escopo === 'conta' ? 'conta' : 'demo',
      chamados: (p.chamados as Chamado[]).map(normalizarChamado),
      operacao: p.operacao as DadosOperacao,
    },
  };
}

export function analisarTextoBackup(texto: string): ResultadoValidacao {
  if (texto.length > LIMITE_BACKUP_BYTES)
    return { ok: false, erro: 'Arquivo de backup grande demais (máx. 10 MB). Nada foi alterado.' };
  try {
    return validarBackup(JSON.parse(texto) as unknown);
  } catch {
    return { ok: false, erro: 'Não consegui ler este arquivo como JSON. Confira se é o backup certo.' };
  }
}

export function novoRegistroBackup(
  tipo: RegistroBackup['tipo'],
  por: string,
  arquivo: string,
  chamados: number,
  tamanhoBytes: number,
  agora: Date = new Date(),
): RegistroBackup {
  return {
    id: `bk-${agora.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    em: agora.toISOString(),
    por,
    tipo,
    arquivo,
    chamados,
    tamanhoKb: Math.max(1, Math.round(tamanhoBytes / 1024)),
  };
}

/** Histórico limitado aos 30 registros mais recentes (mais novo primeiro). */
export function anexarRegistroBackup(lista: RegistroBackup[], registro: RegistroBackup): RegistroBackup[] {
  return [registro, ...lista].slice(0, 30);
}
