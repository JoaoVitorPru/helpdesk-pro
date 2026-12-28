// Onda 4 (v8.4) — regras puras: página de status pública + aviso de
// incidente, widget de chat embutível, CMDB com impacto por grafo, ordem de
// serviço em campo (offline local), fluxo visual das regras e importação CSV.
// Sem UI, sem armazenamento, sem serviço externo: discovery automático, GPS/
// roteirização e chat entre aparelhos são custo/operação (ver README).

import {
  CATEGORIAS,
  PRIORIDADES,
  ROTULO_PRIORIDADE,
  ROTULO_STATUS,
  normalizarTexto,
  type Categoria,
  type Prioridade,
} from './domain';
import { TIPOS_ATIVO, type Ativo, type SituacaoAtivo, type TipoAtivo } from './ativos';

const SITUACOES_ATIVO: SituacaoAtivo[] = ['em_uso', 'estoque', 'manutencao', 'baixado'];
import { ROTULO_GATILHO, type Regra } from './regras';
import type { Macro } from './macros';

let seq = 0;
const novoId = (prefixo: string, agora: Date) =>
  `${prefixo}-${agora.getTime().toString(36)}-${(++seq).toString(36)}`;

// ---------------------------------------------------------------------------
// 1. Página de status: serviços, incidentes, histórico e aviso (broadcast)
// ---------------------------------------------------------------------------

export type EstadoServico = 'operando' | 'degradado' | 'fora';
export const ROTULO_ESTADO_SERVICO: Record<EstadoServico, string> = {
  operando: 'Operando normalmente',
  degradado: 'Degradado (lento ou instável)',
  fora: 'Fora do ar',
};

export interface ServicoStatus {
  id: string;
  nome: string;
  descricao: string;
  estado: EstadoServico;
  /** null = todas as empresas (aparece na página pública). */
  empresaId: string | null;
  atualizadoEm: string;
  atualizadoPor: string;
}

export type EstadoIncidente = 'investigando' | 'identificado' | 'monitorando' | 'resolvido';
export const ROTULO_ESTADO_INCIDENTE: Record<EstadoIncidente, string> = {
  investigando: 'Investigando',
  identificado: 'Causa identificada, corrigindo',
  monitorando: 'Corrigido, monitorando',
  resolvido: 'Resolvido',
};

export interface IncidenteStatus {
  id: string;
  titulo: string;
  mensagem: string;
  estado: EstadoIncidente;
  /** Incidente maior (major incident): aviso ganha destaque para todos. */
  maior: boolean;
  servicoIds: string[];
  /** Vínculo com o trabalho interno: problema (PB-), chamado (CH-) ou mudança (GM-). */
  vinculoCodigo: string | null;
  empresaId: string | null;
  criadoEm: string;
  atualizadoEm: string;
  resolvidoEm: string | null;
  atualizadoPor: string;
}

export interface HistoricoStatus {
  id: string;
  servicoId: string;
  servicoNome: string;
  de: EstadoServico;
  para: EstadoServico;
  motivo: string;
  em: string;
  por: string;
}

/** Resumo honesto do topo da página pública. */
export function resumoStatus(servicos: ServicoStatus[]): { estado: EstadoServico; texto: string } {
  if (servicos.some((s) => s.estado === 'fora'))
    return { estado: 'fora', texto: 'Um ou mais serviços estão fora do ar. Estamos cuidando disso.' };
  if (servicos.some((s) => s.estado === 'degradado'))
    return { estado: 'degradado', texto: 'Algum serviço está degradado (lento ou instável).' };
  return { estado: 'operando', texto: 'Todos os serviços operando normalmente.' };
}

/** Muda o estado de um serviço e devolve o registro de histórico junto. */
export function mudarEstadoServico(
  servicos: ServicoStatus[],
  id: string,
  para: EstadoServico,
  por: string,
  motivo: string,
  agora: Date = new Date(),
): { servicos: ServicoStatus[]; historico: HistoricoStatus | null } {
  const alvo = servicos.find((s) => s.id === id);
  if (!alvo || alvo.estado === para) return { servicos, historico: null };
  return {
    servicos: servicos.map((s) =>
      s.id === id ? { ...s, estado: para, atualizadoEm: agora.toISOString(), atualizadoPor: por } : s,
    ),
    historico: {
      id: novoId('hs', agora),
      servicoId: id,
      servicoNome: alvo.nome,
      de: alvo.estado,
      para,
      motivo: motivo.trim(),
      em: agora.toISOString(),
      por,
    },
  };
}

export function validarIncidente(i: Pick<IncidenteStatus, 'titulo' | 'mensagem' | 'vinculoCodigo'>): string | null {
  if (i.titulo.trim().length < 4) return 'Dê um título curto ao incidente (ex.: “Wi-Fi do 2º andar instável”).';
  if (i.mensagem.trim().length < 8) return 'Explique em linguagem simples o que está acontecendo e o que a pessoa deve fazer.';
  if (i.vinculoCodigo && !/^(CH|PB|GM)-[\w-]{1,30}$/i.test(i.vinculoCodigo.trim()))
    return 'Vínculo inválido: use um código como CH-1042, PB-101 ou GM-201.';
  return null;
}

