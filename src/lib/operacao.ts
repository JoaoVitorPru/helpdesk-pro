// Persistência dos cadastros de operação (macros, catálogo, ativos, regras,
// webhooks, auditoria, caixa de e-mail, expediente e estatísticas da central de
// ajuda) no localStorage. Escopo 'demo' = demonstração; 'conta' = cadastros
// deste navegador quando a pessoa usa a conta real (ver supabase/v4.sql para
// levá-los ao banco).

import { ARTIGOS } from './artigos';
import { ativosExemplo, type Ativo } from './ativos';
import { anexarAuditoria, type RegistroAuditoria } from './auditoria';
import { SERVICOS_PADRAO, type Servico } from './catalogo';
import { POLITICA_SLA_PADRAO, type PoliticaSla } from './domain';
import { caixaExemplo, type ItemCaixa } from './email';
import { estatisticasIniciais, type EstatisticasArtigos } from './helpcenter';
import { MACROS_PADRAO, type Macro } from './macros';
import { REGRAS_PADRAO, type ExecucaoRegra, type Regra } from './regras';
import { WEBHOOKS_PADRAO, type DisparoWebhook, type Webhook } from './webhooks';
import { EQUIPES_PADRAO, type AtribuicaoEquipe, type Equipe } from './equipes';
import { CONTRATOS_PADRAO, apontamentosExemplo, type Apontamento, type Contrato } from './contratos';
import type { Aprovacao } from './aprovacoes';
import { conversaSimulada, type Conversa } from './chat';
import { VISOES_PADRAO, type VisaoRelatorio } from './relatorios';
import { EMPRESA_CONTA_REAL, EMPRESAS_PADRAO, type Empresa } from './empresas';
import type { ConexaoIntegracao } from './marketplace';
import { mudancasExemplo, problemasExemplo, type Mudanca, type Problema } from './itil';
import { plantaoExemplo, type TurnoPlantao } from './plantao';
import { ATRIBUICOES_CARGO_PADRAO, CARGOS_PADRAO, type AtribuicaoCargo, type Cargo } from './permissoes';
import type { RegistroBackup } from './backup';
import { limparParteOperacao } from './validacao';
import { quarentenar } from './armazenamento';
import { completarFeriados } from './expediente';
import { ROTEAMENTO_PADRAO, type ConfigRoteamento } from './fila';
import { CONFIG_ONDA2_PADRAO, type ConfigOnda2 } from './onda2';
import { DADOS_ONDA3_VAZIO, dadosOnda3Exemplo, type DadosOnda3 } from './onda3';
import { dadosOnda4Exemplo, dadosOnda4Padrao, type DadosOnda4 } from './onda4';
import { DADOS_ONDA5_PADRAO, EQUIPES_ESM, SERVICOS_ESM, type DadosOnda5 } from './onda5';

/** Demo compartilhada; conta real é POR USUÁRIO (id), nunca genérica. */
export type Escopo = 'demo' | `conta:${string}`;
export const escopoDaConta = (usuarioId: string): Escopo => `conta:${usuarioId}`;

export interface DadosOperacao {
  macros: Macro[];
  servicos: Servico[];
  ativos: Ativo[];
  regras: Regra[];
  execucoes: ExecucaoRegra[];
  webhooks: Webhook[];
  disparos: DisparoWebhook[];
  auditoria: RegistroAuditoria[];
  caixa: ItemCaixa[];
  politica: PoliticaSla;
  // 5.0 — Onda 2
  equipes: Equipe[];
  atribuicoes: AtribuicaoEquipe[];
  contratos: Contrato[];
  apontamentos: Apontamento[];
  aprovacoes: Aprovacao[];
  conversas: Conversa[];
  visoesRelatorio: VisaoRelatorio[];
  // 6.0 — Onda 3
  empresas: Empresa[];
  integracoesConectadas: ConexaoIntegracao[];
  // 7.0 — Onda 4
  problemas: Problema[];
  mudancas: Mudanca[];
  plantoes: TurnoPlantao[];
  cargos: Cargo[];
  atribuicoesCargo: AtribuicaoCargo[];
  backups: RegistroBackup[];
  // 8.1 — Onda 1 (fila madura)
  roteamento: ConfigRoteamento;
  // 8.2 — Onda 2 (aguardando solicitante, OLA, campos personalizados)
  onda2: ConfigOnda2;
  // 8.3 — Onda 3 (base governada, NPS/CES, loop; AutoQA/VoC são cálculo)
  onda3: DadosOnda3;
  // 8.4 — Onda 4 (status, widget, CMDB, campo, fluxo visual, importação CSV)
  onda4: DadosOnda4;
  // 8.5 — Onda 5 (assistente governado, correlação, ESM, retenção, onboarding)
  onda5: DadosOnda5;
}

