// Onda 2 (v8.2) — regras puras: aguardando solicitante (lembrete e
// auto-fechamento), OLA interno entre equipes, timeline 360º do solicitante,
// ações em lote, tags e campos personalizados. Sem UI, sem armazenamento.

import {
  ROTULO_STATUS,
  aplicarTransicao,
  empresaIdDoChamado,
  mediaSatisfacao,
  statusAtivo,
  transicaoValida,
  type Chamado,
  type Prioridade,
  type Status,
} from './domain';
import type { Ativo } from './ativos';
import { ativosDoResponsavel } from './ativos';
import type { Contrato } from './contratos';
import { contratoDoCliente } from './contratos';
import type { AtribuicaoEquipe, Equipe } from './equipes';
import { equipeDoChamado } from './equipes';

// ---------------------------------------------------------------------------
// Configuração (cadastro local da operação, como os demais)
// ---------------------------------------------------------------------------

export interface CampoPersonalizado {
  id: string;
  rotulo: string;
  tipo: 'texto' | 'selecao';
  /** Opções quando tipo = 'selecao'. */
  opcoes: string[];
  ativo: boolean;
}

export interface ConfigOnda2 {
  /** Dias aguardando o solicitante até o lembrete (0 = sem lembrete). */
  lembreteDias: number;
  /** Dias aguardando até fechar sozinho (0 = nunca fecha sozinho). */
  autoFecharDias: number;
  /** Meta interna (OLA) em horas por equipe: tempo máximo na fila da equipe. */
  olaHorasPorEquipe: { equipeId: string; horas: number }[];
  camposPersonalizados: CampoPersonalizado[];
}

export const CONFIG_ONDA2_PADRAO: ConfigOnda2 = {
  lembreteDias: 2,
  autoFecharDias: 7,
  olaHorasPorEquipe: [
    { equipeId: 'eq-n1', horas: 8 },
    { equipeId: 'eq-infra', horas: 24 },
    { equipeId: 'eq-sistemas', horas: 24 },
  ],
  camposPersonalizados: [
    { id: 'cp-impacto', rotulo: 'Impacto no trabalho', tipo: 'selecao', opcoes: ['Só eu', 'Minha equipe', 'Empresa toda'], ativo: true },
    { id: 'cp-local', rotulo: 'Local / sala', tipo: 'texto', opcoes: [], ativo: true },
  ],
};

export function validarConfigOnda2(c: ConfigOnda2): string | null {
  if (!Number.isInteger(c.lembreteDias) || c.lembreteDias < 0 || c.lembreteDias > 90)
    return 'O lembrete vai de 0 (desligado) a 90 dias.';
  if (!Number.isInteger(c.autoFecharDias) || c.autoFecharDias < 0 || c.autoFecharDias > 365)
    return 'O fechamento automático vai de 0 (desligado) a 365 dias.';
  if (c.lembreteDias > 0 && c.autoFecharDias > 0 && c.lembreteDias >= c.autoFecharDias)
    return 'O lembrete precisa vir antes do fechamento automático.';
  for (const o of c.olaHorasPorEquipe) {
    if (!o.equipeId || !Number.isFinite(o.horas) || o.horas < 1 || o.horas > 720)
      return 'A meta interna (OLA) de cada equipe vai de 1 a 720 horas.';
  }
  const ids = new Set<string>();
  for (const campo of c.camposPersonalizados) {
    const erro = validarCampoPersonalizado(campo, c.camposPersonalizados);
    if (erro) return erro;
    if (ids.has(campo.id)) return 'Há campo personalizado com id repetido.';
    ids.add(campo.id);
  }
  return null;
}

