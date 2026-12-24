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
import { SPEC_OPERACAO, limparChamados, limparParteOperacao } from './validacao';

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
  /** Soma de verificação do conteúdo (detecta arquivo adulterado/corrompido). */
  checksum?: string;
}

/** FNV-1a simples sobre o conteúdo — integridade, não assinatura. */
export function checksumBackup(chamados: unknown, operacao: unknown, geradoEm: string): string {
  const texto = JSON.stringify({ chamados, operacao, geradoEm });
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** Idade do backup em dias (null se a data não presta). */
export function idadeBackupDias(geradoEm: string, agora: Date = new Date()): number | null {
  const t = new Date(geradoEm).getTime();
  return Number.isFinite(t) ? Math.floor((agora.getTime() - t) / 86_400_000) : null;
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
  const geradoEm = agora.toISOString();
  return {
    formato: FORMATO_BACKUP,
    versao: VERSAO_BACKUP,
    app: appVersao,
    geradoEm,
    geradoPor: quem,
    escopo,
    chamados,
    operacao,
    checksum: checksumBackup(chamados, operacao, geradoEm),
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
  cargos: number;
  atribuicoesCargo: number;
  caixa: number;
  conversas: number;
  aprovacoes: number;
  contratos: number;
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
    chamadosAtivos: p.chamados.filter((c) => c.status === 'aberto' || c.status === 'em_atendimento' || c.status === 'aguardando_solicitante').length,
    problemas: conta(op.problemas),
    mudancas: conta(op.mudancas),
    empresas: conta(op.empresas),
    ativos: conta(op.ativos),
    macros: conta(op.macros),
    servicos: conta(op.servicos),
    regras: conta(op.regras),
    turnosPlantao: conta(op.plantoes),
    cargos: conta(op.cargos),
    atribuicoesCargo: conta(op.atribuicoesCargo),
    caixa: conta(op.caixa),
    conversas: conta(op.conversas),
    aprovacoes: conta(op.aprovacoes),
    contratos: conta(op.contratos),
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
  // Contrato: NUNCA lança (objeto cíclico/getter hostil viram {ok:false}).
  try {
    return validarBackupInterno(bruto);
  } catch {
    return { ok: false, erro: 'Este arquivo não pôde ser lido como backup. Nada foi alterado.' };
  }
}

function validarBackupInterno(bruto: unknown): ResultadoValidacao {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto))
    return { ok: false, erro: 'Este arquivo não é um backup do HelpDesk Pro.' };
  const p = bruto as Partial<PacoteBackup>;
  if (p.formato !== FORMATO_BACKUP)
    return { ok: false, erro: 'Formato não reconhecido. Escolha um arquivo gerado em “Backup e restauração”.' };
  if (typeof p.versao !== 'number' || !Number.isInteger(p.versao) || p.versao < 1)
    return { ok: false, erro: 'Backup sem versão de formato. Gere um backup novo e tente de novo.' };
  if (p.versao > VERSAO_BACKUP)
    return {
      ok: false,
      erro: `Este backup é da versão ${p.versao} do formato e este app entende até a ${VERSAO_BACKUP}. Atualize o app antes de restaurar.`,
    };
  if (typeof p.geradoEm === 'string') {
    const idade = idadeBackupDias(p.geradoEm);
    if (idade === null || idade < -1)
      return { ok: false, erro: 'Backup com data de geração inválida ou no futuro. Nada foi alterado.' };
  }
  if (!Array.isArray(p.chamados))
    return { ok: false, erro: 'Backup sem a lista de chamados.' };
  if (p.chamados.length > LIMITE_CHAMADOS_BACKUP)
    return { ok: false, erro: `Backup com chamados demais (${p.chamados.length}). Nada foi alterado.` };
  // Orçamento de nós GLOBAL do pacote (antes cada parte ganhava 400k novos).
  const orcamento = { nos: 0 };
  const chamadosLimpos = limparChamados(p.chamados, orcamento);
  if (!chamadosLimpos.ok)
    return { ok: false, erro: `Backup com chamado inválido (${chamadosLimpos.erro}). Nada foi alterado.` };
  if (!p.operacao || typeof p.operacao !== 'object' || Array.isArray(p.operacao))
    return { ok: false, erro: 'Backup sem os cadastros de operação.' };
  const opBruta = p.operacao as unknown as Record<string, unknown>;
  // Parcial é recusado explicitamente: restaurar metade apagaria o resto.
  // 'roteamento' (8.1), 'onda2' (8.2) e 'onda3' (8.3): backup antigo sem eles restaura com o padrão.
  const faltando = Object.keys(SPEC_OPERACAO).filter(
    (parte) => parte !== 'roteamento' && parte !== 'onda2' && parte !== 'onda3' && parte !== 'onda4' && parte !== 'onda5' && !(parte in opBruta),
  );
  if (faltando.length)
    return {
      ok: false,
      erro: `Backup parcial: faltam os cadastros ${faltando.join(', ')}. Nada foi alterado; gere um backup completo.`,
    };
  const operacao = {} as Record<string, unknown>;
  for (const parte of Object.keys(SPEC_OPERACAO)) {
    if (parte === 'roteamento' && !(parte in opBruta)) {
      operacao[parte] = { ativo: false, estrategia: 'carga', limitePorTecnico: null, ultimoAtribuido: null, habilidades: [] };
      continue;
    }
    if (parte === 'onda2' && !(parte in opBruta)) {
      operacao[parte] = { lembreteDias: 2, autoFecharDias: 7, olaHorasPorEquipe: [], camposPersonalizados: [] };
      continue;
    }
    if (parte === 'onda3' && !(parte in opBruta)) {
      operacao[parte] = { artigos: [], buscasSemResultado: [], avaliacoes: [], tarefasLoop: [], permissaoConhecimentoAplicada: false };
      continue;
    }
    if (parte === 'onda4' && !(parte in opBruta)) {
      operacao[parte] = { servicos: [], incidentes: [], historico: [], itensCmdb: [], relacionamentos: [], vinculosCmdb: [], ordens: [], solicitantes: [], permissoesAplicadas: false };
      continue;
    }
    if (parte === 'onda5' && !(parte in opBruta)) {
      operacao[parte] = { assistenteDesligadoEm: [], onboarding: {}, correlacoesRecusadas: [], retencao: { ativa: false, meses: 24, acao: 'anonimizar' }, migracaoAplicada: false };
      continue;
    }
    const r = limparParteOperacao(parte, opBruta[parte], orcamento);
    if (!r.ok)
      return { ok: false, erro: `Backup com cadastro inválido (${r.erro}). Nada foi alterado.` };
    operacao[parte] = r.valor;
  }
  // Checksum por último, sobre o conteúdo bruto já validado estruturalmente
  // (antes rodava sobre dado não validado e lançava em objeto cíclico).
  if (typeof p.checksum === 'string' && p.checksum &&
      p.checksum !== checksumBackup(p.chamados, p.operacao, typeof p.geradoEm === 'string' ? p.geradoEm : ''))
    return { ok: false, erro: 'A soma de verificação não confere: o arquivo foi alterado ou corrompido. Nada foi alterado.' };
  return {
    ok: true,
    pacote: {
      formato: FORMATO_BACKUP,
      versao: p.versao,
      app: typeof p.app === 'string' ? p.app.slice(0, 32) : 'desconhecida',
      geradoEm: typeof p.geradoEm === 'string' ? p.geradoEm : new Date().toISOString(),
      geradoPor: typeof p.geradoPor === 'string' ? p.geradoPor.slice(0, 200) : 'desconhecido',
      escopo: p.escopo === 'conta' ? 'conta' : 'demo',
      chamados: (chamadosLimpos.valor as unknown as Chamado[]).map(normalizarChamado),
      operacao: operacao as unknown as DadosOperacao,
      checksum: typeof p.checksum === 'string' ? p.checksum : undefined,
    },
  };
}

export function analisarTextoBackup(texto: string): ResultadoValidacao {
  if (typeof texto !== 'string' || new Blob([texto]).size > LIMITE_BACKUP_BYTES)
    return { ok: false, erro: 'Arquivo de backup grande demais (máx. 10 MB). Nada foi alterado.' };
  const semBom = texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
  try {
    return validarBackup(JSON.parse(semBom) as unknown);
  } catch {
    return { ok: false, erro: 'Não consegui ler este arquivo como JSON do HelpDesk Pro. Confira se é o backup certo (arquivo .json gerado em “Backup e restauração”).' };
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