export type ParteOperacao = keyof DadosOperacao;

const PREFIXO = 'helpdesk-pro-v4';
const CHAVE_ESTAT = `${PREFIXO}:ajuda:estatisticas`;
export const LIMITE_LOG = 300;

export const chaveOperacao = (escopo: Escopo, parte: ParteOperacao) => `${PREFIXO}:${escopo}:${parte}`;

function padrao(escopo: Escopo, parte: ParteOperacao, agora: Date): DadosOperacao[ParteOperacao] {
  switch (parte) {
    case 'macros':
      return MACROS_PADRAO;
    case 'servicos':
      return [...SERVICOS_PADRAO, ...SERVICOS_ESM];
    // Conta real começa sem equipamentos fictícios.
    case 'ativos':
      return escopo === 'demo' ? ativosExemplo(agora) : [];
    case 'regras':
      return REGRAS_PADRAO;
    case 'webhooks':
      return WEBHOOKS_PADRAO;
    case 'caixa':
      return escopo === 'demo' ? caixaExemplo(agora) : []; // conta real sem e-mail fictício
    case 'politica':
      return POLITICA_SLA_PADRAO;
    // Conta real: equipes sem membros fictícios, sem contratos/horas/conversas de exemplo.
    case 'equipes':
      return escopo === 'demo' ? [...EQUIPES_PADRAO, ...EQUIPES_ESM] : [...EQUIPES_PADRAO, ...EQUIPES_ESM].map((e) => ({ ...e, membros: [] }));
    case 'contratos':
      return escopo === 'demo' ? CONTRATOS_PADRAO : [];
    case 'apontamentos':
      return escopo === 'demo' ? apontamentosExemplo(agora) : [];
    case 'conversas':
      return escopo === 'demo' ? [conversaSimulada(new Date(agora.getTime() - 4 * 60_000))] : [];
    case 'visoesRelatorio':
      return VISOES_PADRAO;
    // Conta real: uma empresa só, sem clientes fictícios.
    case 'empresas':
      return escopo === 'demo' ? EMPRESAS_PADRAO : EMPRESA_CONTA_REAL;
    // Conta real: sem problema/mudança/plantão fictícios; cargos começam no padrão.
    case 'problemas':
      return escopo === 'demo' ? problemasExemplo(agora) : [];
    case 'mudancas':
      return escopo === 'demo' ? mudancasExemplo(agora) : [];
    case 'plantoes':
      return escopo === 'demo' ? plantaoExemplo(agora) : [];
    case 'roteamento':
      // Conta real: sem habilidades de pessoas fictícias.
      return escopo === 'demo' ? ROTEAMENTO_PADRAO : { ...ROTEAMENTO_PADRAO, habilidades: [] };
    case 'onda2':
      return CONFIG_ONDA2_PADRAO;
    case 'onda3':
      // Conta real: sem busca/avaliação/tarefa de exemplo.
      return escopo === 'demo' ? dadosOnda3Exemplo(agora) : DADOS_ONDA3_VAZIO;
    case 'onda4':
      // Conta real: serviços padrão operando; sem incidente/ordem/CMDB fictícios.
      return escopo === 'demo' ? dadosOnda4Exemplo(agora) : dadosOnda4Padrao(agora);
    case 'onda5':
      return DADOS_ONDA5_PADRAO;
    case 'cargos':
      return CARGOS_PADRAO;
    case 'atribuicoesCargo':
      return escopo === 'demo' ? ATRIBUICOES_CARGO_PADRAO : [];
    default:
      return [];
  }
}

const PARTES: ParteOperacao[] = [
  'macros',
  'servicos',
  'ativos',
  'regras',
  'execucoes',
  'webhooks',
  'disparos',
  'auditoria',
  'caixa',
  'politica',
  'equipes',
  'atribuicoes',
  'contratos',
  'apontamentos',
  'aprovacoes',
  'conversas',
  'visoesRelatorio',
  'empresas',
  'integracoesConectadas',
  'problemas',
  'mudancas',
  'plantoes',
  'cargos',
  'atribuicoesCargo',
  'backups',
  'roteamento',
  'onda2',
  'onda3',
  'onda4',
  'onda5',
];