export function validarCampoPersonalizado(
  campo: CampoPersonalizado,
  existentes: CampoPersonalizado[],
): string | null {
  if (!campo.id || ['__proto__', 'constructor', 'prototype'].includes(campo.id))
    return 'Campo personalizado sem id válido.';
  if (campo.rotulo.trim().length < 2) return 'Dê um nome ao campo (ex.: Local / sala).';
  if (
    existentes.some(
      (x) => x.id !== campo.id && x.rotulo.trim().toLowerCase() === campo.rotulo.trim().toLowerCase(),
    )
  )
    return 'Já existe um campo com esse nome.';
  if (campo.tipo === 'selecao') {
    const opcoes = campo.opcoes.map((o) => o.trim()).filter(Boolean);
    if (opcoes.length < 2) return 'Campo de seleção precisa de pelo menos 2 opções.';
    if (new Set(opcoes.map((o) => o.toLowerCase())).size !== opcoes.length)
      return 'Há opções repetidas no campo de seleção.';
  }
  return null;
}

/** Valor aceito para o campo? (seleção só aceita opção da lista; vazio limpa) */
export function valorCampoValido(campo: CampoPersonalizado, valor: string): boolean {
  const v = valor.trim();
  if (!v) return true;
  if (v.length > 500) return false;
  return campo.tipo === 'texto' || campo.opcoes.some((o) => o.trim() === v);
}

// ---------------------------------------------------------------------------
// Aguardando solicitante: lembrete e auto-fechamento
// ---------------------------------------------------------------------------

export type AcaoAguardando = 'lembrar' | 'fechar' | null;

/**
 * O que fazer com um chamado aguardando o solicitante, dado o tempo parado.
 * O lembrete sai uma vez por pausa (marcado no histórico); o fechamento,
 * quando o prazo configurado vence. Dias corridos: quem espera é a pessoa,
 * não o expediente.
 */
export function acaoAguardando(
  chamado: Chamado,
  config: Pick<ConfigOnda2, 'lembreteDias' | 'autoFecharDias'>,
  agora: Date = new Date(),
): { acao: AcaoAguardando; diasParado: number } {
  if (chamado.status !== 'aguardando_solicitante') return { acao: null, diasParado: 0 };
  const pausaAberta = (chamado.pausasSla ?? []).find((p) => p.fim === null);
  const desde = new Date(pausaAberta?.inicio ?? chamado.atualizadoEm).getTime();
  if (!Number.isFinite(desde)) return { acao: null, diasParado: 0 };
  const diasParado = Math.floor((agora.getTime() - desde) / 86_400_000);
  if (config.autoFecharDias > 0 && diasParado >= config.autoFecharDias)
    return { acao: 'fechar', diasParado };
  if (config.lembreteDias > 0 && diasParado >= config.lembreteDias) {
    const jaLembrou = chamado.historico.some(
      (ev) => ev.descricao.startsWith('Lembrete automático') && new Date(ev.criadoEm).getTime() >= desde,
    );
    if (!jaLembrou) return { acao: 'lembrar', diasParado };
  }
  return { acao: null, diasParado };
}

/** Aplica o lembrete: comentário automático em linguagem simples + histórico. */
export function aplicarLembrete(chamado: Chamado, config: ConfigOnda2, agora: Date = new Date()): Chamado {
  const iso = agora.toISOString();
  const fecha = config.autoFecharDias > 0
    ? ` Se não tivermos resposta, o chamado será encerrado em ${config.autoFecharDias} dias — é só responder aqui para continuar.`
    : ' É só responder aqui para continuarmos.';
  return {
    ...chamado,
    atualizadoEm: iso,
    comentarios: [
      ...chamado.comentarios,
      {
        id: `cm-lembrete-${agora.getTime()}-${chamado.id}`,
        autor: 'Equipe de suporte',
        papel: 'tecnico' as const,
        texto: `Olá, ${chamado.solicitante.split(' ')[0]}! Ainda precisamos da sua resposta para continuar este chamado.${fecha}`,
        criadoEm: iso,
        anexos: [],
        automatico: true,
      },
    ],
    historico: [
      ...chamado.historico,
      { id: `ev-${agora.getTime()}-lembrete`, descricao: 'Lembrete automático enviado ao solicitante (aguardando resposta)', criadoEm: iso },
    ],
  };
}