/** Incidentes em andamento (não resolvidos), maiores primeiro. */
export function incidentesAtivos(incidentes: IncidenteStatus[], empresaId?: string | null): IncidenteStatus[] {
  return incidentes
    .filter((i) => i.estado !== 'resolvido')
    .filter((i) => empresaId === undefined || i.empresaId === null || i.empresaId === empresaId)
    .sort((a, b) => Number(b.maior) - Number(a.maior) || b.atualizadoEm.localeCompare(a.atualizadoEm));
}

/** Histórico recente da página pública: incidentes resolvidos + mudanças de estado. */
export function historicoRecente(
  incidentes: IncidenteStatus[],
  historico: HistoricoStatus[],
  limite = 10,
): { em: string; texto: string }[] {
  const deIncidentes = incidentes
    .filter((i) => i.estado === 'resolvido' && i.resolvidoEm)
    .map((i) => ({ em: i.resolvidoEm as string, texto: `Incidente resolvido: ${i.titulo}` }));
  const deServicos = historico.map((h) => ({
    em: h.em,
    texto: `${h.servicoNome}: ${ROTULO_ESTADO_SERVICO[h.de].toLowerCase()} → ${ROTULO_ESTADO_SERVICO[h.para].toLowerCase()}${h.motivo ? ` (${h.motivo})` : ''}`,
  }));
  return [...deIncidentes, ...deServicos].sort((a, b) => b.em.localeCompare(a.em)).slice(0, limite);
}

/**
 * Aviso (broadcast) dentro do app para solicitantes: o incidente ativo mais
 * importante da empresa da pessoa (ou de todas). null = nada a avisar.
 */
export function avisoParaSolicitante(
  incidentes: IncidenteStatus[],
  empresaId: string | null | undefined,
): IncidenteStatus | null {
  return incidentesAtivos(incidentes, empresaId ?? null)[0] ?? null;
}

// ---------------------------------------------------------------------------
// 2. Widget de chat embutível (script próprio, sem terceiro)
// ---------------------------------------------------------------------------

export const ROTA_STATUS = '#/status';
export const ROTA_WIDGET = '#/widget';

export function lerRotaPublicaOnda4(hash: string): 'status' | 'widget' | null {
  if (hash === ROTA_STATUS || hash.startsWith(`${ROTA_STATUS}?`)) return 'status';
  if (hash === ROTA_WIDGET || hash.startsWith(`${ROTA_WIDGET}?`)) return 'widget';
  return null;
}

/** Pré-chat do widget: nome obrigatório; e-mail opcional, mas válido se vier. */
export function validarPreChat(nome: string, email: string): string | null {
  if (nome.trim().length < 2) return 'Diga seu nome para a TI saber com quem fala.';
  const e = email.trim();
  if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return 'Confira o e-mail: ele parece incompleto.';
  return null;
}

/**
 * Snippet para colar em qualquer site: carrega widget.js desta mesma origem,
 * que desenha o botão "Falar com a TI" e abre widget.html num iframe
 * (página própria fora do hash desde a v8.27; #/widget é só acesso direto).
 */
export function snippetWidget(baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  return `<script src="${base}/widget.js" data-helpdesk="${base}" async></script>`;
}

// ---------------------------------------------------------------------------
// 3. CMDB simples: itens de configuração, relacionamentos e impacto
// ---------------------------------------------------------------------------

export type TipoItemConfig = 'servico' | 'sistema' | 'ativo';
export const ROTULO_TIPO_ITEM: Record<TipoItemConfig, string> = {
  servico: 'Serviço',
  sistema: 'Sistema',
  ativo: 'Ativo/equipamento',
};

export interface ItemConfig {
  id: string;
  nome: string;
  tipo: TipoItemConfig;
  descricao: string;
  responsavel: string;
  criticidade: 'baixa' | 'media' | 'alta';
  empresaId: string | null;
  /** Ativo do inventário ligado (quando tipo = ativo). */
  ativoId: string | null;
}

export type TipoRelacionamento = 'depende_de' | 'roda_em' | 'conectado_a';
export const ROTULO_RELACIONAMENTO: Record<TipoRelacionamento, string> = {
  depende_de: 'depende de',
  roda_em: 'roda em',
  conectado_a: 'conectado a',
};

export interface Relacionamento {
  id: string;
  /** Quem depende/roda/conecta… */
  deId: string;
  /** …de/em/a quem. Se `paraId` cair, `deId` é afetado (depende_de/roda_em). */
  paraId: string;
  tipo: TipoRelacionamento;
}

export interface VinculoCmdb {
  id: string;
  itemId: string;
  tipo: 'chamado' | 'problema' | 'mudanca';
  codigo: string;
}

/** Há caminho de dependência de `origem` até `destino`? (detecção de ciclo) */
function alcanca(relacionamentos: Relacionamento[], origem: string, destino: string): boolean {
  const vistos = new Set<string>();
  const pilha = [origem];
  while (pilha.length) {
    const atual = pilha.pop() as string;
    if (atual === destino) return true;
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    for (const r of relacionamentos) {
      if (r.deId === atual && r.tipo !== 'conectado_a') pilha.push(r.paraId);
    }
  }
  return false;
}

export function validarRelacionamento(
  itens: ItemConfig[],
  relacionamentos: Relacionamento[],
  novo: Pick<Relacionamento, 'deId' | 'paraId' | 'tipo'>,
): string | null {
  if (!itens.some((i) => i.id === novo.deId) || !itens.some((i) => i.id === novo.paraId))
    return 'Escolha os dois itens do relacionamento.';
  if (novo.deId === novo.paraId) return 'Um item não se relaciona consigo mesmo.';
  if (relacionamentos.some((r) => r.deId === novo.deId && r.paraId === novo.paraId && r.tipo === novo.tipo))
    return 'Esse relacionamento já existe.';
  if (novo.tipo !== 'conectado_a' && alcanca(relacionamentos, novo.paraId, novo.deId))
    return 'Isso criaria um ciclo de dependência (A depende de B que depende de A). Revise os relacionamentos.';
  return null;
}

