// Cadastros da operação no banco (v8.8, tabelas de supabase/v16-completude.sql
// + empresas da v6): equipes/membros/fila do chamado, ativos, catálogo,
// macros, regras/execuções, aprovações/etapas, contratos/apontamentos, caixa
// de e-mail, política de SLA/feriados/SLA por empresa/OLA/campos, roteamento/
// habilidades, matriz de cargos, visões, webhooks (config, sem segredo),
// integrações, registros de backup, auditoria do app, empresas — e o pessoal
// (filtros salvos, notificações lidas, voto de artigo).
//
// Regras que valem para tudo aqui:
// - Quem escreve é a RLS por cargo; podeEnviarParte (sincronizacao.ts)
//   espelha a matriz para não enfileirar o que o banco recusaria.
// - Envio é upsert do estado local da parte; remoção só pela operação
//   explícita 'apagar' do outbox. Conjuntos que são a própria configuração
//   (membros de uma equipe, feriados, OLA, habilidades) são substituídos
//   como um todo porque editar a lista É a edição — sempre atrás da mescla
//   de 3 vias do useOperacao, que não deixa espelho velho mandar.
// - Nome de pessoa ⇄ uuid de perfil: membro/habilidade/apontamento só sobe
//   se a pessoa tem conta (perfil). Sem conta, fica local com aviso —
//   nunca inventa usuário.
// - Logs (execuções, apontamentos, caixa, backups, auditoria) casam por
//   chave natural, porque o id do banco é uuid gerado lá e o local é outro.

import type { Aprovacao } from './aprovacoes';
import { estadoAprovacao } from './aprovacoes';
import type { Ativo } from './ativos';
import { TIPOS_ATIVO } from './ativos';
import type { RegistroAuditoria } from './auditoria';
import type { RegistroBackup } from './backup';
import type { Servico } from './catalogo';
import type { Contrato, Apontamento } from './contratos';
import { CATEGORIAS, PRIORIDADES, type Categoria, type FiltroSalvo, type PoliticaSla, type Prioridade } from './domain';
import type { ItemCaixa } from './email';
import type { Empresa } from './empresas';
import { PLANOS_EMPRESA } from './empresas';
import type { AtribuicaoEquipe, Equipe } from './equipes';
import type { ConfigRoteamento } from './fila';
import type { Macro } from './macros';
import type { ConexaoIntegracao } from './marketplace';
import type { ConfigOnda2 } from './onda2';
import type { DadosOperacao } from './operacao';
import type { Cargo } from './permissoes';
import { PERMISSOES, type Permissao } from './permissoes';
import type { ExecucaoRegra, Regra } from './regras';
import type { VisaoRelatorio } from './relatorios';
import {
  ehUuid,
  erroPermanenteBanco,
  novoResultadoEnvio,
  podeEnviarParte,
  selecionar,
  strBanco,
  upsertLote,
  type Linha,
  type ResultadoEnvio,
  type UsuarioSync,
} from './sincronizacao';
import { comTimeout, supabase } from './supabase';
import type { Webhook } from './webhooks';

export type ParteV16 =
  | 'equipes' | 'atribuicoes' | 'ativos' | 'servicos' | 'macros' | 'regras'
  | 'execucoes' | 'aprovacoes' | 'contratos' | 'apontamentos' | 'caixa'
  | 'politica' | 'onda2' | 'roteamento' | 'cargos' | 'visoesRelatorio'
  | 'webhooks' | 'integracoesConectadas' | 'backups' | 'auditoria' | 'empresas';

export const PARTES_V16: ParteV16[] = [
  'empresas', 'equipes', 'atribuicoes', 'ativos', 'servicos', 'macros',
  'regras', 'execucoes', 'aprovacoes', 'contratos', 'apontamentos', 'caixa',
  'politica', 'onda2', 'roteamento', 'cargos', 'visoesRelatorio', 'webhooks',
  'integracoesConectadas', 'backups', 'auditoria',
];

/** Partes que o solicitante lê no banco (o resto é interno da equipe). */
export const PARTES_V16_SOLICITANTE: ParteV16[] = ['empresas', 'servicos', 'politica', 'cargos', 'aprovacoes'];

/** Tabela de remoção explícita por parte (null = trilha/sem delete na RLS). */
export const TABELA_APAGAR_V16: Partial<Record<ParteV16, { tabela: string; coluna?: string; rotulo: string }>> = {
  equipes: { tabela: 'equipes', rotulo: 'equipes' },
  atribuicoes: { tabela: 'chamado_equipe', coluna: 'chamado_id', rotulo: 'fila do chamado' },
  ativos: { tabela: 'ativos', rotulo: 'ativos' },
  servicos: { tabela: 'servicos_catalogo', rotulo: 'catálogo de serviços' },
  macros: { tabela: 'macros', rotulo: 'macros' },
  regras: { tabela: 'regras_automacao', rotulo: 'regras de automação' },
  contratos: { tabela: 'contratos', rotulo: 'contratos' },
  visoesRelatorio: { tabela: 'visoes_relatorio', rotulo: 'visões de relatório' },
  webhooks: { tabela: 'webhooks_saida', rotulo: 'webhooks' },
  integracoesConectadas: { tabela: 'integracoes_conectadas', coluna: 'integracao_id', rotulo: 'integrações' },
};

export interface ContextoV16 {
  nomePorPerfil: Map<string, string>;
  perfilPorNome: Map<string, string>;
  chamadoPorCodigo: Map<string, string>;
  codigoPorChamado: Map<string, string>;
  empresasIds: Set<string>;
  equipesIds: Set<string>;
}

const gestao = (u: UsuarioSync): boolean => u.cargo === 'admin' || u.cargo === 'tecnico_senior';
const listaStr = (v: unknown, max = 100): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max) : [];
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null;

/** Perfis, chamados (código ⇄ uuid) e ids de empresa/equipe para as FKs. */
export async function carregarContextoV16(): Promise<ContextoV16> {
  const ctx: ContextoV16 = {
    nomePorPerfil: new Map(), perfilPorNome: new Map(),
    chamadoPorCodigo: new Map(), codigoPorChamado: new Map(),
    empresasIds: new Set(), equipesIds: new Set(),
  };
  const [perfis, chamados, empresas, equipes] = await Promise.all([
    selecionar('perfis', 'id, nome', 'nome', { ascendente: true }),
    selecionar('chamados', 'id, codigo', 'codigo', { ascendente: true }),
    selecionar('empresas', 'id', 'id', { ascendente: true }).catch(() => [] as Linha[]),
    selecionar('equipes', 'id', 'id', { ascendente: true }).catch(() => [] as Linha[]),
  ]);
  for (const p of perfis) {
    if (typeof p.id !== 'string' || typeof p.nome !== 'string') continue;
    ctx.nomePorPerfil.set(p.id, p.nome);
    if (!ctx.perfilPorNome.has(p.nome.trim().toLowerCase()))
      ctx.perfilPorNome.set(p.nome.trim().toLowerCase(), p.id);
  }
  for (const c of chamados) {
    if (typeof c.id !== 'string' || typeof c.codigo !== 'string') continue;
    ctx.chamadoPorCodigo.set(c.codigo, c.id);
    ctx.codigoPorChamado.set(c.id, c.codigo);
  }
  for (const e of empresas) if (typeof e.id === 'string') ctx.empresasIds.add(e.id);
  for (const e of equipes) if (typeof e.id === 'string') ctx.equipesIds.add(e.id);
  return ctx;
}

const perfilDe = (ctx: ContextoV16, nome: string): string | null =>
  ctx.perfilPorNome.get(nome.trim().toLowerCase()) ?? null;
const empresaValida = (ctx: ContextoV16, id: string | null | undefined): string | null =>
  id && ctx.empresasIds.has(id) ? id : null;

// ---------------------------------------------------------------------------
// Chave natural + hash do item (mescla de 3 vias no useOperacao)
// ---------------------------------------------------------------------------

const instante = (v: unknown): string => {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? String(t) : String(v ?? '');
};