/** Fecha por falta de resposta, explicando no histórico e na conversa. */
export function aplicarAutoFechamento(chamado: Chamado, diasParado: number, agora: Date = new Date()): Chamado {
  const iso = agora.toISOString();
  const fechado = aplicarTransicao(chamado, 'fechado', agora);
  return {
    ...fechado,
    comentarios: [
      ...fechado.comentarios,
      {
        id: `cm-autofecha-${agora.getTime()}-${chamado.id}`,
        autor: 'Equipe de suporte',
        papel: 'tecnico' as const,
        texto: `Encerramos este chamado porque ficamos ${diasParado} dias sem a sua resposta. Se o problema continuar, abra um novo chamado ou responda aqui que a gente retoma.`,
        criadoEm: iso,
        anexos: [],
        automatico: true,
      },
    ],
    historico: [
      ...fechado.historico,
      {
        id: `ev-${agora.getTime()}-autofecha`,
        descricao: `Fechado automaticamente após ${diasParado} dias aguardando o solicitante`,
        criadoEm: iso,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// OLA interno entre equipes (meta interna, separada da meta do cliente)
// ---------------------------------------------------------------------------

export type EstadoOla = 'dentro' | 'risco' | 'vencido' | 'sem_meta' | 'encerrado';

export interface SituacaoOla {
  estado: EstadoOla;
  equipe: Equipe | null;
  /** Meta interna em horas (null = equipe sem meta configurada). */
  metaHoras: number | null;
  /** Horas corridas na fila da equipe atual (desde a transferência/abertura). */
  horasNaEquipe: number;
  desde: string;
}

export const ROTULO_OLA: Record<EstadoOla, string> = {
  dentro: 'Dentro da meta interna',
  risco: 'Meta interna em risco',
  vencido: 'Meta interna vencida',
  sem_meta: 'Sem meta interna',
  encerrado: 'Encerrado',
};

/**
 * OLA: quanto tempo o chamado está com a equipe atual contra a meta interna
 * dela. Não é o SLA do cliente: é o combinado entre as equipes (transferiu,
 * o relógio interno recomeça na equipe de destino).
 */
export function situacaoOla(
  chamado: Chamado,
  equipes: Equipe[],
  atribuicoes: AtribuicaoEquipe[],
  config: Pick<ConfigOnda2, 'olaHorasPorEquipe'>,
  agora: Date = new Date(),
): SituacaoOla {
  const equipe = equipeDoChamado(chamado, equipes, atribuicoes);
  const atribuicao = atribuicoes.find((a) => a.chamadoId === chamado.id);
  const ultima = atribuicao?.historico[atribuicao.historico.length - 1];
  const desde = ultima && equipe && ultima.para === equipe.id ? ultima.em : chamado.criadoEm;
  const fim = statusAtivo(chamado.status)
    ? agora.getTime()
    : new Date(chamado.resolvidoEm ?? chamado.atualizadoEm).getTime();
  const horasNaEquipe = Math.max(0, (fim - new Date(desde).getTime()) / 3_600_000);
  const meta = equipe ? config.olaHorasPorEquipe.find((o) => o.equipeId === equipe.id)?.horas : undefined;
  const metaHoras = typeof meta === 'number' && Number.isFinite(meta) && meta >= 1 ? meta : null;
  let estado: EstadoOla;
  if (!statusAtivo(chamado.status)) estado = 'encerrado';
  else if (metaHoras === null) estado = 'sem_meta';
  else if (horasNaEquipe >= metaHoras) estado = 'vencido';
  else if (horasNaEquipe / metaHoras >= 0.75) estado = 'risco';
  else estado = 'dentro';
  return { estado, equipe, metaHoras, horasNaEquipe, desde };
}

// ---------------------------------------------------------------------------
// Timeline 360º do solicitante (só dados que já existem)
// ---------------------------------------------------------------------------

export interface TimelineSolicitante {
  anteriores: Chamado[];
  totalAnteriores: number;
  abertosAgora: number;
  satisfacaoMedia: number | null;
  avaliacoes: number;
  equipamentos: Ativo[];
  empresaId: string;
  contrato: Contrato | null;
}

export function timelineSolicitante(
  chamado: Chamado,
  todos: Chamado[],
  ativos: Ativo[],
  contratos: Contrato[],
  limite = 5,
): TimelineSolicitante {
  const daPessoa = todos.filter(
    (c) =>
      c.id !== chamado.id &&
      (chamado.solicitanteId && c.solicitanteId
        ? c.solicitanteId === chamado.solicitanteId
        : c.solicitante === chamado.solicitante),
  );
  const anteriores = [...daPessoa]
    .sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime())
    .slice(0, limite);
  const sat = mediaSatisfacao(daPessoa);
  return {
    anteriores,
    totalAnteriores: daPessoa.length,
    abertosAgora: daPessoa.filter((c) => statusAtivo(c.status)).length,
    satisfacaoMedia: sat.media,
    avaliacoes: sat.avaliacoes,
    equipamentos: ativosDoResponsavel(ativos, chamado.solicitante),
    empresaId: empresaIdDoChamado(chamado),
    contrato: contratoDoCliente(contratos, chamado.departamento, chamado.empresaId),
  };
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

/** Normaliza uma tag digitada: sem #, espaços viram hífen, minúsculas, teto. */
export function normalizarTag(bruta: string): string {
  return bruta
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function adicionarTag(chamado: Chamado, bruta: string, agora: Date = new Date()): { chamado: Chamado; erro: string | null } {
  const tag = normalizarTag(bruta);
  if (!tag) return { chamado, erro: 'Escreva uma tag (ex.: vip, recorrente).' };
  const atuais = chamado.tags ?? [];
  if (atuais.some((t) => t.toLowerCase() === tag)) return { chamado, erro: `A tag “${tag}” já está neste chamado.` };
  if (atuais.length >= 20) return { chamado, erro: 'Este chamado já tem 20 tags (o máximo).' };
  const iso = agora.toISOString();
  return {
    erro: null,
    chamado: {
      ...chamado,
      tags: [...atuais, tag],
      atualizadoEm: iso,
      historico: [...chamado.historico, { id: `ev-${agora.getTime()}-tag`, descricao: `Tag adicionada: ${tag}`, criadoEm: iso }],
    },
  };
}

export function removerTag(chamado: Chamado, tag: string, agora: Date = new Date()): Chamado {
  const iso = agora.toISOString();
  return {
    ...chamado,
    tags: (chamado.tags ?? []).filter((t) => t !== tag),
    atualizadoEm: iso,
    historico: [...chamado.historico, { id: `ev-${agora.getTime()}-tag`, descricao: `Tag removida: ${tag}`, criadoEm: iso }],
  };
}

/** Tags em uso, da mais usada para a menos (para o filtro da fila). */
export function tagsEmUso(chamados: Chamado[]): { tag: string; quantidade: number }[] {
  const mapa = new Map<string, number>();
  for (const c of chamados) for (const t of c.tags ?? []) mapa.set(t, (mapa.get(t) ?? 0) + 1);
  return [...mapa.entries()]
    .map(([tag, quantidade]) => ({ tag, quantidade }))
    .sort((a, b) => b.quantidade - a.quantidade || a.tag.localeCompare(b.tag));
}

// ---------------------------------------------------------------------------
// Ações em lote na fila
// ---------------------------------------------------------------------------

export interface AcaoLote {
  tecnico?: string | null;
  status?: Status;
  prioridade?: Prioridade;
  equipeId?: string;
  /**
   * Texto da solução, obrigatório quando o lote resolve ou fecha (mesma regra
   * do individual: ≥ MIN_SOLUCAO caracteres). Vira comentário público em cada
   * chamado ANTES de o status mudar.
   */
  solucao?: string;
}

/** Mínimo de caracteres da solução (igual ao resolver individual da fila). */
export const MIN_SOLUCAO = 5;

/** Resolver ou fechar em lote pede o texto da solução. */
export function loteExigeSolucao(acao: Pick<AcaoLote, 'status'>): boolean {
  return acao.status === 'resolvido' || acao.status === 'fechado';
}

/** null = pode aplicar; senão, o motivo de não aplicar (texto para a tela). */
export function validarSolucaoLote(acao: Pick<AcaoLote, 'status' | 'solucao'>): string | null {
  if (!loteExigeSolucao(acao)) return null;
  if ((acao.solucao ?? '').trim().length < MIN_SOLUCAO) return `Descreva a solução com pelo menos ${MIN_SOLUCAO} caracteres.`;
  return null;
}

/** Texto do comentário público da solução (mesmo formato do resolver individual). */
export function textoSolucaoLote(solucao: string): string {
  return `Solução: ${solucao.trim()}`;
}

export interface ResultadoLote {
  /** Chamados alterados (novas versões), na ordem da seleção. */
  alterados: Chamado[];
  /** Transferências de equipe a gravar (chamadoId → equipeId). */
  transferencias: { chamado: Chamado; equipeId: string }[];
  /** Quem ficou de fora e por quê (transição inválida, outra empresa…). */
  ignorados: { codigo: string; motivo: string }[];
}

/**
 * Aplica a ação em lote respeitando a máquina de estados e o recorte de
 * empresa: chamado de outra empresa (fora do filtro do técnico) nunca entra,
 * mesmo se o id vier na seleção. Quem chama confere a permissão antes.
 */
export function aplicarLote(
  selecionados: Chamado[],
  acao: AcaoLote,
  opcoes: { empresaFiltro?: string; agora?: Date; semConferirSolucao?: boolean } = {},
): ResultadoLote {
  const agora = opcoes.agora ?? new Date();
  const iso = agora.toISOString();
  const alterados: Chamado[] = [];
  const transferencias: ResultadoLote['transferencias'] = [];
  const ignorados: ResultadoLote['ignorados'] = [];
  const faltaSolucao = opcoes.semConferirSolucao ? null : validarSolucaoLote(acao);
  if (faltaSolucao) {
    // Sem solução, nada muda — nem a parte de prioridade/técnico do mesmo lote.
    return { alterados, transferencias, ignorados: selecionados.map((c) => ({ codigo: c.codigo, motivo: 'falta o texto da solução' })) };
  }

  for (const original of selecionados) {
    if (opcoes.empresaFiltro && opcoes.empresaFiltro !== 'todas' && empresaIdDoChamado(original) !== opcoes.empresaFiltro) {
      ignorados.push({ codigo: original.codigo, motivo: 'é de outra empresa (fora do filtro atual)' });
      continue;
    }
    let c = original;
    const feitos: string[] = [];
    if (acao.status && acao.status !== c.status) {
      if (!transicaoValida(c.status, acao.status)) {
        ignorados.push({
          codigo: c.codigo,
          motivo: `não pode ir de ${ROTULO_STATUS[c.status]} para ${ROTULO_STATUS[acao.status]}`,
        });
        continue;
      }
      c = aplicarTransicao(c, acao.status, agora);
      feitos.push(`status ${ROTULO_STATUS[acao.status]}`);
    }
    if (acao.prioridade && acao.prioridade !== c.prioridade) {
      c = { ...c, prioridade: acao.prioridade };
      feitos.push('prioridade');
    }
    if (acao.tecnico !== undefined && acao.tecnico !== c.tecnico) {
      c = { ...c, tecnico: acao.tecnico, tecnicoId: null }; // id resolve por nome no repositório; nunca herda o anterior
      feitos.push(acao.tecnico ? `atribuído a ${acao.tecnico}` : 'sem técnico');
    }
    if (acao.equipeId) {
      transferencias.push({ chamado: c, equipeId: acao.equipeId });
      feitos.push('equipe');
    }
    if (!feitos.length) {
      ignorados.push({ codigo: original.codigo, motivo: 'já estava assim' });
      continue;
    }
    alterados.push({
      ...c,
      atualizadoEm: iso,
      historico: [
        ...c.historico,
        { id: `ev-${agora.getTime()}-lote-${c.id}`, descricao: `Ação em lote: ${feitos.join(', ')}`, criadoEm: iso },
      ],
    });
  }
  return { alterados, transferencias, ignorados };
}

/**
 * Prévia para a confirmação do lote: quais códigos vão mudar e quais ficam de
 * fora (e por quê), antes de a pessoa escrever a solução.
 */
export function previaLote(selecionados: Chamado[], acao: AcaoLote, opcoes: { empresaFiltro?: string; agora?: Date } = {}): {
  vaoMudar: string[];
  ficamDeFora: ResultadoLote['ignorados'];
} {
  const r = aplicarLote(selecionados, acao, { ...opcoes, semConferirSolucao: true });
  return { vaoMudar: r.alterados.map((c) => c.codigo), ficamDeFora: r.ignorados };
}

export interface DependenciasLote {
  /** Versão atual do chamado (o que está na tela agora), ou null se sumiu. */
  atual: (id: string) => Chamado | null;
  /** Publica o comentário público e devolve o chamado já com ele. Lança se falhar. */
  comentar: (chamado: Chamado, texto: string) => Promise<Chamado>;
  /** Grava `novo` sobre `anterior`. Lança se falhar. */
  salvar: (novo: Chamado, anterior: Chamado) => Promise<Chamado>;
  /** Bloqueio de negócio (ex.: aprovação pendente) ou null. */
  bloqueio?: (anterior: Chamado, novo: Chamado) => string | null;
  /** Texto do erro para a pessoa (sem erro cru). */
  mensagemErro?: (e: unknown) => string;
}

export interface ExecucaoLote {
  salvos: Chamado[];
  ignorados: ResultadoLote['ignorados'];
  transferencias: ResultadoLote['transferencias'];
  /** Quantas soluções foram publicadas como comentário. */
  solucoes: number;
}

/**
 * Executa o lote na ordem certa, chamado a chamado:
 * 1. confere bloqueio;
 * 2. se resolve/fecha: publica a solução (comentário público) PRIMEIRO; se
 *    falhar, NADA muda naquele chamado (sem resolver sem explicação);
 * 3. refaz a ação sobre a versão já comentada e grava o status/campos.
 * Vale igual na demonstração e na conta real (quem chama injeta o repositório).
 */
export async function executarLote(
  selecionados: Chamado[],
  acao: AcaoLote,
  deps: DependenciasLote,
  opcoes: { empresaFiltro?: string; agora?: Date } = {},
): Promise<ExecucaoLote> {
  const erro = deps.mensagemErro ?? ((e: unknown) => (e instanceof Error ? e.message : 'erro desconhecido'));
  const r = aplicarLote(selecionados, acao, opcoes);
  const salvos: Chamado[] = [];
  const ignorados = [...r.ignorados];
  const falharam = new Set<string>();
  let solucoes = 0;
  const exige = loteExigeSolucao(acao);
  for (const alterado of r.alterados) {
    const anterior = deps.atual(alterado.id);
    if (!anterior) continue;
    const bloqueio = deps.bloqueio?.(anterior, alterado) ?? null;
    if (bloqueio) {
      ignorados.push({ codigo: alterado.codigo, motivo: bloqueio });
      falharam.add(alterado.id);
      continue;
    }
    let base = anterior;
    let novo = alterado;
    if (exige) {
      try {
        base = await deps.comentar(anterior, textoSolucaoLote(acao.solucao ?? ''));
        solucoes++;
      } catch (e) {
        ignorados.push({ codigo: alterado.codigo, motivo: `a solução não foi registrada (${erro(e)}); o status não mudou` });
        falharam.add(alterado.id);
        continue;
      }
      const refeito = aplicarLote([base], acao, opcoes);
      if (!refeito.alterados[0]) {
        ignorados.push({ codigo: alterado.codigo, motivo: `solução registrada, mas o status não mudou (${refeito.ignorados[0]?.motivo ?? 'mudou enquanto isso'})` });
        falharam.add(alterado.id);
        continue;
      }
      novo = refeito.alterados[0];
    }
    try {
      salvos.push(await deps.salvar(novo, base));
    } catch (e) {
      ignorados.push({ codigo: alterado.codigo, motivo: exige ? `solução registrada, mas o status não mudou (${erro(e)})` : erro(e) });
      falharam.add(alterado.id);
    }
  }
  return { salvos, ignorados, transferencias: r.transferencias.filter((t) => !falharam.has(t.chamado.id)), solucoes };
}