export interface ItemAfetado {
  item: ItemConfig;
  /** 1 = afetado direto; 2+ = afetado por tabela. */
  nivel: number;
}

/**
 * "Se cair X, afeta Y": sobe o grafo ao contrário pelas dependências
 * (depende_de/roda_em). conectado_a não propaga queda — é só ligação.
 */
export function afetadosPorQueda(
  itens: ItemConfig[],
  relacionamentos: Relacionamento[],
  itemId: string,
): ItemAfetado[] {
  const porId = new Map(itens.map((i) => [i.id, i]));
  if (!porId.has(itemId)) return [];
  const nivel = new Map<string, number>([[itemId, 0]]);
  let fronteira = [itemId];
  while (fronteira.length) {
    const proxima: string[] = [];
    for (const atual of fronteira) {
      for (const r of relacionamentos) {
        if (r.tipo === 'conectado_a' || r.paraId !== atual || nivel.has(r.deId)) continue;
        nivel.set(r.deId, (nivel.get(atual) ?? 0) + 1);
        proxima.push(r.deId);
      }
    }
    fronteira = proxima;
  }
  return [...nivel.entries()]
    .filter(([id]) => id !== itemId)
    .map(([id, n]) => ({ item: porId.get(id) as ItemConfig, nivel: n }))
    .filter((x) => x.item)
    .sort((a, b) => a.nivel - b.nivel || a.item.nome.localeCompare(b.item.nome));
}

/** De quem este item depende (direto e por tabela), para a ficha do item. */
export function dependenciasDe(
  itens: ItemConfig[],
  relacionamentos: Relacionamento[],
  itemId: string,
): ItemAfetado[] {
  const porId = new Map(itens.map((i) => [i.id, i]));
  if (!porId.has(itemId)) return [];
  const nivel = new Map<string, number>([[itemId, 0]]);
  let fronteira = [itemId];
  while (fronteira.length) {
    const proxima: string[] = [];
    for (const atual of fronteira) {
      for (const r of relacionamentos) {
        if (r.tipo === 'conectado_a' || r.deId !== atual || nivel.has(r.paraId)) continue;
        nivel.set(r.paraId, (nivel.get(atual) ?? 0) + 1);
        proxima.push(r.paraId);
      }
    }
    fronteira = proxima;
  }
  return [...nivel.entries()]
    .filter(([id]) => id !== itemId)
    .map(([id, n]) => ({ item: porId.get(id) as ItemConfig, nivel: n }))
    .filter((x) => x.item)
    .sort((a, b) => a.nivel - b.nivel || a.item.nome.localeCompare(b.item.nome));
}

export function validarVinculoCmdb(codigo: string, tipo: VinculoCmdb['tipo']): string | null {
  const prefixo = tipo === 'chamado' ? 'CH' : tipo === 'problema' ? 'PB' : 'GM';
  if (!new RegExp(`^${prefixo}-[\\w-]{1,30}$`, 'i').test(codigo.trim()))
    return `Código inválido para ${tipo}: use algo como ${prefixo}-1042.`;
  return null;
}

// ---------------------------------------------------------------------------
// 4. Field service básico: ordem de serviço em campo, offline local
// ---------------------------------------------------------------------------