function ler<T>(chave: string): T | undefined {
  try {
    const bruto = localStorage.getItem(chave);
    return bruto ? (JSON.parse(bruto) as T) : undefined;
  } catch {
    return undefined;
  }
}

export function valido(parte: ParteOperacao, valor: unknown): boolean {
  // Mesma validação profunda do backup: tipo/enum/data/contador/teto errados
  // no storage caem no padrão em vez de derrubar a tela a cada abertura.
  return limparParteOperacao(parte, valor).ok;
}

/** Valor limpo (sem campos desconhecidos) ou undefined se inválido. */
export function limparParte<K extends ParteOperacao>(parte: K, valor: unknown): DadosOperacao[K] | undefined {
  const r = limparParteOperacao<DadosOperacao[K]>(parte, valor);
  return r.ok ? r.valor : undefined;
}

/** Lê uma parte só (ex.: conversas, na central de ajuda pública, que não tem o estado do app). */
export function carregarParte<K extends ParteOperacao>(escopo: Escopo, parte: K, agora: Date = new Date()): DadosOperacao[K] {
  const chave = chaveOperacao(escopo, parte);
  let bruto: string | null = null;
  try { bruto = localStorage.getItem(chave); } catch { /* ignora */ }
  const salvo = ler<unknown>(chave);
  const limpo = salvo === undefined ? undefined : limparParte(parte, salvo);
  if (bruto && limpo === undefined) quarentenar(chave, bruto);
  const valor = (limpo ?? padrao(escopo, parte, agora)) as DadosOperacao[K];
  if (parte === 'politica') {
    const p = valor as PoliticaSla;
    return { ...p, expediente: completarFeriados(p.expediente, agora) } as DadosOperacao[K];
  }
  return valor;
}

export function carregarOperacao(escopo: Escopo, agora: Date = new Date()): DadosOperacao {
  const dados = {} as Record<ParteOperacao, unknown>;
  for (const parte of PARTES) {
    dados[parte] = carregarParte(escopo, parte, agora);
  }
  // Regra de sistema sempre presente (pode ser desligada, não excluída).
  const regras = dados.regras as Regra[];
  const sistema = REGRAS_PADRAO.find((r) => r.sistema);
  if (sistema && !regras.some((r) => r.id === sistema.id)) dados.regras = [sistema, ...regras];
  // Migração v8.3 (uma vez): cargos salvos antes da permissão
  // conhecimento.gerenciar ganham o padrão novo (sênior e técnico). O marcador
  // impede re-adicionar se o admin remover depois de propósito.
  const onda3 = dados.onda3 as DadosOnda3;
  if (!onda3.permissaoConhecimentoAplicada) {
    const cargos = dados.cargos as DadosOperacao['cargos'];
    const migrados = cargos.map((c) =>
      (c.id === 'tecnico_senior' || c.id === 'tecnico') && !c.permissoes.includes('conhecimento.gerenciar')
        ? { ...c, permissoes: [...c.permissoes, 'conhecimento.gerenciar' as const] }
        : c,
    );
    dados.cargos = migrados;
    dados.onda3 = { ...onda3, permissaoConhecimentoAplicada: true };
    salvarParte(escopo, 'cargos', migrados);
    salvarParte(escopo, 'onda3', dados.onda3 as DadosOnda3);
  }
  // Migração v8.4 (uma vez): permissões status/campo/cmdb/importação nos
  // cargos salvos, no padrão novo (sênior tudo; técnico campo+CMDB;
  // atendente campo). Marcador impede re-adicionar se o admin remover.
  const onda4 = dados.onda4 as DadosOnda4;
  if (!onda4.permissoesAplicadas) {
    const novas: Record<string, string[]> = {
      tecnico_senior: ['status.gerenciar', 'campo.gerenciar', 'cmdb.gerenciar', 'importacao.gerenciar'],
      tecnico: ['campo.gerenciar', 'cmdb.gerenciar'],
      atendente: ['campo.gerenciar'],
    };
    const cargos = dados.cargos as DadosOperacao['cargos'];
    const migrados = cargos.map((c) => {
      const add = (novas[c.id] ?? []).filter((p) => !c.permissoes.includes(p as never));
      return add.length ? { ...c, permissoes: [...c.permissoes, ...(add as typeof c.permissoes)] } : c;
    });
    dados.cargos = migrados;
    dados.onda4 = { ...onda4, permissoesAplicadas: true };
    salvarParte(escopo, 'cargos', migrados);
    salvarParte(escopo, 'onda4', dados.onda4 as DadosOnda4);
  }
  // Migração v8.5 (uma vez): permissões do assistente/retenção no sênior,
  // serviços ESM (RH/Facilities/Financeiro) e filas dessas áreas nos
  // cadastros já salvos. O marcador impede re-adicionar o que o admin
  // remover de propósito depois.
  const onda5 = dados.onda5 as DadosOnda5;
  if (!onda5.migracaoAplicada) {
    const cargos = dados.cargos as DadosOperacao['cargos'];
    const migrados = cargos.map((c) => {
      if (c.id !== 'tecnico_senior') return c;
      const add = (['assistente.gerenciar', 'retencao.gerenciar'] as const).filter((p) => !c.permissoes.includes(p));
      return add.length ? { ...c, permissoes: [...c.permissoes, ...add] } : c;
    });
    dados.cargos = migrados;
    const servicos = dados.servicos as DadosOperacao['servicos'];
    const faltamServicos = SERVICOS_ESM.filter((sv) => !servicos.some((x) => x.id === sv.id));
    if (faltamServicos.length) dados.servicos = [...servicos, ...faltamServicos];
    const equipes = dados.equipes as DadosOperacao['equipes'];
    const faltamEquipes = EQUIPES_ESM.filter((eq) => !equipes.some((x) => x.id === eq.id));
    if (faltamEquipes.length) dados.equipes = [...equipes, ...faltamEquipes];
    dados.onda5 = { ...onda5, migracaoAplicada: true };
    salvarParte(escopo, 'cargos', migrados);
    salvarParte(escopo, 'servicos', dados.servicos as DadosOperacao['servicos']);
    salvarParte(escopo, 'equipes', dados.equipes as DadosOperacao['equipes']);
    salvarParte(escopo, 'onda5', dados.onda5 as DadosOnda5);
  }
  return dados as unknown as DadosOperacao;
}

