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

export type Escopo = 'demo' | 'conta';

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
      return SERVICOS_PADRAO;
    // Conta real começa sem equipamentos fictícios.
    case 'ativos':
      return escopo === 'demo' ? ativosExemplo(agora) : [];
    case 'regras':
      return REGRAS_PADRAO;
    case 'webhooks':
      return WEBHOOKS_PADRAO;
    case 'caixa':
      return caixaExemplo(agora);
    case 'politica':
      return POLITICA_SLA_PADRAO;
    // Conta real: equipes sem membros fictícios, sem contratos/horas/conversas de exemplo.
    case 'equipes':
      return escopo === 'demo' ? EQUIPES_PADRAO : EQUIPES_PADRAO.map((e) => ({ ...e, membros: [] }));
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
  if (parte === 'politica') {
    const p = valor as PoliticaSla | undefined;
    return Boolean(
      p &&
        (p.modo === 'corrido' || p.modo === 'comercial') &&
        p.expediente &&
        Array.isArray(p.expediente.dias) &&
        Array.isArray(p.expediente.feriados),
    );
  }
  // Lista com null/primitivo (backup adulterado, storage corrompido) derruba
  // a renderização e persiste: exige itens-objeto.
  return Array.isArray(valor) && valor.every((i) => i !== null && typeof i === 'object');
}

/** Lê uma parte só (ex.: conversas, na central de ajuda pública, que não tem o estado do app). */
export function carregarParte<K extends ParteOperacao>(escopo: Escopo, parte: K, agora: Date = new Date()): DadosOperacao[K] {
  const salvo = ler<unknown>(chaveOperacao(escopo, parte));
  return (valido(parte, salvo) ? salvo : padrao(escopo, parte, agora)) as DadosOperacao[K];
}

export function carregarOperacao(escopo: Escopo, agora: Date = new Date()): DadosOperacao {
  const dados = {} as Record<ParteOperacao, unknown>;
  for (const parte of PARTES) {
    const salvo = ler<unknown>(chaveOperacao(escopo, parte));
    dados[parte] = valido(parte, salvo) ? salvo : padrao(escopo, parte, agora);
  }
  // Regra de sistema sempre presente (pode ser desligada, não excluída).
  const regras = dados.regras as Regra[];
  const sistema = REGRAS_PADRAO.find((r) => r.sistema);
  if (sistema && !regras.some((r) => r.id === sistema.id)) dados.regras = [sistema, ...regras];
  return dados as unknown as DadosOperacao;
}

/** Parte e valor de uma chave do storage deste escopo (para sincronizar abas); null se não for desta operação. */
export function lerParteDaChave(escopo: Escopo, chave: string | null, bruto: string | null): { parte: ParteOperacao; valor: unknown } | null {
  if (!chave) return null;
  const parte = PARTES.find((p) => chaveOperacao(escopo, p) === chave);
  if (!parte || bruto === null) return null;
  try {
    const valor = JSON.parse(bruto) as unknown;
    return valido(parte, valor) ? { parte, valor } : null;
  } catch {
    return null;
  }
}

export function salvarParte<K extends ParteOperacao>(escopo: Escopo, parte: K, valor: DadosOperacao[K]): void {
  let v: unknown = valor;
  if (parte === 'execucoes' || parte === 'disparos') v = (valor as unknown[]).slice(0, LIMITE_LOG);
  try {
    localStorage.setItem(chaveOperacao(escopo, parte), JSON.stringify(v));
  } catch {
    /* sem espaço: mantém só em memória nesta sessão */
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
  const salvo = ler<EstatisticasArtigos>(CHAVE_ESTAT);
  if (salvo && typeof salvo === 'object' && !Array.isArray(salvo)) return salvo;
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