export function chaveItemV16(parte: ParteV16, item: unknown): string {
  const o = (item ?? {}) as Record<string, unknown>;
  switch (parte) {
    case 'execucoes': return `${o.regraNome}|${o.chamadoCodigo}|${instante(o.em)}`;
    case 'apontamentos': return `${o.tecnico}|${instante(o.em)}|${o.minutos}|${o.descricao}`;
    case 'caixa': return `${o.email}|${o.assunto}|${instante(o.recebidoEm)}`;
    case 'backups': return `${instante(o.em)}|${o.arquivo}|${o.tipo}`;
    case 'auditoria': return `${instante(o.em)}|${o.ator}|${o.acao}|${o.alvo}|${o.detalhe}`;
    case 'aprovacoes': return `${o.chamadoCodigo}|${o.tipo}|${instante(o.criadaEm)}`;
    case 'atribuicoes': return String(o.chamadoId ?? '');
    case 'integracoesConectadas': return String(o.integracaoId ?? '');
    case 'politica': case 'onda2': case 'roteamento': return 'config';
    default: return String(o.id ?? '');
  }
}

const jsonEstavel = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(jsonEstavel).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, x]) => `${JSON.stringify(k)}:${jsonEstavel(x)}`)
      .join(',')}}`;
  return JSON.stringify(v) ?? 'null';
};

/** Hash de conteúdo do item (id volátil de log fora: local ≠ banco). */
export function hashItemV16(parte: ParteV16, item: unknown): string {
  let alvo = item;
  if (item && typeof item === 'object') {
    // Instante do banco ('+00:00') e local ('Z') são o mesmo momento:
    // normaliza para o hash não acusar mudança onde não houve.
    const copia: Record<string, unknown> = { ...(item as Record<string, unknown>) };
    if (['execucoes', 'apontamentos', 'caixa', 'backups', 'auditoria'].includes(parte)) delete copia.id;
    for (const campo of ['em', 'recebidoEm', 'criadaEm', 'conectadaEm'])
      if (typeof copia[campo] === 'string') copia[campo] = instante(copia[campo]);
    if (Array.isArray(copia.etapas))
      copia.etapas = (copia.etapas as Record<string, unknown>[]).map((e) => ({
        ...e, ...(typeof e.em === 'string' ? { em: instante(e.em) } : {}),
      }));
    if (Array.isArray(copia.historico))
      copia.historico = (copia.historico as Record<string, unknown>[]).map((h) => ({
        ...h, ...(typeof h.em === 'string' ? { em: instante(h.em) } : {}),
      }));
    alvo = copia;
  }
  const texto = jsonEstavel(alvo);
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** Itens de uma parte como lista (config vira lista de 1). */
export function itensDaParte(parte: ParteV16, valor: unknown): unknown[] {
  if (parte === 'politica' || parte === 'onda2' || parte === 'roteamento') return [valor];
  return Array.isArray(valor) ? valor : [];
}
export function valorDosItens(parte: ParteV16, itens: unknown[]): unknown {
  if (parte === 'politica' || parte === 'onda2' || parte === 'roteamento') return itens[0];
  return itens;
}

// ---------------------------------------------------------------------------
// Leitura (banco → forma local). undefined = sem leitura para este cargo
// (não mexe no local: leitura vazia por RLS não pode apagar cadastro).
// ---------------------------------------------------------------------------

export async function carregarParteV16(
  parte: ParteV16,
  usuario: UsuarioSync,
  ctx: ContextoV16,
): Promise<unknown | undefined> {
  const tecnico = usuario.papel === 'tecnico';
  if (!tecnico && !PARTES_V16_SOLICITANTE.includes(parte)) return undefined;
  // Leitura só de gestão/auditor na RLS: técnico comum mantém o local.
  if ((parte === 'webhooks' || parte === 'backups' || parte === 'auditoria') && !gestao(usuario) && usuario.cargo !== 'auditor')
    return undefined;

  switch (parte) {
    case 'empresas': {
      const linhas = await selecionar('empresas', '*', 'nome', { ascendente: true });
      return linhas.flatMap((l): Empresa[] =>
        typeof l.id === 'string' && typeof l.nome === 'string'
          ? [{
              id: l.id, nome: strBanco(l.nome, 200), segmento: strBanco(l.segmento, 200),
              cidade: strBanco(l.cidade, 200),
              plano: PLANOS_EMPRESA.includes(l.plano as Empresa['plano']) ? (l.plano as Empresa['plano']) : 'Essencial',
              ativa: l.ativa !== false,
            }]
          : [],
      );
    }
    case 'equipes': {
      const [equipes, membros] = await Promise.all([
        selecionar('equipes', '*', 'nome', { ascendente: true }),
        selecionar('equipe_membros', '*', 'equipe_id', { ascendente: true }),
      ]);
      const porEquipe = new Map<string, string[]>();
      for (const m of membros) {
        const nome = typeof m.tecnico_id === 'string' ? ctx.nomePorPerfil.get(m.tecnico_id) : undefined;
        if (typeof m.equipe_id === 'string' && nome)
          porEquipe.set(m.equipe_id, [...(porEquipe.get(m.equipe_id) ?? []), nome]);
      }
      return equipes.flatMap((l): Equipe[] =>
        typeof l.id === 'string' && typeof l.nome === 'string'
          ? [{
              id: l.id, nome: strBanco(l.nome, 120), descricao: strBanco(l.descricao, 1000),
              categorias: listaStr(l.categorias, 20).filter((c): c is Categoria => CATEGORIAS.includes(c as Categoria)),
              membros: [...(porEquipe.get(l.id) ?? [])].sort((a, b) => a.localeCompare(b)),
            }]
          : [],
      );
    }
    case 'atribuicoes': {
      const [atuais, historico] = await Promise.all([
        selecionar('chamado_equipe', '*', 'chamado_id', { ascendente: true }),
        selecionar('chamado_equipe_historico', '*', 'em', { ascendente: true }),
      ]);
      const histPorChamado = new Map<string, AtribuicaoEquipe['historico']>();
      for (const h of historico) {
        if (typeof h.chamado_id !== 'string' || typeof h.para_equipe_id !== 'string') continue;
        const lista = histPorChamado.get(h.chamado_id) ?? [];
        lista.push({
          de: typeof h.de_equipe_id === 'string' ? h.de_equipe_id : null,
          para: h.para_equipe_id,
          por: (typeof h.por_id === 'string' && ctx.nomePorPerfil.get(h.por_id)) || 'Equipe',
          em: strBanco(h.em, 40), motivo: strBanco(h.motivo, 500),
        });
        histPorChamado.set(h.chamado_id, lista);
      }
      return atuais.flatMap((l): AtribuicaoEquipe[] =>
        typeof l.chamado_id === 'string' && typeof l.equipe_id === 'string'
          ? [{ chamadoId: l.chamado_id, equipeId: l.equipe_id, historico: histPorChamado.get(l.chamado_id) ?? [] }]
          : [],
      );
    }
    case 'ativos': {
      const linhas = await selecionar('ativos', '*', 'patrimonio', { ascendente: true });
      return linhas.flatMap((l): Ativo[] =>
        typeof l.id === 'string' && typeof l.patrimonio === 'string'
          ? [{
              id: l.id, patrimonio: strBanco(l.patrimonio, 60),
              tipo: TIPOS_ATIVO.includes(l.tipo as Ativo['tipo']) ? (l.tipo as Ativo['tipo']) : 'Notebook',
              modelo: strBanco(l.modelo, 200), numeroSerie: strBanco(l.numero_serie, 120),
              responsavel: strBanco(l.responsavel_texto, 200) ||
                (typeof l.responsavel_id === 'string' ? ctx.nomePorPerfil.get(l.responsavel_id) ?? '' : ''),
              departamento: strBanco(l.departamento, 120),
              garantiaAte: typeof l.garantia_ate === 'string' ? l.garantia_ate.slice(0, 10) : '',
              situacao: (['em_uso', 'estoque', 'manutencao', 'baixado'] as const).includes(l.situacao as Ativo['situacao'])
                ? (l.situacao as Ativo['situacao']) : 'em_uso',
              observacao: strBanco(l.observacao, 2000),
              empresaId: typeof l.empresa_id === 'string' ? l.empresa_id : null,
            }]
          : [],
      );
    }
    case 'servicos': {
      const linhas = await selecionar('servicos_catalogo', '*', 'ordem', { ascendente: true });
      return linhas.flatMap((l): Servico[] =>
        typeof l.id === 'string' && typeof l.nome === 'string'
          ? [{
              id: l.id, nome: strBanco(l.nome, 200), descricao: strBanco(l.descricao, 2000),
              categoria: CATEGORIAS.includes(l.categoria as Categoria) ? (l.categoria as Categoria) : 'Outro',
              prioridade: PRIORIDADES.includes(l.prioridade as Prioridade) ? (l.prioridade as Prioridade) : 'media',
              slaHoras: num(l.sla_horas) ?? 24, icone: strBanco(l.icone, 60),
              area: (['TI', 'RH', 'Facilities', 'Financeiro'] as const).includes(l.area as 'TI')
                ? (l.area as Servico['area']) : 'TI',
              ...(typeof l.equipe_id === 'string' ? { equipeId: l.equipe_id } : {}),
              campos: Array.isArray(l.campos) ? (l.campos as Servico['campos']).slice(0, 30) : [],
              ativo: l.ativo !== false,
              aprovacao: l.aprovacao === 'compra' || l.aprovacao === 'acesso' ? l.aprovacao : null,
            }]
          : [],
      );
    }
    case 'macros': {
      const linhas = await selecionar('macros', '*', 'nome', { ascendente: true });
      return linhas.flatMap((l): Macro[] =>
        typeof l.id === 'string' && typeof l.nome === 'string'
          ? [{ id: l.id, nome: strBanco(l.nome, 120), texto: strBanco(l.texto, 20_000),
              acoes: (l.acoes && typeof l.acoes === 'object' && !Array.isArray(l.acoes) ? l.acoes : {}) as Macro['acoes'] }]
          : [],
      );
    }
    case 'regras': {
      const linhas = await selecionar('regras_automacao', '*', 'ordem', { ascendente: true });
      return linhas.flatMap((l): Regra[] => {
        if (typeof l.id !== 'string' || typeof l.nome !== 'string') return [];
        const acoesBrutas = (l.acoes as { lista?: unknown } | null)?.lista;
        return [{
          id: l.id, nome: strBanco(l.nome, 200), ativa: l.ativa !== false,
          gatilho: (['chamado_criado', 'comentario_adicionado', 'status_alterado', 'sem_resposta'] as const)
            .includes(l.gatilho as Regra['gatilho']) ? (l.gatilho as Regra['gatilho']) : 'chamado_criado',
          ...(num(l.horas) !== null ? { horas: num(l.horas)! } : {}),
          condicoes: (l.condicoes && typeof l.condicoes === 'object' ? l.condicoes : {}) as Regra['condicoes'],
          acoes: Array.isArray(acoesBrutas) ? (acoesBrutas as Regra['acoes']).slice(0, 50) : [],
          ...(l.sistema === 'escalonamento' ? { sistema: 'escalonamento' as const } : {}),
        }];
      });
    }
    case 'execucoes': {
      // Janela recente por desenho (o local guarda as últimas 300).
      const linhas = await selecionar('execucoes_regra', '*', 'em', { limite: 300 });
      return linhas.flatMap((l): ExecucaoRegra[] => {
        const codigo = typeof l.chamado_id === 'string' ? ctx.codigoPorChamado.get(l.chamado_id) : undefined;
        if (typeof l.id !== 'string' || !codigo) return [];
        return [{
          id: l.id, regraId: typeof l.regra_id === 'string' ? l.regra_id : '',
          regraNome: strBanco(l.regra_nome, 200),
          gatilho: (['chamado_criado', 'comentario_adicionado', 'status_alterado', 'sem_resposta'] as const)
            .includes(l.gatilho as ExecucaoRegra['gatilho']) ? (l.gatilho as ExecucaoRegra['gatilho']) : 'chamado_criado',
          chamadoId: String(l.chamado_id), chamadoCodigo: codigo, em: strBanco(l.em, 40),
          efeitos: listaStr(l.efeitos, 50), ignoradas: listaStr(l.ignoradas, 50),
        }];
      });
    }
    case 'aprovacoes': {
      const [aprovacoes, etapas] = await Promise.all([
        selecionar('aprovacoes', '*', 'criada_em', { ascendente: true }),
        selecionar('aprovacao_etapas', '*', 'ordem', { ascendente: true }),
      ]);
      const etapasPorAprovacao = new Map<string, Aprovacao['etapas']>();
      for (const e of etapas) {
        if (typeof e.aprovacao_id !== 'string' || typeof e.nome !== 'string') continue;
        const lista = etapasPorAprovacao.get(e.aprovacao_id) ?? [];
        lista.push({
          nome: strBanco(e.nome, 120),
          estado: e.estado === 'aprovada' || e.estado === 'recusada' ? e.estado : 'pendente',
          ...(typeof e.por_id === 'string' && ctx.nomePorPerfil.get(e.por_id)
            ? { por: ctx.nomePorPerfil.get(e.por_id)! } : {}),
          ...(typeof e.em === 'string' ? { em: e.em } : {}),
          ...(strBanco(e.comentario, 2000) ? { comentario: strBanco(e.comentario, 2000) } : {}),
        });
        etapasPorAprovacao.set(e.aprovacao_id, lista);
      }
      return aprovacoes.flatMap((l): Aprovacao[] => {
        const codigo = typeof l.chamado_id === 'string' ? ctx.codigoPorChamado.get(l.chamado_id) : undefined;
        if (typeof l.id !== 'string' || !codigo || l.estado === 'cancelada') return [];
        return [{
          chamadoCodigo: codigo,
          tipo: l.tipo === 'compra' ? 'compra' : 'acesso',
          etapas: etapasPorAprovacao.get(l.id) ?? [],
          criadaEm: strBanco(l.criada_em, 40), origem: strBanco(l.origem, 120),
          ...(typeof l.solicitante_id === 'string'
            ? { solicitante: ctx.nomePorPerfil.get(l.solicitante_id) ?? '', solicitanteId: l.solicitante_id }
            : {}),
        }];
      });
    }
    case 'contratos': {
      const linhas = await selecionar('contratos', '*', 'cliente_departamento', { ascendente: true });
      return linhas.flatMap((l): Contrato[] =>
        typeof l.id === 'string'
          ? [{ id: l.id, cliente: strBanco(l.cliente_departamento, 200), horasMes: num(l.horas_mes) ?? 0,
              ...(strBanco(l.observacao, 2000) ? { observacao: strBanco(l.observacao, 2000) } : {}),
              empresaId: typeof l.empresa_id === 'string' ? l.empresa_id : null }]
          : [],
      );
    }
    case 'apontamentos': {
      const linhas = await selecionar('apontamentos', '*', 'em');
      return linhas.flatMap((l): Apontamento[] =>
        typeof l.id === 'string' && typeof l.tecnico_id === 'string'
          ? [{
              id: l.id,
              contratoId: typeof l.contrato_id === 'string' ? l.contrato_id : null,
              empresaId: typeof l.empresa_id === 'string' ? l.empresa_id : null,
              chamadoCodigo: (typeof l.chamado_id === 'string' && ctx.codigoPorChamado.get(l.chamado_id)) || '',
              departamento: strBanco(l.departamento, 120), minutos: num(l.minutos) ?? 0,
              tecnico: ctx.nomePorPerfil.get(l.tecnico_id) ?? '', em: strBanco(l.em, 40),
              descricao: strBanco(l.descricao, 2000),
            }]
          : [],
      );
    }
    case 'caixa': {
      const linhas = await selecionar('caixa_email', '*', 'recebido_em', { limite: 1000 });
      return linhas.flatMap((l): ItemCaixa[] =>
        typeof l.id === 'string'
          ? [{
              id: l.id, nome: strBanco(l.nome, 200), email: strBanco(l.email, 254),
              assunto: strBanco(l.assunto, 500), corpo: strBanco(l.corpo, 50_000),
              recebidoEm: strBanco(l.recebido_em, 40),
              estado: (['novo', 'convertido', 'anexado', 'descartado'] as const).includes(l.estado as ItemCaixa['estado'])
                ? (l.estado as ItemCaixa['estado']) : 'novo',
              ...(typeof l.chamado_id === 'string' && ctx.codigoPorChamado.get(l.chamado_id)
                ? { chamadoCodigo: ctx.codigoPorChamado.get(l.chamado_id)! } : {}),
              ...(strBanco(l.origem_arquivo, 300) ? { origemArquivo: strBanco(l.origem_arquivo, 300) } : {}),
            }]
          : [],
      );
    }
    case 'politica': {
      const [politicas, feriados, slaEmpresas] = await Promise.all([
        selecionar('politica_sla', '*', 'id', { ascendente: true }),
        selecionar('feriados', '*', 'data', { ascendente: true }),
        tecnico ? selecionar('sla_empresa', '*', 'empresa_id', { ascendente: true }) : Promise.resolve([] as Linha[]),
      ]);
      const p = politicas[0];
      // Linha semeada e nunca tocada (atualizado_por nulo) = ainda não há
      // política no banco: o local manda e sobe na primeira sincronização.
      if (!p || !p.atualizado_por) return undefined;
      const politica: PoliticaSla = {
        modo: p.modo === 'comercial' ? 'comercial' : 'corrido',
        expediente: {
          dias: (Array.isArray(p.expediente_dias) ? p.expediente_dias : [1, 2, 3, 4, 5])
            .filter((d): d is number => typeof d === 'number' && d >= 0 && d <= 6),
          inicio: (num(p.expediente_inicio) ?? 8) * 60,
          fim: (num(p.expediente_fim) ?? 18) * 60,
          feriados: feriados.flatMap((f) =>
            typeof f.data === 'string' && typeof f.nome === 'string'
              ? [{ data: f.data.slice(0, 10), nome: strBanco(f.nome, 120),
                  tipo: (['nacional', 'facultativo', 'personalizado'] as const).includes(f.tipo as never)
                    ? (f.tipo as PoliticaSla['expediente']['feriados'][number]['tipo']) : 'nacional' as const,
                  ativo: f.ativo !== false }]
              : [],
          ),
        },
        ...(slaEmpresas.length
          ? { slaPorEmpresa: slaEmpresas.flatMap((s) =>
              typeof s.empresa_id === 'string'
                ? [{ empresaId: s.empresa_id, horas: (s.horas && typeof s.horas === 'object' ? s.horas : {}) as Record<Prioridade, number> }]
                : [],
            ) }
          : {}),
      };
      return politica;
    }
    case 'onda2': {
      const [configs, olas, campos] = await Promise.all([
        selecionar('config_onda2', '*', 'id', { ascendente: true }),
        selecionar('ola_equipe', '*', 'equipe_id', { ascendente: true }),
        selecionar('campos_personalizados_def', '*', 'ordem', { ascendente: true }),
      ]);
      const c = configs[0];
      if (!c || !c.atualizado_por) return undefined;
      const config: ConfigOnda2 = {
        lembreteDias: num(c.lembrete_dias) ?? 2,
        autoFecharDias: num(c.auto_fechar_dias) ?? 7,
        olaHorasPorEquipe: olas.flatMap((o) =>
          typeof o.equipe_id === 'string' && num(o.horas) !== null
            ? [{ equipeId: o.equipe_id, horas: num(o.horas)! }] : [],
        ),
        camposPersonalizados: campos.flatMap((f) =>
          typeof f.id === 'string' && typeof f.rotulo === 'string'
            ? [{ id: f.id, rotulo: strBanco(f.rotulo, 120),
                tipo: f.tipo === 'selecao' ? 'selecao' as const : 'texto' as const,
                opcoes: listaStr(f.opcoes, 100), ativo: f.ativo !== false }]
            : [],
        ),
      };
      return config;
    }
    case 'roteamento': {
      const [configs, habilidades] = await Promise.all([
        selecionar('config_roteamento', '*', 'id', { ascendente: true }),
        selecionar('habilidades_tecnico', '*', 'tecnico_id', { ascendente: true }),
      ]);
      const c = configs[0];
      if (!c || !c.atualizado_por) return undefined;
      const porTecnico = new Map<string, Categoria[]>();
      for (const h of habilidades) {
        const nome = typeof h.tecnico_id === 'string' ? ctx.nomePorPerfil.get(h.tecnico_id) : undefined;
        if (nome && CATEGORIAS.includes(h.categoria as Categoria))
          porTecnico.set(nome, [...(porTecnico.get(nome) ?? []), h.categoria as Categoria]);
      }
      const config: ConfigRoteamento = {
        ativo: c.ativo === true,
        estrategia: c.estrategia === 'rodizio' ? 'rodizio' : c.estrategia === 'habilidade' ? 'habilidade' : 'carga',
        limitePorTecnico: num(c.limite_por_tecnico),
        ultimoAtribuido: typeof c.ultimo_atribuido_id === 'string'
          ? ctx.nomePorPerfil.get(c.ultimo_atribuido_id) ?? null : null,
        habilidades: [...porTecnico.entries()].map(([tecnico, categorias]) => ({ tecnico, categorias })),
      };
      return config;
    }
    case 'cargos': {
      const linhas = await selecionar('cargos_permissoes', '*', 'cargo_id', { ascendente: true });
      if (!linhas.length) return undefined; // matriz ainda não semeada: local manda
      const idsPermissao = new Set(PERMISSOES.map((p) => p.id));
      return linhas.flatMap((l): Cargo[] =>
        typeof l.cargo_id === 'string' && typeof l.nome === 'string'
          ? [{
              id: l.cargo_id as Cargo['id'], nome: strBanco(l.nome, 120),
              descricao: strBanco(l.descricao, 1000),
              papel: l.papel === 'solicitante' ? 'solicitante' : 'tecnico',
              permissoes: listaStr(l.permissoes, 100).filter((p): p is Permissao => idsPermissao.has(p as Permissao)),
              ...(l.sistema === true ? { sistema: true } : {}),
            }]
          : [],
      );
    }
    case 'visoesRelatorio': {
      const linhas = await selecionar('visoes_relatorio', '*', 'nome', { ascendente: true });
      return linhas.flatMap((l): VisaoRelatorio[] =>
        typeof l.id === 'string' && typeof l.nome === 'string'
          ? [{ id: l.id, nome: strBanco(l.nome, 200),
              blocos: listaStr(l.blocos, 50) as VisaoRelatorio['blocos'],
              periodo: (strBanco(l.periodo, 60) || 'mes') as VisaoRelatorio['periodo'],
              ...(typeof l.de === 'string' ? { de: l.de.slice(0, 10) } : {}),
              ...(typeof l.ate === 'string' ? { ate: l.ate.slice(0, 10) } : {}) }]
          : [],
      );
    }
    case 'webhooks': {
      const linhas = await selecionar('webhooks_saida', '*', 'nome', { ascendente: true });
      return linhas.flatMap((l): Webhook[] =>
        typeof l.id === 'string' && typeof l.nome === 'string' && typeof l.url === 'string'
          ? [{ id: l.id, nome: strBanco(l.nome, 200), url: strBanco(l.url, 2000),
              eventos: listaStr(l.eventos, 50) as Webhook['eventos'], ativo: l.ativo === true }]
          : [],
      );
    }
    case 'integracoesConectadas': {
      const linhas = await selecionar('integracoes_conectadas', '*', 'integracao_id', { ascendente: true });
      return linhas.flatMap((l): ConexaoIntegracao[] =>
        typeof l.integracao_id === 'string'
          ? [{ integracaoId: l.integracao_id, conectadaEm: strBanco(l.conectada_em, 40),
              porQuem: (typeof l.por_id === 'string' && ctx.nomePorPerfil.get(l.por_id)) || '' }]
          : [],
      );
    }
    case 'backups': {
      const linhas = await selecionar('registros_backup', '*', 'em', { limite: 30 });
      return linhas.flatMap((l): RegistroBackup[] =>
        typeof l.id === 'string'
          ? [{ id: l.id, em: strBanco(l.em, 40),
              por: (typeof l.por_id === 'string' && ctx.nomePorPerfil.get(l.por_id)) || '',
              tipo: l.tipo === 'restauracao' ? 'restaurado' : 'exportado',
              arquivo: strBanco(l.arquivo, 300), chamados: num(l.chamados) ?? 0,
              tamanhoKb: num(l.tamanho_kb) ?? 0 }]
          : [],
      );
    }
    case 'auditoria': {
      const linhas = await selecionar('eventos_auditoria_app', '*', 'em', { limite: 1000 });
      return linhas.flatMap((l): RegistroAuditoria[] =>
        l.id !== undefined && typeof l.acao === 'string'
          ? [{ id: `db-${String(l.id)}`, em: strBanco(l.em, 40),
              ator: strBanco(l.ator_texto, 200) ||
                (typeof l.ator_id === 'string' ? ctx.nomePorPerfil.get(l.ator_id) ?? '' : ''),
              papel: l.papel === 'solicitante' || l.papel === 'sistema' ? l.papel : 'tecnico',
              acao: l.acao as RegistroAuditoria['acao'],
              alvo: strBanco(l.alvo, 300), detalhe: strBanco(l.detalhe, 2000) }]
          : [],
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Escrita (forma local → banco). Só upsert/insert; remoção é do outbox.
// ---------------------------------------------------------------------------

async function apagarOnde(
  tabela: string,
  coluna: string,
  valor: string,
  resultado: ResultadoEnvio,
  rotulo: string,
  excluirColuna?: string,
  excluirIds?: string[],
): Promise<void> {
  if (!supabase) return;
  const { error } = await comTimeout((signal) => {
    let q = supabase!.from(tabela).delete().eq(coluna, valor).abortSignal(signal);
    if (excluirColuna && excluirIds?.length)
      q = q.not(excluirColuna, 'in', `(${excluirIds.join(',')})`);
    return q;
  }, 20_000).catch(() => ({ error: new Error('timeout') }));
  if (error) {
    resultado.falhas++;
    if (erroPermanenteBanco(error)) resultado.permanente = true;
    resultado.avisos.push(`Não foi possível atualizar ${rotulo} no banco.`);
  }
}

async function inserirLinhas(
  tabela: string,
  registros: Linha[],
  resultado: ResultadoEnvio,
  rotulo: string,
): Promise<Linha[]> {
  if (!supabase || !registros.length) return [];
  const inseridos: Linha[] = [];
  for (const registro of registros) {
    const { data, error } = await comTimeout(
      (signal) => supabase!.from(tabela).insert(registro).select('*').abortSignal(signal).single(),
      20_000,
    ).catch(() => ({ data: null, error: new Error('timeout') }));
    if (error || !data) {
      resultado.falhas++;
      if (erroPermanenteBanco(error)) resultado.permanente = true;
      resultado.avisos.push(`Um registro de ${rotulo} não subiu para o banco (ficou neste navegador).`);
    } else inseridos.push(data as Linha);
  }
  return inseridos;
}

const mesmoInstante = (a: string, b: unknown): boolean =>
  typeof b === 'string' && Math.abs(Date.parse(a) - Date.parse(b)) < 1000;

export async function enviarParteV16(
  parte: ParteV16,
  valor: DadosOperacao[ParteV16],
  usuario: UsuarioSync,
  ctx: ContextoV16,
): Promise<ResultadoEnvio> {
  const resultado = novoResultadoEnvio();
  if (!supabase || !podeEnviarParte(usuario, parte)) return resultado;
  const agora = new Date().toISOString();

  switch (parte) {
    case 'empresas': {
      const empresas = valor as Empresa[];
      await upsertLote('empresas', empresas.map((e) => ({
        id: e.id, nome: e.nome, segmento: e.segmento, cidade: e.cidade,
        plano: e.plano, ativa: e.ativa,
      })), 'id', resultado, 'empresas');
      for (const e of empresas) ctx.empresasIds.add(e.id);
      return resultado;
    }
    case 'equipes': {
      const equipes = valor as Equipe[];
      await upsertLote('equipes', equipes.map((e) => ({
        id: e.id, nome: e.nome, descricao: e.descricao, categorias: e.categorias,
        ativa: true, atualizado_em: agora,
      })), 'id', resultado, 'equipes');
      for (const e of equipes) ctx.equipesIds.add(e.id);
      // Membros: a lista da equipe é a edição (conjunto da configuração).
      for (const e of equipes) {
        const ids: string[] = [];
        for (const nome of e.membros) {
          const id = perfilDe(ctx, nome);
          if (id) ids.push(id);
          else {
            resultado.falhas++;
            resultado.avisos.push(`“${nome}” está na equipe ${e.nome}, mas não tem conta no sistema: o vínculo ficou só neste navegador.`);
          }
        }
        await apagarOnde('equipe_membros', 'equipe_id', e.id, resultado, 'membros da equipe', 'tecnico_id', ids);
        await upsertLote('equipe_membros', ids.map((tecnico_id) => ({ equipe_id: e.id, tecnico_id })),
          'equipe_id,tecnico_id', resultado, 'membros da equipe', true);
      }
      return resultado;
    }
    case 'atribuicoes': {
      const atribuicoes = (valor as AtribuicaoEquipe[]).filter((a) => ehUuid(a.chamadoId));
      await upsertLote('chamado_equipe', atribuicoes.map((a) => ({
        chamado_id: a.chamadoId, equipe_id: a.equipeId,
        desde: a.historico[a.historico.length - 1]?.em ?? agora,
        atualizado_por: usuario.id,
      })), 'chamado_id', resultado, 'fila do chamado');
      // Histórico é trilha: só acrescenta o que o banco ainda não tem.
      const existentes = await selecionar('chamado_equipe_historico', 'chamado_id, para_equipe_id, em', 'em', { ascendente: true });
      const novas: Linha[] = [];
      for (const a of atribuicoes)
        for (const h of a.historico)
          if (!existentes.some((x) => x.chamado_id === a.chamadoId && x.para_equipe_id === h.para && mesmoInstante(h.em, x.em)))
            novas.push({
              chamado_id: a.chamadoId, de_equipe_id: h.de, para_equipe_id: h.para,
              por_id: perfilDe(ctx, h.por), motivo: h.motivo.slice(0, 500), em: h.em,
            });
      await inserirLinhas('chamado_equipe_historico', novas, resultado, 'histórico de fila');
      return resultado;
    }
    case 'ativos': {
      const ativos = valor as Ativo[];
      const semEmpresa = ativos.filter((a) => a.empresaId && !empresaValida(ctx, a.empresaId));
      if (semEmpresa.length)
        resultado.avisos.push(`${semEmpresa.length} ativo(s) subiram sem o vínculo de empresa (a empresa ainda não está no banco).`);
      await upsertLote('ativos', ativos.map((a) => ({
        id: a.id, patrimonio: a.patrimonio, tipo: a.tipo, modelo: a.modelo,
        numero_serie: a.numeroSerie, responsavel_id: perfilDe(ctx, a.responsavel),
        responsavel_texto: a.responsavel, departamento: a.departamento,
        garantia_ate: a.garantiaAte || null, situacao: a.situacao,
        observacao: a.observacao, empresa_id: empresaValida(ctx, a.empresaId),
        atualizado_em: agora,
      })), 'id', resultado, 'ativos');
      return resultado;
    }
    case 'servicos': {
      const servicos = valor as Servico[];
      await upsertLote('servicos_catalogo', servicos.map((s, i) => ({
        id: s.id, nome: s.nome, descricao: s.descricao, categoria: s.categoria,
        prioridade: s.prioridade, sla_horas: s.slaHoras, icone: s.icone,
        area: s.area ?? 'TI',
        equipe_id: s.equipeId && ctx.equipesIds.has(s.equipeId) ? s.equipeId : null,
        campos: s.campos, aprovacao: s.aprovacao ?? null, ativo: s.ativo,
        ordem: i, atualizado_em: agora,
      })), 'id', resultado, 'catálogo de serviços');
      return resultado;
    }
    case 'macros': case 'visoesRelatorio': {
      // Dono preservado: quem já existe no banco não muda de dono ao editar;
      // novo nasce do autor, compartilhado com a equipe (como no app local).
      const tabela = parte === 'macros' ? 'macros' : 'visoes_relatorio';
      const existentes = new Set(
        (await selecionar(tabela, 'id', 'id', { ascendente: true })).map((l) => String(l.id)),
      );
      const linha = (item: Macro | VisaoRelatorio): Linha =>
        parte === 'macros'
          ? { id: item.id, nome: item.nome, texto: (item as Macro).texto, acoes: (item as Macro).acoes, atualizado_em: agora }
          : { id: item.id, nome: item.nome, blocos: (item as VisaoRelatorio).blocos,
              periodo: (item as VisaoRelatorio).periodo,
              de: (item as VisaoRelatorio).de || null, ate: (item as VisaoRelatorio).ate || null,
              atualizado_em: agora };
      const itens = valor as (Macro | VisaoRelatorio)[];
      await upsertLote(tabela, itens.filter((i) => existentes.has(i.id)).map(linha),
        'id', resultado, parte === 'macros' ? 'macros' : 'visões de relatório');
      await upsertLote(tabela, itens.filter((i) => !existentes.has(i.id))
        .map((i) => ({ ...linha(i), dono_id: usuario.id, compartilhada: true })),
        'id', resultado, parte === 'macros' ? 'macros' : 'visões de relatório');
      return resultado;
    }
    case 'regras': {
      const regras = valor as Regra[];
      await upsertLote('regras_automacao', regras.map((r, i) => ({
        id: r.id, nome: r.nome, ativa: r.ativa, gatilho: r.gatilho,
        horas: r.horas ?? null, condicoes: r.condicoes, acoes: { lista: r.acoes },
        sistema: r.sistema ?? null, ordem: i, atualizado_em: agora,
      })), 'id', resultado, 'regras de automação');
      return resultado;
    }
    case 'execucoes': {
      const execucoes = valor as ExecucaoRegra[];
      const existentes = await selecionar('execucoes_regra', 'regra_nome, chamado_id, em', 'em', { limite: 2000 });
      const novas: Linha[] = [];
      let semChamado = 0;
      for (const e of execucoes) {
        const chamadoId = ehUuid(e.chamadoId) ? e.chamadoId : ctx.chamadoPorCodigo.get(e.chamadoCodigo);
        if (!chamadoId) { semChamado++; continue; }
        if (existentes.some((x) => x.regra_nome === e.regraNome && x.chamado_id === chamadoId && mesmoInstante(e.em, x.em))) continue;
        novas.push({
          regra_id: e.regraId || null, regra_nome: e.regraNome, gatilho: e.gatilho,
          chamado_id: chamadoId, efeitos: e.efeitos.slice(0, 50),
          ignoradas: e.ignoradas.slice(0, 50), executor_id: usuario.id, em: e.em,
        });
      }
      if (semChamado)
        resultado.avisos.push(`${semChamado} execução(ões) de regra de chamado fora do banco ficaram só neste navegador.`);
      await inserirLinhas('execucoes_regra', novas, resultado, 'execuções de regra');
      return resultado;
    }
    case 'aprovacoes': {
      const aprovacoes = valor as Aprovacao[];
      const existentes = await selecionar('aprovacoes', 'id, chamado_id, tipo, criada_em', 'criada_em', { ascendente: true });
      for (const a of aprovacoes) {
        const chamadoId = ctx.chamadoPorCodigo.get(a.chamadoCodigo);
        if (!chamadoId) continue; // chamado fora do banco: aprovação fica local
        const estado = estadoAprovacao(a);
        const decididaEm = estado === 'pendente' ? null
          : a.etapas.map((e) => e.em).filter(Boolean).sort().pop() ?? agora;
        const existente = existentes.find((x) =>
          x.chamado_id === chamadoId && x.tipo === a.tipo && mesmoInstante(a.criadaEm, x.criada_em));
        let aprovacaoId: string;
        if (!existente) {
          // Decisão só sobe decidida por gestão (trigger v18 força pendente
          // para o resto): técnico comum cria pendente e a decisão local
          // fica só neste navegador até a gestão decidir no banco.
          const podeDecidir = gestao(usuario);
          const estadoEnvio = podeDecidir ? estado : 'pendente';
          if (!podeDecidir && estado !== 'pendente')
            resultado.avisos.push(
              `A aprovação do chamado ${a.chamadoCodigo} subiu como pendente: decidir é da gestão (admin/sênior) no banco.`,
            );
          const [criada] = await inserirLinhas('aprovacoes', [{
            chamado_id: chamadoId, tipo: a.tipo, estado: estadoEnvio, origem: a.origem,
            solicitante_id: a.solicitanteId && ehUuid(a.solicitanteId) ? a.solicitanteId : null,
            criada_em: a.criadaEm, decidida_em: estadoEnvio === 'pendente' ? null : decididaEm,
          }], resultado, 'aprovações');
          if (!criada) continue;
          aprovacaoId = String(criada.id);
          await inserirLinhas('aprovacao_etapas', a.etapas.map((e, i) => {
            const porId = e.por ? perfilDe(ctx, e.por) : null;
            // Etapa decidida só com por_id = quem envia (gestão); decisão de
            // outra pessoa não se forja na migração — sobe pendente e a
            // gestão decide no banco (trigger v18 impõe o mesmo).
            const decidida = podeDecidir && e.estado !== 'pendente' && porId === usuario.id;
            return {
              aprovacao_id: aprovacaoId, ordem: i + 1, nome: e.nome,
              estado: decidida ? e.estado : 'pendente',
              por_id: decidida ? porId : null,
              em: decidida ? e.em ?? agora : null,
              comentario: (e.comentario ?? '').slice(0, 2000),
            };
          }), resultado, 'etapas de aprovação');
        } else if (gestao(usuario)) {
          // Decidir é gestão (RLS); técnico comum só cria.
          aprovacaoId = String(existente.id);
          const { error } = await comTimeout((signal) =>
            supabase!.from('aprovacoes').update({ estado, decidida_em: decididaEm })
              .eq('id', aprovacaoId).abortSignal(signal), 20_000,
          ).catch(() => ({ error: new Error('timeout') }));
          if (error) {
            resultado.falhas++;
            if (erroPermanenteBanco(error)) resultado.permanente = true;
            resultado.avisos.push(`A aprovação do chamado ${a.chamadoCodigo} não atualizou no banco.`);
            continue;
          }
          for (const [i, e] of a.etapas.entries()) {
            const porId = e.por ? perfilDe(ctx, e.por) : null;
            const r = await comTimeout((signal) =>
              supabase!.from('aprovacao_etapas').update({
                nome: e.nome, estado: e.estado,
                // RLS: por_id só pode ser eu ou nulo ao decidir.
                por_id: porId === usuario.id ? porId : null,
                em: e.estado === 'pendente' ? null : e.em ?? agora,
                comentario: (e.comentario ?? '').slice(0, 2000),
              }).eq('aprovacao_id', aprovacaoId).eq('ordem', i + 1).abortSignal(signal), 20_000,
            ).catch(() => ({ error: new Error('timeout') }));
            if (r.error) {
              resultado.falhas++;
              if (erroPermanenteBanco(r.error)) resultado.permanente = true;
            }
          }
        }
      }
      return resultado;
    }
    case 'contratos': {
      const contratos = valor as Contrato[];
      await upsertLote('contratos', contratos.map((c) => ({
        id: c.id, cliente_departamento: c.cliente, horas_mes: c.horasMes,
        observacao: c.observacao ?? '', empresa_id: empresaValida(ctx, c.empresaId),
        ativo: true, atualizado_em: agora,
      })), 'id', resultado, 'contratos');
      return resultado;
    }
    case 'apontamentos': {
      const apontamentos = valor as Apontamento[];
      const existentes = await selecionar('apontamentos', 'tecnico_id, em, minutos, descricao', 'em', { limite: 5000 });
      const novas: Linha[] = [];
      let deOutro = 0;
      for (const a of apontamentos) {
        const tecnicoId = perfilDe(ctx, a.tecnico);
        if (!tecnicoId) continue;
        if (existentes.some((x) => x.tecnico_id === tecnicoId && x.minutos === a.minutos &&
            x.descricao === a.descricao && mesmoInstante(a.em, x.em))) continue;
        if (tecnicoId !== usuario.id && !gestao(usuario)) { deOutro++; continue; }
        novas.push({
          contrato_id: a.contratoId ?? null,
          chamado_id: ctx.chamadoPorCodigo.get(a.chamadoCodigo) ?? null,
          empresa_id: empresaValida(ctx, a.empresaId),
          departamento: a.departamento, minutos: a.minutos, tecnico_id: tecnicoId,
          descricao: a.descricao, em: a.em,
        });
      }
      if (deOutro)
        resultado.avisos.push(`${deOutro} apontamento(s) de outra pessoa ficaram neste navegador (só a gestão lança por outro).`);
      await inserirLinhas('apontamentos', novas, resultado, 'apontamentos');
      return resultado;
    }
    case 'caixa': {
      const caixa = valor as ItemCaixa[];
      const existentes = await selecionar('caixa_email', 'id, email, assunto, recebido_em', 'recebido_em', { limite: 2000 });
      const novas: Linha[] = [];
      for (const item of caixa) {
        const chamadoId = item.chamadoCodigo ? ctx.chamadoPorCodigo.get(item.chamadoCodigo) ?? null : null;
        const existente = existentes.find((x) =>
          x.email === item.email && x.assunto === item.assunto && mesmoInstante(item.recebidoEm, x.recebido_em));
        if (!existente) {
          novas.push({
            nome: item.nome, email: item.email, assunto: item.assunto,
            corpo: item.corpo.slice(0, 50_000), recebido_em: item.recebidoEm,
            estado: item.estado, chamado_id: chamadoId,
            origem_arquivo: item.origemArquivo ?? '', importado_por: usuario.id,
          });
        } else {
          const { error } = await comTimeout((signal) =>
            supabase!.from('caixa_email').update({ estado: item.estado, chamado_id: chamadoId })
              .eq('id', String(existente.id)).abortSignal(signal), 20_000,
          ).catch(() => ({ error: new Error('timeout') }));
          if (error) {
            resultado.falhas++;
            if (erroPermanenteBanco(error)) resultado.permanente = true;
          }
        }
      }
      await inserirLinhas('caixa_email', novas, resultado, 'caixa de e-mail');
      return resultado;
    }
    case 'politica': {
      const politica = valor as PoliticaSla;
      await upsertLote('politica_sla', [{
        id: 1, modo: politica.modo, expediente_dias: politica.expediente.dias,
        // O banco guarda hora cheia; minuto quebrado arredonda (documentado).
        expediente_inicio: Math.round(politica.expediente.inicio / 60),
        expediente_fim: Math.round(politica.expediente.fim / 60),
        atualizado_em: agora, atualizado_por: usuario.id,
      }], 'id', resultado, 'política de SLA');
      const feriados = politica.expediente.feriados;
      await upsertLote('feriados', feriados.map((f) => ({
        data: f.data, nome: f.nome, tipo: f.tipo, ativo: f.ativo,
      })), 'data,nome', resultado, 'feriados');
      const feriadosBanco = await selecionar('feriados', 'data, nome', 'data', { ascendente: true });
      for (const f of feriadosBanco)
        if (!feriados.some((x) => x.data === String(f.data).slice(0, 10) && x.nome === f.nome)) {
          const { error } = await comTimeout((signal) =>
            supabase!.from('feriados').delete().eq('data', String(f.data)).eq('nome', String(f.nome)).abortSignal(signal),
            20_000).catch(() => ({ error: new Error('timeout') }));
          if (error) resultado.falhas++;
        }
      const slaEmpresas = (politica.slaPorEmpresa ?? []).filter((s) => empresaValida(ctx, s.empresaId));
      await upsertLote('sla_empresa', slaEmpresas.map((s) => ({
        empresa_id: s.empresaId, horas: s.horas, atualizado_em: agora, atualizado_por: usuario.id,
      })), 'empresa_id', resultado, 'SLA por empresa');
      const slaBanco = await selecionar('sla_empresa', 'empresa_id', 'empresa_id', { ascendente: true });
      for (const s of slaBanco)
        if (!slaEmpresas.some((x) => x.empresaId === s.empresa_id))
          await apagarOnde('sla_empresa', 'empresa_id', String(s.empresa_id), resultado, 'SLA por empresa');
      return resultado;
    }
    case 'onda2': {
      const config = valor as ConfigOnda2;
      await upsertLote('config_onda2', [{
        id: 1, lembrete_dias: config.lembreteDias, auto_fechar_dias: config.autoFecharDias,
        atualizado_em: agora, atualizado_por: usuario.id,
      }], 'id', resultado, 'configuração de aguardando solicitante');
      const olas = config.olaHorasPorEquipe.filter((o) => ctx.equipesIds.has(o.equipeId));
      await upsertLote('ola_equipe', olas.map((o) => ({
        equipe_id: o.equipeId, horas: o.horas, atualizado_em: agora,
      })), 'equipe_id', resultado, 'meta interna (OLA)');
      const olaBanco = await selecionar('ola_equipe', 'equipe_id', 'equipe_id', { ascendente: true });
      for (const o of olaBanco)
        if (!olas.some((x) => x.equipeId === o.equipe_id))
          await apagarOnde('ola_equipe', 'equipe_id', String(o.equipe_id), resultado, 'meta interna (OLA)');
      await upsertLote('campos_personalizados_def', config.camposPersonalizados.map((c, i) => ({
        id: c.id, rotulo: c.rotulo, tipo: c.tipo, opcoes: c.opcoes, ativo: c.ativo, ordem: i,
      })), 'id', resultado, 'campos personalizados');
      const camposBanco = await selecionar('campos_personalizados_def', 'id', 'id', { ascendente: true });
      for (const c of camposBanco)
        if (!config.camposPersonalizados.some((x) => x.id === c.id))
          await apagarOnde('campos_personalizados_def', 'id', String(c.id), resultado, 'campos personalizados');
      return resultado;
    }
    case 'roteamento': {
      const config = valor as ConfigRoteamento;
      await upsertLote('config_roteamento', [{
        id: 1, ativo: config.ativo,
        estrategia: config.estrategia === 'carga' ? 'menor_carga' : config.estrategia,
        limite_por_tecnico: config.limitePorTecnico ?? null,
        ultimo_atribuido_id: config.ultimoAtribuido ? perfilDe(ctx, config.ultimoAtribuido) : null,
        atualizado_em: agora, atualizado_por: usuario.id,
      }], 'id', resultado, 'roteamento');
      const desejadas: Linha[] = [];
      for (const h of config.habilidades) {
        const tecnicoId = perfilDe(ctx, h.tecnico);
        if (!tecnicoId) {
          resultado.falhas++;
          resultado.avisos.push(`As habilidades de “${h.tecnico}” ficaram neste navegador (sem conta no sistema).`);
          continue;
        }
        for (const categoria of h.categorias) desejadas.push({ tecnico_id: tecnicoId, categoria });
      }
      const atuais = await selecionar('habilidades_tecnico', 'tecnico_id, categoria', 'tecnico_id', { ascendente: true });
      for (const a of atuais)
        if (!desejadas.some((d) => d.tecnico_id === a.tecnico_id && d.categoria === a.categoria)) {
          const { error } = await comTimeout((signal) =>
            supabase!.from('habilidades_tecnico').delete()
              .eq('tecnico_id', String(a.tecnico_id)).eq('categoria', String(a.categoria)).abortSignal(signal),
            20_000).catch(() => ({ error: new Error('timeout') }));
          if (error) resultado.falhas++;
        }
      await upsertLote('habilidades_tecnico', desejadas, 'tecnico_id,categoria', resultado, 'habilidades', true);
      return resultado;
    }
    case 'cargos': {
      const cargos = valor as Cargo[];
      await upsertLote('cargos_permissoes', cargos.map((c) => ({
        cargo_id: c.id, nome: c.nome, descricao: c.descricao, papel: c.papel,
        permissoes: c.permissoes, sistema: Boolean(c.sistema), atualizado_em: agora,
      })), 'cargo_id', resultado, 'matriz de cargos');
      return resultado;
    }
    case 'webhooks': {
      const webhooks = valor as Webhook[];
      await upsertLote('webhooks_saida', webhooks.map((w) => ({
        id: w.id, nome: w.nome, url: w.url, eventos: w.eventos, ativo: w.ativo,
        criado_por: usuario.id,
      })), 'id', resultado, 'webhooks');
      return resultado;
    }
    case 'integracoesConectadas': {
      const conexoes = valor as ConexaoIntegracao[];
      await upsertLote('integracoes_conectadas', conexoes.map((c) => ({
        integracao_id: c.integracaoId, conectada_em: c.conectadaEm, por_id: usuario.id,
      })), 'integracao_id', resultado, 'integrações');
      return resultado;
    }
    case 'backups': {
      const backups = valor as RegistroBackup[];
      const existentes = await selecionar('registros_backup', 'em, arquivo, tipo', 'em', { limite: 200 });
      const novas = backups
        .filter((b) => !existentes.some((x) => x.arquivo === b.arquivo &&
          x.tipo === (b.tipo === 'restaurado' ? 'restauracao' : 'exportacao') && mesmoInstante(b.em, x.em)))
        .map((b) => ({
          em: b.em, por_id: usuario.id,
          tipo: b.tipo === 'restaurado' ? 'restauracao' : 'exportacao',
          arquivo: b.arquivo, chamados: b.chamados, tamanho_kb: b.tamanhoKb,
        }));
      await inserirLinhas('registros_backup', novas, resultado, 'registros de backup');
      return resultado;
    }
    case 'auditoria': {
      // Trilha do app: só sobe o que EU fiz (RLS ator_id = auth.uid()).
      // Registro de outra pessoa/sistema fica neste navegador.
      const registros = valor as RegistroAuditoria[];
      const chaveEnviados = `helpdesk-pro-auditoria-enviada:${usuario.id}`;
      let jaEnviados = new Set<string>();
      try {
        const bruto = localStorage.getItem(chaveEnviados);
        if (bruto) jaEnviados = new Set(JSON.parse(bruto) as string[]);
      } catch { /* segue sem memória local */ }
      const meus = registros.filter((r) =>
        r.ator.trim().toLowerCase() === usuario.nome.trim().toLowerCase() &&
        !r.id.startsWith('db-') && !jaEnviados.has(r.id));
      if (!meus.length) return resultado;
      const existentes = await selecionar('eventos_auditoria_app', 'em, acao, alvo, detalhe', 'em', { limite: 2000 })
        .catch(() => [] as Linha[]);
      const novas = meus
        .filter((r) => !existentes.some((x) => x.acao === r.acao && x.alvo === r.alvo &&
          x.detalhe === r.detalhe && mesmoInstante(r.em, x.em)))
        .map((r) => ({
          em: r.em, ator_id: usuario.id, ator_texto: r.ator, papel: r.papel,
          acao: r.acao, alvo: r.alvo.slice(0, 300), detalhe: r.detalhe.slice(0, 2000),
        }));
      await inserirLinhas('eventos_auditoria_app', novas, resultado, 'auditoria do app');
      if (resultado.falhas === 0) {
        try {
          const todos = [...jaEnviados, ...meus.map((r) => r.id)].slice(-1000);
          localStorage.setItem(chaveEnviados, JSON.stringify(todos));
        } catch { /* sem espaço: a leitura do banco deduplica para a gestão */ }
      }
      return resultado;
    }
  }
}

// ---------------------------------------------------------------------------
// Pessoal: filtros salvos, notificações lidas, voto de artigo
// ---------------------------------------------------------------------------

export async function carregarFiltrosBanco(usuario: UsuarioSync): Promise<FiltroSalvo[]> {
  const linhas = await selecionar('filtros_salvos', '*', 'criado_em', { ascendente: true });
  return linhas.flatMap((l): FiltroSalvo[] =>
    typeof l.id === 'string' && typeof l.nome === 'string' && l.filtros && typeof l.filtros === 'object'
      ? [{ id: l.id, nome: strBanco(l.nome, 120), filtros: l.filtros as FiltroSalvo['filtros'] }]
      : [],
  ).filter(() => Boolean(usuario.id));
}

export async function enviarFiltrosBanco(filtros: FiltroSalvo[], usuario: UsuarioSync): Promise<ResultadoEnvio> {
  const resultado = novoResultadoEnvio();
  if (!supabase) return resultado;
  const existentes = await selecionar('filtros_salvos', 'id, nome, filtros', 'criado_em', { ascendente: true });
  const idsBanco = new Set<string>();
  for (const f of filtros) {
    const existente = ehUuid(f.id)
      ? existentes.find((x) => x.id === f.id)
      : existentes.find((x) => x.nome === f.nome && JSON.stringify(x.filtros) === JSON.stringify(f.filtros));
    if (existente) {
      idsBanco.add(String(existente.id));
      const { error } = await comTimeout((signal) =>
        supabase!.from('filtros_salvos').update({ nome: f.nome, filtros: f.filtros, atualizado_em: new Date().toISOString() })
          .eq('id', String(existente.id)).abortSignal(signal), 20_000,
      ).catch(() => ({ error: new Error('timeout') }));
      if (error) { resultado.falhas++; if (erroPermanenteBanco(error)) resultado.permanente = true; }
    } else {
      const [criado] = await inserirLinhas('filtros_salvos', [{
        dono_id: usuario.id, nome: f.nome, filtros: f.filtros,
      }], resultado, 'filtros salvos');
      if (criado) idsBanco.add(String(criado.id));
    }
  }
  // Conjunto do dono: filtro apagado no app apaga no banco (só os meus).
  for (const x of existentes)
    if (!idsBanco.has(String(x.id)) && !resultado.falhas)
      await apagarOnde('filtros_salvos', 'id', String(x.id), resultado, 'filtros salvos');
  return resultado;
}

export async function carregarLidasBanco(): Promise<string[]> {
  const linhas = await selecionar('notificacoes_lidas', 'notificacao_id', 'lida_em', { limite: 1000 });
  return linhas.flatMap((l) => (typeof l.notificacao_id === 'string' ? [l.notificacao_id] : []));
}

export async function enviarLidasBanco(ids: string[], usuario: UsuarioSync): Promise<ResultadoEnvio> {
  const resultado = novoResultadoEnvio();
  await upsertLote('notificacoes_lidas',
    ids.slice(-1000).map((notificacao_id) => ({ usuario_id: usuario.id, notificacao_id })),
    'usuario_id,notificacao_id', resultado, 'notificações lidas', true);
  return resultado;
}

export async function enviarVotoBanco(artigoId: string, util: boolean, usuario: UsuarioSync): Promise<ResultadoEnvio> {
  const resultado = novoResultadoEnvio();
  await upsertLote('artigo_votos',
    [{ artigo_id: artigoId, usuario_id: usuario.id, util, em: new Date().toISOString() }],
    'artigo_id,usuario_id', resultado, 'voto de artigo');
  return resultado;
}

// ---------------------------------------------------------------------------
// Mescla de 3 vias (local × banco × base da última sincronização)
// ---------------------------------------------------------------------------

export interface ResultadoMesclaV16 {
  valor: unknown;
  /** Há edição local que o banco ainda não tem: enfileirar envio. */
  enviar: boolean;
  /** Itens mudados dos dois lados: local venceu, com aviso honesto. */
  conflitos: number;
}

/**
 * Decisão de conflito (documentada): edição local não enviada NUNCA é
 * descartada pela carga. Item mudado só no banco → banco. Só local →
 * local e sobe. Mudado dos dois lados → local vence (última escrita de
 * quem está aqui) e conta conflito para avisar. Item só local que já
 * estava na base foi apagado no banco → não ressuscita. Item só local
 * novo → sobe. Sem base (primeira sincronização): o banco manda no que
 * já existe lá e o que só existe local sobe — exceto configuração local
 * fora do padrão de fábrica, que é edição de verdade e vence com aviso.
 */
export function mesclarParteV16(
  parte: ParteV16,
  local: unknown,
  remoto: unknown,
  base: Record<string, string> | undefined,
  opcoes: { idsApagando?: Set<string>; configLocalPadrao?: boolean } = {},
): ResultadoMesclaV16 {
  const itensLocal = itensDaParte(parte, local);
  const itensRemoto = itensDaParte(parte, remoto).filter(
    (item) => !opcoes.idsApagando?.has(chaveItemV16(parte, item)),
  );
  const ehConfig = parte === 'politica' || parte === 'onda2' || parte === 'roteamento';
  let enviar = false;
  let conflitos = 0;
  const resultado: unknown[] = [];
  const remotoPorChave = new Map(itensRemoto.map((i) => [chaveItemV16(parte, i), i]));
  const chavesLocal = new Set<string>();

  for (const itemLocal of itensLocal) {
    const chave = chaveItemV16(parte, itemLocal);
    chavesLocal.add(chave);
    const itemRemoto = remotoPorChave.get(chave);
    if (!itemRemoto) {
      // Só local: novo (sobe) ou apagado no banco (estava na base: some).
      if (base && chave in base) continue;
      resultado.push(itemLocal);
      enviar = true;
      continue;
    }
    const hashLocal = hashItemV16(parte, itemLocal);
    const hashRemoto = hashItemV16(parte, itemRemoto);
    if (hashLocal === hashRemoto) {
      resultado.push(itemRemoto);
      continue;
    }
    const hashBase = base?.[chave];
    if (hashBase === undefined) {
      if (ehConfig && !opcoes.configLocalPadrao) {
        resultado.push(itemLocal);
        enviar = true;
        conflitos++;
      } else {
        resultado.push(itemRemoto);
      }
    } else if (hashLocal === hashBase) {
      resultado.push(itemRemoto); // só o banco mudou
    } else if (hashRemoto === hashBase) {
      resultado.push(itemLocal); // só local mudou: edição não enviada sobe
      enviar = true;
    } else {
      resultado.push(itemLocal); // dos dois lados: local vence, com aviso
      enviar = true;
      conflitos++;
    }
  }
  for (const itemRemoto of itensRemoto) {
    const chave = chaveItemV16(parte, itemRemoto);
    if (!chavesLocal.has(chave)) resultado.push(itemRemoto);
  }
  return { valor: valorDosItens(parte, resultado), enviar, conflitos };
}

/** Base (chave → hash) do valor já sincronizado, para a próxima mescla. */
export function baseDaParte(parte: ParteV16, valor: unknown): Record<string, string> {
  const base: Record<string, string> = {};
  for (const item of itensDaParte(parte, valor)) base[chaveItemV16(parte, item)] = hashItemV16(parte, item);
  return base;
}