/** Parte e valor de uma chave do storage deste escopo (para sincronizar abas); null se não for desta operação. */
export function lerParteDaChave(escopo: Escopo, chave: string | null, bruto: string | null): { parte: ParteOperacao; valor: unknown } | null {
  if (!chave) return null;
  const parte = PARTES.find((p) => chaveOperacao(escopo, p) === chave);
  if (!parte || bruto === null) return null;
  try {
    const valor = limparParte(parte, JSON.parse(bruto) as unknown);
    return valor !== undefined ? { parte, valor } : null;
  } catch {
    return null;
  }
}

let aoFalharSalvar: ((parte: string) => void) | null = null;
/** App registra aqui o aviso ao usuário quando o storage está cheio. */
export function definirAvisoQuota(fn: ((parte: string) => void) | null): void {
  aoFalharSalvar = fn;
}

/** Teto de bytes por parte gravada (localStorage inteiro costuma ser ~5 MB). */
export const MAX_BYTES_PARTE = 4_500_000;
/** Podas por parte na escrita: crescimento sem teto travava/estourava a quota. */
const PODA_PARTE: Partial<Record<ParteOperacao, number>> = {
  execucoes: LIMITE_LOG, disparos: LIMITE_LOG, auditoria: 1_000, backups: 30,
  caixa: 1_000, conversas: 500,
};

/** Estimativa barata de tamanho serializado, com saída antecipada no teto. */
export function estimarBytes(valor: unknown, teto = MAX_BYTES_PARTE): number {
  let total = 0;
  const pilha: unknown[] = [valor];
  let nos = 0;
  while (pilha.length) {
    const v = pilha.pop();
    if (++nos > 500_000) return teto + 1;
    if (typeof v === 'string') total += v.length + 2;
    else if (Array.isArray(v)) { total += 2; for (const item of v) pilha.push(item); }
    else if (v && typeof v === 'object') {
      for (const [k, item] of Object.entries(v)) { total += k.length + 4; pilha.push(item); }
    } else total += 8;
    if (total > teto) return total;
  }
  return total;
}