export type EstadoOrdem = 'agendada' | 'em_campo' | 'concluida' | 'cancelada';
export const ROTULO_ESTADO_ORDEM: Record<EstadoOrdem, string> = {
  agendada: 'Agendada',
  em_campo: 'Em campo',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

export interface ItemChecklist {
  id: string;
  texto: string;
  feito: boolean;
}

export interface Evidencia {
  id: string;
  nome: string;
  /** dataURL da foto (mesmo caminho dos anexos do chamado, sem EXIF). */
  url: string;
  em: string;
}

export interface OrdemServico {
  id: string;
  codigo: string; // OS-301
  chamadoId: string;
  chamadoCodigo: string;
  titulo: string;
  tecnico: string;
  local: string;
  agendadaPara: string; // ISO
  estado: EstadoOrdem;
  checklist: ItemChecklist[];
  evidencias: Evidencia[];
  /** dataURL do desenho da assinatura na tela; null = ainda não assinou. */
  assinatura: string | null;
  assinadoPor: string;
  observacao: string;
  criadaEm: string;
  atualizadaEm: string;
  concluidaEm: string | null;
  /** Mexeu sem rede: aguardando sincronizar (local) quando a rede voltar. */
  pendenteSincronia: boolean;
  sincronizadaEm: string | null;
}

export const CHECKLIST_PADRAO = [
  'Confirmar com a pessoa o problema no local',
  'Executar o serviço combinado',
  'Testar com a pessoa antes de sair',
  'Registrar o que foi feito na observação',
];

export function proximoCodigoOrdem(ordens: OrdemServico[]): string {
  const maior = ordens.reduce((m, o) => {
    const n = Number(o.codigo.replace(/\D/g, ''));
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 300);
  return `OS-${maior + 1}`;
}

export function criarOrdem(
  ordens: OrdemServico[],
  dados: { chamadoId: string; chamadoCodigo: string; titulo: string; tecnico: string; local: string; agendadaPara: string },
  agora: Date = new Date(),
): OrdemServico {
  return {
    id: novoId('os', agora),
    codigo: proximoCodigoOrdem(ordens),
    chamadoId: dados.chamadoId,
    chamadoCodigo: dados.chamadoCodigo,
    titulo: dados.titulo.trim(),
    tecnico: dados.tecnico,
    local: dados.local.trim(),
    agendadaPara: dados.agendadaPara,
    estado: 'agendada',
    checklist: CHECKLIST_PADRAO.map((texto, i) => ({ id: `ck-${i + 1}`, texto, feito: false })),
    evidencias: [],
    assinatura: null,
    assinadoPor: '',
    observacao: '',
    criadaEm: agora.toISOString(),
    atualizadaEm: agora.toISOString(),
    concluidaEm: null,
    pendenteSincronia: false,
    sincronizadaEm: agora.toISOString(),
  };
}

const TRANSICOES_ORDEM: Record<EstadoOrdem, EstadoOrdem[]> = {
  agendada: ['em_campo', 'cancelada'],
  em_campo: ['concluida', 'cancelada', 'agendada'],
  concluida: [],
  cancelada: ['agendada'],
};

/** O que falta para concluir (checklist + assinatura de quem recebeu). */
export function pendenciasConclusao(o: OrdemServico): string[] {
  const falta: string[] = [];
  const abertos = o.checklist.filter((c) => !c.feito).length;
  if (abertos) falta.push(`${abertos} item(ns) do checklist sem marcar`);
  if (!o.assinatura) falta.push('assinatura de quem recebeu o serviço');
  if (o.assinatura && o.assinadoPor.trim().length < 2) falta.push('nome de quem assinou');
  return falta;
}

export function mudarEstadoOrdem(
  o: OrdemServico,
  para: EstadoOrdem,
  agora: Date = new Date(),
  online = true,
): { ok: true; ordem: OrdemServico } | { ok: false; erro: string } {
  if (!TRANSICOES_ORDEM[o.estado].includes(para))
    return { ok: false, erro: `Não dá para ir de “${ROTULO_ESTADO_ORDEM[o.estado]}” para “${ROTULO_ESTADO_ORDEM[para]}”.` };
  if (para === 'concluida') {
    const falta = pendenciasConclusao(o);
    if (falta.length) return { ok: false, erro: `Antes de concluir: ${falta.join('; ')}.` };
  }
  return {
    ok: true,
    ordem: {
      ...o,
      estado: para,
      atualizadaEm: agora.toISOString(),
      concluidaEm: para === 'concluida' ? agora.toISOString() : o.concluidaEm,
      pendenteSincronia: !online,
      sincronizadaEm: online ? agora.toISOString() : o.sincronizadaEm,
    },
  };
}

/** Agenda do dia de um técnico (dia local AAAA-MM-DD), em ordem de horário. */
export function agendaDoDia(ordens: OrdemServico[], tecnico: string, dia: string): OrdemServico[] {
  return ordens
    .filter((o) => o.tecnico === tecnico && o.estado !== 'cancelada')
    .filter((o) => {
      const d = new Date(o.agendadaPara);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return iso === dia;
    })
    .sort((a, b) => a.agendadaPara.localeCompare(b.agendadaPara));
}

/** Sincroniza (local) o que foi mexido offline: marca hora e limpa a fila. */
export function sincronizarOrdens(ordens: OrdemServico[], agora: Date = new Date()): OrdemServico[] {
  return ordens.map((o) =>
    o.pendenteSincronia ? { ...o, pendenteSincronia: false, sincronizadaEm: agora.toISOString() } : o,
  );
}

// ---------------------------------------------------------------------------
// 5. Workflow visual das regras: blocos gatilho → condição → ação
// ---------------------------------------------------------------------------

export interface BlocoFluxo {
  tipo: 'gatilho' | 'condicao' | 'acao';
  titulo: string;
  detalhe: string;
}

/** A regra existente desenhada em blocos (mesmo motor, só leitura guiada). */
export function blocosDaRegra(regra: Regra, macros: Macro[] = []): BlocoFluxo[] {
  const blocos: BlocoFluxo[] = [
    {
      tipo: 'gatilho',
      titulo: ROTULO_GATILHO[regra.gatilho],
      detalhe:
        regra.gatilho === 'sem_resposta' && regra.horas
          ? `Depois de ${regra.horas}h sem resposta humana do técnico`
          : regra.sistema
            ? 'Regra do sistema (escalonamento de SLA): liga/desliga, lógica fixa'
            : 'Dispara na hora do evento, no navegador de quem está logado',
    },
  ];
  const c = regra.condicoes;
  if (c.categoria) blocos.push({ tipo: 'condicao', titulo: `Categoria é ${c.categoria}`, detalhe: 'Só chamados dessa categoria' });
  if (c.prioridade) blocos.push({ tipo: 'condicao', titulo: `Prioridade é ${ROTULO_PRIORIDADE[c.prioridade]}`, detalhe: 'Só chamados nessa prioridade' });
  if (c.status) blocos.push({ tipo: 'condicao', titulo: `Status é ${ROTULO_STATUS[c.status]}`, detalhe: 'Status atual do chamado' });
  if (c.palavra?.trim()) blocos.push({ tipo: 'condicao', titulo: `Contém “${c.palavra.trim()}”`, detalhe: 'No título, na descrição ou no comentário' });
  if (blocos.length === 1)
    blocos.push({ tipo: 'condicao', titulo: 'Sem condição extra', detalhe: 'Vale para todo chamado do gatilho' });
  for (const a of regra.acoes) {
    if (a.tipo === 'prioridade')
      blocos.push({ tipo: 'acao', titulo: `Mudar prioridade para ${ROTULO_PRIORIDADE[a.valor]}`, detalhe: 'Registrado no histórico do chamado' });
    else if (a.tipo === 'atribuir')
      blocos.push({ tipo: 'acao', titulo: `Atribuir para ${a.tecnico}`, detalhe: 'A pessoa recebe a notificação interna' });
    else if (a.tipo === 'macro') {
      const macro = macros.find((m) => m.id === a.macroId);
      blocos.push({ tipo: 'acao', titulo: `Aplicar a macro “${macro?.nome ?? a.macroId}”`, detalhe: 'Texto e ações da macro, respeitando o status' });
    } else blocos.push({ tipo: 'acao', titulo: 'Avisar a equipe', detalhe: a.mensagem });
  }
  return blocos;
}

// ---------------------------------------------------------------------------
// 6. Importação CSV (chamados, ativos, solicitantes) com prévia e validação
// ---------------------------------------------------------------------------

export type TipoImportacao = 'chamados' | 'ativos' | 'solicitantes';

export interface SolicitanteImportado {
  id: string;
  nome: string;
  email: string;
  departamento: string;
  empresaId: string | null;
  importadoEm: string;
}

/** Lê CSV de verdade: aspas, aspas escapadas, ; ou , (detecta), BOM, CRLF. */
export function lerCsv(texto: string): string[][] {
  const limpo = texto.replace(/^\uFEFF/, '');
  const primeiraLinha = limpo.split(/\r?\n/, 1)[0] ?? '';
  const separador = (primeiraLinha.match(/;/g)?.length ?? 0) >= (primeiraLinha.match(/,/g)?.length ?? 0) ? ';' : ',';
  const linhas: string[][] = [];
  let linha: string[] = [];
  let celula = '';
  let aspas = false;
  for (let i = 0; i < limpo.length; i++) {
    const ch = limpo[i];
    if (aspas) {
      if (ch === '"') {
        if (limpo[i + 1] === '"') { celula += '"'; i++; }
        else aspas = false;
      } else celula += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === separador) { linha.push(celula); celula = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && limpo[i + 1] === '\n') i++;
      linha.push(celula); celula = '';
      if (linha.some((c) => c.trim() !== '')) linhas.push(linha);
      linha = [];
    } else celula += ch;
  }
  linha.push(celula);
  if (linha.some((c) => c.trim() !== '')) linhas.push(linha);
  return linhas.map((l) => l.map((c) => c.trim()));
}

function dataIsoValida(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

const chaveCabecalho = (s: string) => normalizarTexto(s).replace(/[^a-z0-9]/g, '');

export interface LinhaImportacao {
  /** Número da linha no arquivo (cabeçalho = 1). */
  numero: number;
  dados: Record<string, string>;
  erros: string[];
  duplicado: boolean;
}

export interface AnaliseImportacao {
  tipo: TipoImportacao;
  colunas: string[];
  linhas: LinhaImportacao[];
  validas: LinhaImportacao[];
  /** Erro do arquivo inteiro (sem cabeçalho, coluna obrigatória faltando…). */
  erroGeral: string | null;
}

const COLUNAS: Record<TipoImportacao, { obrigatorias: string[]; conhecidas: string[]; modelo: string }> = {
  chamados: {
    obrigatorias: ['titulo'],
    conhecidas: ['titulo', 'descricao', 'categoria', 'prioridade', 'solicitante', 'departamento'],
    modelo: 'titulo;descricao;categoria;prioridade;solicitante;departamento\nWi-Fi não conecta;Sala 3 sem rede desde cedo;Rede;alta;Fernanda Rocha;Financeiro',
  },
  ativos: {
    obrigatorias: ['patrimonio', 'tipo', 'modelo', 'responsavel'],
    conhecidas: ['patrimonio', 'tipo', 'modelo', 'responsavel', 'departamento', 'numeroserie', 'garantiaate', 'situacao'],
    modelo: 'patrimonio;tipo;modelo;responsavel;departamento;numeroSerie;garantiaAte;situacao\nPAT-00999;Notebook;Dell Latitude 5440;Fernanda Rocha;Financeiro;ABC123;2027-12-31;em_uso',
  },
  solicitantes: {
    obrigatorias: ['nome'],
    conhecidas: ['nome', 'email', 'departamento'],
    modelo: 'nome;email;departamento\nFernanda Rocha;fernanda@empresa.com.br;Financeiro',
  },
};

export const modeloCsv = (tipo: TipoImportacao) => COLUNAS[tipo].modelo;

function categoriaDe(texto: string): Categoria | null {
  const alvo = normalizarTexto(texto);
  return CATEGORIAS.find((c) => normalizarTexto(c) === alvo) ?? null;
}
function prioridadeDe(texto: string): Prioridade | null {
  const alvo = normalizarTexto(texto);
  return PRIORIDADES.find((p) => p === alvo || normalizarTexto(ROTULO_PRIORIDADE[p]) === alvo) ?? null;
}
function tipoAtivoDe(texto: string): TipoAtivo | null {
  const alvo = normalizarTexto(texto);
  return TIPOS_ATIVO.find((t) => normalizarTexto(t) === alvo) ?? null;
}
function situacaoDe(texto: string): SituacaoAtivo | null {
  const alvo = normalizarTexto(texto).replace(/ /g, '_');
  return SITUACOES_ATIVO.find((s) => s === alvo) ?? null;
}

/**
 * Analisa o arquivo sem gravar nada: prévia linha a linha, erro claro e
 * duplicado marcado (contra o cadastro atual e dentro do próprio arquivo).
 */
export const MAX_CSV_CARACTERES = 2_000_000;
export const MAX_CSV_CELULA = 5_000;
export const MAX_CSV_COLUNAS = 50;

export function analisarImportacao(
  tipo: TipoImportacao,
  texto: string,
  existentes: { ativos?: Ativo[]; solicitantes?: SolicitanteImportado[]; titulosChamados?: string[] } = {},
): AnaliseImportacao {
  // Teto antes de parsear: arquivo gigante travava a aba e célula de
  // megabytes virava chamado/ativo válido (auditoria onda 3).
  if (texto.length > MAX_CSV_CARACTERES)
    return {
      tipo, colunas: [], linhas: [], validas: [],
      erroGeral: 'Arquivo grande demais (máximo de 2 MB de texto). Divida em partes menores para conferir com calma.',
    };
  const grade = lerCsv(texto);
  if (grade.length < 2)
    return { tipo, colunas: [], linhas: [], validas: [], erroGeral: 'Arquivo vazio ou só com cabeçalho. Baixe o modelo e preencha uma linha por item.' };
  const cabecalho = grade[0].map(chaveCabecalho);
  if (cabecalho.length > MAX_CSV_COLUNAS)
    return { tipo, colunas: cabecalho, linhas: [], validas: [], erroGeral: `Cabeçalho com mais de ${MAX_CSV_COLUNAS} colunas: confira se o arquivo é mesmo o modelo de importação.` };
  const spec = COLUNAS[tipo];
  const conhecidasNoCabecalho = cabecalho.filter((c) => spec.conhecidas.includes(c));
  if (new Set(conhecidasNoCabecalho).size !== conhecidasNoCabecalho.length)
    return { tipo, colunas: cabecalho, linhas: [], validas: [], erroGeral: 'Cabeçalho com coluna repetida: cada coluna do modelo deve aparecer uma vez só.' };
  const faltando = spec.obrigatorias.filter((c) => !cabecalho.includes(c));
  if (faltando.length)
    return {
      tipo, colunas: cabecalho, linhas: [], validas: [],
      erroGeral: `Falta a coluna obrigatória “${faltando.join('”, “')}” no cabeçalho. Baixe o modelo para ver o formato certo.`,
    };
  if (grade.length - 1 > 1000)
    return { tipo, colunas: cabecalho, linhas: [], validas: [], erroGeral: 'Arquivo com mais de 1.000 linhas: divida em partes menores para conferir com calma.' };

  const vistos = new Set<string>();
  if (tipo === 'ativos') for (const a of existentes.ativos ?? []) vistos.add(`pat:${normalizarTexto(a.patrimonio)}`);
  if (tipo === 'solicitantes')
    for (const s of existentes.solicitantes ?? []) {
      if (s.email) vistos.add(`email:${s.email.toLowerCase()}`);
      vistos.add(`nome:${normalizarTexto(s.nome)}`);
    }
  if (tipo === 'chamados') for (const t of existentes.titulosChamados ?? []) vistos.add(`titulo:${normalizarTexto(t)}`);

  const linhas: LinhaImportacao[] = grade.slice(1).map((celulas, i) => {
    const dados: Record<string, string> = {};
    cabecalho.forEach((col, j) => { if (spec.conhecidas.includes(col)) dados[col] = celulas[j] ?? ''; });
    const erros: string[] = [];
    if (Object.values(dados).some((v) => v.length > MAX_CSV_CELULA))
      erros.push(`Célula longa demais (máximo de ${MAX_CSV_CELULA} caracteres por campo).`);
    let duplicado = false;
    const marcarDup = (chave: string, rotulo: string) => {
      if (vistos.has(chave)) { duplicado = true; erros.push(`Duplicado: ${rotulo} já existe (cadastro atual ou linha anterior).`); }
      else vistos.add(chave);
    };
    if (tipo === 'chamados') {
      if ((dados.titulo ?? '').trim().length < 3) erros.push('Título muito curto (mínimo 3 letras).');
      if (dados.categoria && !categoriaDe(dados.categoria))
        erros.push(`Categoria “${dados.categoria}” não existe. Use uma destas: ${CATEGORIAS.join(', ')}.`);
      if (dados.prioridade && !prioridadeDe(dados.prioridade))
        erros.push(`Prioridade “${dados.prioridade}” inválida. Use: baixa, media, alta ou critica.`);
      if (dados.titulo) marcarDup(`titulo:${normalizarTexto(dados.titulo)}`, 'um chamado com esse título');
    } else if (tipo === 'ativos') {
      if (!dados.patrimonio?.trim()) erros.push('Patrimônio vazio.');
      if (!tipoAtivoDe(dados.tipo ?? '')) erros.push(`Tipo “${dados.tipo}” inválido. Use um destes: ${TIPOS_ATIVO.join(', ')}.`);
      if ((dados.modelo ?? '').trim().length < 2) erros.push('Informe marca e modelo.');
      if (!dados.responsavel?.trim()) erros.push('Informe o responsável (pessoa ou setor).');
      if (dados.garantiaate && !dataIsoValida(dados.garantiaate))
        erros.push('Garantia deve ser uma data real AAAA-MM-DD (ex.: 2027-12-31) ou ficar vazia.');
      if (dados.situacao && !situacaoDe(dados.situacao))
        erros.push(`Situação “${dados.situacao}” inválida. Use: em_uso, estoque, manutencao ou baixado.`);
      if (dados.patrimonio) marcarDup(`pat:${normalizarTexto(dados.patrimonio)}`, `o patrimônio ${dados.patrimonio}`);
    } else {
      if ((dados.nome ?? '').trim().length < 2) erros.push('Nome muito curto.');
      if (dados.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(dados.email.trim()))
        erros.push(`E-mail “${dados.email}” parece incompleto.`);
      if (dados.email) marcarDup(`email:${dados.email.trim().toLowerCase()}`, 'esse e-mail');
      else if (dados.nome) marcarDup(`nome:${normalizarTexto(dados.nome)}`, 'uma pessoa com esse nome');
    }
    return { numero: i + 2, dados, erros, duplicado };
  });
  return { tipo, colunas: cabecalho, linhas, validas: linhas.filter((l) => l.erros.length === 0), erroGeral: null };
}

/** Linha válida de ativo → Ativo do inventário. */
export function ativoDaLinha(l: LinhaImportacao, agora: Date = new Date()): Ativo {
  return {
    id: novoId('ativo', agora),
    patrimonio: l.dados.patrimonio.trim(),
    tipo: tipoAtivoDe(l.dados.tipo) as TipoAtivo,
    modelo: l.dados.modelo.trim(),
    numeroSerie: (l.dados.numeroserie ?? '').trim(),
    responsavel: l.dados.responsavel.trim(),
    departamento: (l.dados.departamento ?? '').trim(),
    garantiaAte: (l.dados.garantiaate ?? '').trim(),
    situacao: situacaoDe(l.dados.situacao ?? '') ?? 'em_uso',
    observacao: 'Importado por CSV.',
    empresaId: null,
  };
}

export function solicitanteDaLinha(l: LinhaImportacao, agora: Date = new Date()): SolicitanteImportado {
  return {
    id: novoId('sol', agora),
    nome: l.dados.nome.trim(),
    email: (l.dados.email ?? '').trim().toLowerCase(),
    departamento: (l.dados.departamento ?? '').trim(),
    empresaId: null,
    importadoEm: agora.toISOString(),
  };
}

/** Linha válida de chamado → dados de abertura (categoria/prioridade com padrão). */
export function chamadoDaLinha(l: LinhaImportacao): {
  titulo: string; descricao: string; categoria: Categoria; prioridade: Prioridade;
  solicitante: string; departamento: string;
} {
  return {
    titulo: l.dados.titulo.trim(),
    descricao: (l.dados.descricao ?? '').trim() || 'Chamado importado por CSV (sem descrição no arquivo).',
    categoria: categoriaDe(l.dados.categoria ?? '') ?? 'Outro',
    prioridade: prioridadeDe(l.dados.prioridade ?? '') ?? 'media',
    solicitante: (l.dados.solicitante ?? '').trim(),
    departamento: (l.dados.departamento ?? '').trim(),
  };
}

// ---------------------------------------------------------------------------
// Dados da onda (persistidos como parte 'onda4' da operação)
// ---------------------------------------------------------------------------

export interface DadosOnda4 {
  servicos: ServicoStatus[];
  incidentes: IncidenteStatus[];
  historico: HistoricoStatus[];
  itensCmdb: ItemConfig[];
  relacionamentos: Relacionamento[];
  vinculosCmdb: VinculoCmdb[];
  ordens: OrdemServico[];
  solicitantes: SolicitanteImportado[];
  /** Migração v8.4: permissões novas já aplicadas aos cargos salvos. */
  permissoesAplicadas: boolean;
}

const servicosPadrao = (agora: Date): ServicoStatus[] =>
  [
    ['E-mail corporativo', 'Caixas de e-mail da empresa'],
    ['Rede e Wi-Fi', 'Internet e rede interna dos escritórios'],
    ['Sistemas internos', 'Sistemas de gestão usados no dia a dia'],
    ['Portal de chamados', 'Esta central de ajuda'],
  ].map(([nome, descricao], i) => ({
    id: `svc-${i + 1}`,
    nome,
    descricao,
    estado: 'operando' as EstadoServico,
    empresaId: null,
    atualizadoEm: agora.toISOString(),
    atualizadoPor: 'sistema',
  }));

/** Conta real: serviços padrão operando; o resto começa vazio (nada fictício). */
export function dadosOnda4Padrao(agora: Date = new Date()): DadosOnda4 {
  return {
    servicos: servicosPadrao(agora),
    incidentes: [],
    historico: [],
    itensCmdb: [],
    relacionamentos: [],
    vinculosCmdb: [],
    ordens: [],
    solicitantes: [],
    permissoesAplicadas: false,
  };
}

/** Exemplos da demonstração (rotulados na interface). */
export function dadosOnda4Exemplo(agora: Date = new Date()): DadosOnda4 {
  const ha = (horas: number) => new Date(agora.getTime() - horas * 3_600_000).toISOString();
  const hojeAs = (h: number, m: number) => {
    const d = new Date(agora);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };
  const base = dadosOnda4Padrao(agora);
  const servicos = base.servicos.map((s) =>
    s.id === 'svc-2'
      ? { ...s, estado: 'degradado' as EstadoServico, atualizadoEm: ha(2), atualizadoPor: 'Marina Costa' }
      : s,
  );
  const itensCmdb: ItemConfig[] = [
    { id: 'cmdb-portal', nome: 'Portal de chamados', tipo: 'servico', descricao: 'Central onde as pessoas abrem chamados', responsavel: 'Equipe de suporte', criticidade: 'alta', empresaId: null, ativoId: null },
    { id: 'cmdb-banco', nome: 'Banco de dados', tipo: 'sistema', descricao: 'Guarda chamados, artigos e cadastros', responsavel: 'Infraestrutura', criticidade: 'alta', empresaId: null, ativoId: null },
    { id: 'cmdb-servidor', nome: 'Servidor principal', tipo: 'ativo', descricao: 'Máquina que roda os sistemas internos', responsavel: 'Infraestrutura', criticidade: 'alta', empresaId: null, ativoId: null },
    { id: 'cmdb-wifi', nome: 'Wi-Fi dos escritórios', tipo: 'servico', descricao: 'Rede sem fio para notebooks e celulares', responsavel: 'Redes', criticidade: 'media', empresaId: null, ativoId: null },
    { id: 'cmdb-switch', nome: 'Switch do 2º andar', tipo: 'ativo', descricao: 'Distribui a rede do 2º andar', responsavel: 'Redes', criticidade: 'media', empresaId: null, ativoId: null },
    { id: 'cmdb-email', nome: 'E-mail corporativo', tipo: 'servico', descricao: 'Caixas de e-mail da empresa', responsavel: 'Equipe de suporte', criticidade: 'alta', empresaId: null, ativoId: null },
  ];
  return {
    ...base,
    servicos,
    incidentes: [
      {
        id: 'inc-exemplo-1',
        titulo: 'Wi-Fi do 2º andar instável',
        mensagem: 'A rede sem fio do 2º andar está caindo de tempos em tempos. Se precisar, use o cabo de rede da mesa ou trabalhe da sala de reuniões do 1º andar. Já estamos trocando o equipamento.',
        estado: 'identificado',
        maior: false,
        servicoIds: ['svc-2'],
        vinculoCodigo: 'PB-101',
        empresaId: null,
        criadoEm: ha(3),
        atualizadoEm: ha(2),
        resolvidoEm: null,
        atualizadoPor: 'Marina Costa',
      },
      {
        id: 'inc-exemplo-0',
        titulo: 'E-mail lento pela manhã',
        mensagem: 'As caixas de e-mail ficaram lentas no começo do expediente e já voltaram ao normal.',
        estado: 'resolvido',
        maior: false,
        servicoIds: ['svc-1'],
        vinculoCodigo: null,
        empresaId: null,
        criadoEm: ha(30),
        atualizadoEm: ha(26),
        resolvidoEm: ha(26),
        atualizadoPor: 'Alex Ribeiro',
      },
    ],
    historico: [
      { id: 'hs-exemplo-1', servicoId: 'svc-2', servicoNome: 'Rede e Wi-Fi', de: 'operando', para: 'degradado', motivo: 'switch do 2º andar falhando', em: ha(2), por: 'Marina Costa' },
      { id: 'hs-exemplo-0', servicoId: 'svc-1', servicoNome: 'E-mail corporativo', de: 'degradado', para: 'operando', motivo: 'fila de envio normalizada', em: ha(26), por: 'Alex Ribeiro' },
    ],
    itensCmdb,
    relacionamentos: [
      { id: 'rel-1', deId: 'cmdb-portal', paraId: 'cmdb-banco', tipo: 'depende_de' },
      { id: 'rel-2', deId: 'cmdb-banco', paraId: 'cmdb-servidor', tipo: 'roda_em' },
      { id: 'rel-3', deId: 'cmdb-wifi', paraId: 'cmdb-switch', tipo: 'depende_de' },
      { id: 'rel-4', deId: 'cmdb-email', paraId: 'cmdb-servidor', tipo: 'roda_em' },
    ],
    vinculosCmdb: [
      { id: 'vinc-1', itemId: 'cmdb-switch', tipo: 'problema', codigo: 'PB-101' },
    ],
    ordens: [
      {
        ...criarOrdem([], {
          chamadoId: '', chamadoCodigo: 'CH-1048',
          titulo: 'Trocar o switch do 2º andar',
          tecnico: 'Rafael Almeida', local: '2º andar, sala de rede',
          agendadaPara: hojeAs(10, 0),
        }, agora),
        codigo: 'OS-301',
      },
      {
        ...criarOrdem([], {
          chamadoId: '', chamadoCodigo: 'CH-1046',
          titulo: 'Instalar impressora nova no Financeiro',
          tecnico: 'Beatriz Santos', local: 'Financeiro, mesa da Fernanda',
          agendadaPara: hojeAs(14, 30),
        }, agora),
        codigo: 'OS-302',
      },
    ],
    solicitantes: [
      { id: 'sol-exemplo-1', nome: 'Fernanda Rocha', email: 'fernanda@empresa.com.br', departamento: 'Financeiro', empresaId: null, importadoEm: ha(48) },
    ],
  };
}