export function salvarParte<K extends ParteOperacao>(escopo: Escopo, parte: K, valor: DadosOperacao[K]): boolean {
  let v: unknown = valor;
  const poda = PODA_PARTE[parte];
  if (poda && Array.isArray(v) && v.length > poda) {
    // Caixa: descarta primeiro os já processados mais antigos; demais
    // partes podadas já são "mais recentes primeiro" ou logs.
    if (parte === 'caixa') {
      const itens = v as { estado?: string }[];
      const novos = itens.filter((i) => i.estado === 'novo');
      const resto = itens.filter((i) => i.estado !== 'novo');
      v = [...novos, ...resto].slice(0, poda);
    } else if (parte === 'conversas') v = (v as unknown[]).slice(-poda);
    else v = (v as unknown[]).slice(0, poda);
  }
  // Valida/limpa na ESCRITA (tetos por campo, bidi fora): o que grava é
  // exatamente o que a leitura aceita — sem divergência escrita×leitura.
  const limpo = limparParte(parte, v);
  if (limpo === undefined) { aoFalharSalvar?.(parte); return false; }
  if (estimarBytes(limpo) > MAX_BYTES_PARTE) { aoFalharSalvar?.(parte); return false; }
  try {
    localStorage.setItem(chaveOperacao(escopo, parte), JSON.stringify(limpo));
    return true;
  } catch {
    aoFalharSalvar?.(parte);
    return false;
  }
}

/** Apaga TODOS os cadastros locais de um escopo (logout da conta real). */
export function limparEscopo(escopo: Escopo): void {
  for (const parte of PARTES) {
    try { localStorage.removeItem(chaveOperacao(escopo, parte)); } catch { /* ignora */ }
  }
  // Legado genérico 'conta' (antes de ser por usuário): nunca reaproveitar.
  for (const parte of PARTES) {
    try { localStorage.removeItem(`${PREFIXO}:conta:${parte}`); } catch { /* ignora */ }
  }
}

/** Volta os cadastros de operação do escopo aos dados de exemplo. */
export function restaurarOperacao(escopo: Escopo, agora: Date = new Date()): DadosOperacao {
  for (const parte of PARTES) {
    try {
      localStorage.removeItem(chaveOperacao(escopo, parte));
    } catch {
      /* ignora */
    }
  }
  return carregarOperacao(escopo, agora);
}

/** Registra na auditoria direto no storage (para quem não tem o estado React à mão). */
export function auditarNoStorage(escopo: Escopo, registros: RegistroAuditoria[]): RegistroAuditoria[] {
  const atual = ler<RegistroAuditoria[]>(chaveOperacao(escopo, 'auditoria'));
  const lista = anexarAuditoria(Array.isArray(atual) ? atual : [], registros);
  salvarParte(escopo, 'auditoria', lista);
  return lista;
}

// ---- Central de ajuda (pública, sem escopo de login) ----------------------

export function carregarEstatisticas(agora: Date = new Date()): EstatisticasArtigos {
  const salvo = ler<Record<string, unknown>>(CHAVE_ESTAT);
  if (salvo && typeof salvo === 'object' && !Array.isArray(salvo)) {
    const limpo: EstatisticasArtigos = {};
    for (const [id, v] of Object.entries(salvo).slice(0, 500)) {
      if (id === '__proto__' || id === 'constructor' || id === 'prototype') continue;
      if (!v || typeof v !== 'object') continue;
      const e = v as Record<string, unknown>;
      const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.min(1_000_000, Math.floor(x)) : 0);
      limpo[id] = {
        visualizacoes: num(e.visualizacoes),
        util: num(e.util),
        naoUtil: num(e.naoUtil),
        ultimaVisualizacao: typeof e.ultimaVisualizacao === 'string' ? e.ultimaVisualizacao : null,
        revisadoEm: typeof e.revisadoEm === 'string' ? e.revisadoEm : agora.toISOString().slice(0, 10),
      };
    }
    if (Object.keys(limpo).length) return { ...estatisticasIniciais(ARTIGOS, agora), ...limpo };
  }
  return estatisticasIniciais(ARTIGOS, agora);
}

export function salvarEstatisticas(stats: EstatisticasArtigos): void {
  try {
    localStorage.setItem(CHAVE_ESTAT, JSON.stringify(stats));
  } catch {
    /* ignora */
  }
}

export function restaurarEstatisticas(agora: Date = new Date()): EstatisticasArtigos {
  try {
    localStorage.removeItem(CHAVE_ESTAT);
  } catch {
    /* ignora */
  }
  return carregarEstatisticas(agora);
}

/** Todas as chaves que a demo usa, para "apagar meus dados" e para a exportação de preferências. */
export function chavesDaDemo(): string[] {
  const chaves: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('helpdesk-pro')) chaves.push(k);
    }
  } catch {
    /* ignora */
  }
  return chaves;
}
