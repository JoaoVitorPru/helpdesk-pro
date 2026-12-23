// Motor de regras: gatilhos por evento (chamado criado, comentário, status) e
// por tempo (sem resposta há X horas), condições simples e ações (prioridade,
// atribuir, macro, notificar). Puro e portável: o mesmo código pode rodar numa
// Edge Function acionada por Database Webhook.
//
// Regras não disparam outras regras (uma passada por evento) — evita laço.

import {
  ROTULO_PRIORIDADE,
  ROTULO_STATUS,
  normalizarTexto,
  primeiraResposta,
  type Categoria,
  type Chamado,
  type Prioridade,
  type Status,
} from './domain';
import { atribuirChamado, estaEncerrado } from './fluxo';
import { aplicarMacro, type Macro } from './macros';

export type GatilhoRegra = 'chamado_criado' | 'comentario_adicionado' | 'status_alterado' | 'sem_resposta';

export const ROTULO_GATILHO: Record<GatilhoRegra, string> = {
  chamado_criado: 'Quando um chamado é criado',
  comentario_adicionado: 'Quando alguém comenta',
  status_alterado: 'Quando o status muda',
  sem_resposta: 'Quando fica sem resposta do técnico',
};

export interface CondicoesRegra {
  categoria?: Categoria | null;
  prioridade?: Prioridade | null;
  /** Status (atual) do chamado — no gatilho de status, é o status de destino. */
  status?: Status | null;
  /** Palavra ou expressão no título, descrição ou (no gatilho de comentário) no comentário. */
  palavra?: string;
}

export type AcaoRegra =
  | { tipo: 'prioridade'; valor: Prioridade }
  | { tipo: 'atribuir'; tecnico: string }
  | { tipo: 'macro'; macroId: string }
  | { tipo: 'notificar'; mensagem: string };

export interface Regra {
  id: string;
  nome: string;
  ativa: boolean;
  gatilho: GatilhoRegra;
  /** Só para 'sem_resposta': horas corridas desde a abertura sem resposta humana de técnico. */
  horas?: number;
  condicoes: CondicoesRegra;
  acoes: AcaoRegra[];
  /** Regra embutida (escalonamento de SLA): liga/desliga, mas a lógica é do sistema. */
  sistema?: 'escalonamento';
}

export interface ExecucaoRegra {
  id: string;
  regraId: string;
  regraNome: string;
  gatilho: GatilhoRegra;
  chamadoId: string;
  chamadoCodigo: string;
  em: string;
  efeitos: string[];
  ignoradas: string[];
}

export const ID_REGRA_ESCALONAMENTO = 'rg-sistema-escalonamento';

export const REGRAS_PADRAO: Regra[] = [
  {
    id: ID_REGRA_ESCALONAMENTO,
    nome: 'Escalonamento de SLA',
    ativa: true,
    gatilho: 'sem_resposta',
    condicoes: { status: 'aberto' },
    acoes: [{ tipo: 'notificar', mensagem: 'Alta/crítica parada em Aberto após 25% do prazo: sobe para Crítica e avisa a gestão.' }],
    sistema: 'escalonamento',
  },
  {
    id: 'rg-seguranca',
    nome: 'Suspeita de phishing vai direto para crítica',
    ativa: true,
    gatilho: 'chamado_criado',
    condicoes: { palavra: 'link' , categoria: 'Segurança' },
    acoes: [
      { tipo: 'prioridade', valor: 'critica' },
      { tipo: 'notificar', mensagem: 'Possível incidente de segurança — verificar logs de login e redefinir senha.' },
    ],
  },
  {
    id: 'rg-impressora',
    nome: 'Impressoras com a Beatriz',
    ativa: true,
    gatilho: 'chamado_criado',
    condicoes: { categoria: 'Impressora' },
    acoes: [{ tipo: 'atribuir', tecnico: 'Beatriz Santos' }],
  },
  {
    id: 'rg-sem-resposta',
    nome: 'Sem resposta há 4 horas',
    ativa: true,
    gatilho: 'sem_resposta',
    horas: 4,
    condicoes: {},
    acoes: [{ tipo: 'notificar', mensagem: 'Chamado sem nenhuma resposta da equipe há mais de 4 horas.' }],
  },
];

const PREFIXO = 'Automação “';
const PREFIXO_AVISO = 'Aviso da automação “';

/** A regra já atuou neste chamado? (marca no histórico, persiste também no Supabase) */
export function jaAplicada(chamado: Chamado, regra: Pick<Regra, 'nome'> & { id?: string }): boolean {
  return chamado.historico.some((h) => {
    // Marcador só conta em evento de automação: "oi [regra:x]" forjado pelo
    // solicitante (histórico via API) não bloqueia a regra. O SQL v8 também
    // prefixa "Solicitante: " nesses casos.
    const deAutomacao = h.descricao.startsWith('Automação') || h.descricao.startsWith('Aviso da automação');
    if (deAutomacao && regra.id && h.descricao.includes(`[regra:${regra.id}]`)) return true;
    return h.descricao.startsWith(`${PREFIXO}${regra.nome}”`) || h.descricao.startsWith(`${PREFIXO_AVISO}${regra.nome}”`);
  });
}

/** Evento de histórico gerado por uma ação "notificar" (vira notificação para a equipe). */
export function ehAvisoDeAutomacao(descricao: string): boolean {
  return descricao.startsWith(PREFIXO_AVISO);
}

export interface ContextoRegra {
  macros: Macro[];
  agora: Date;
  /** Nome usado como autor de macros/"atribuir a mim" (técnico logado ou o motor). */
  executor: string;
  /** Texto do comentário que disparou o gatilho 'comentario_adicionado'. */
  textoComentario?: string;
  /** Técnicos que existem no backend; "atribuir" a alguém fora da lista é ignorado. */
  tecnicosValidos?: (string | { id: string; nome: string })[];
}

/** Verifica as condições. Condição ausente = qualquer valor. */
export function condicoesAtendidas(regra: Regra, chamado: Chamado, textoComentario = ''): boolean {
  const { categoria, prioridade, status, palavra } = regra.condicoes;
  if (categoria && chamado.categoria !== categoria) return false;
  if (prioridade && chamado.prioridade !== prioridade) return false;
  if (status && chamado.status !== status) return false;
  if (palavra && palavra.trim()) {
    const alvo = normalizarTexto(`${chamado.titulo} ${chamado.descricao} ${textoComentario}`);
    if (!alvo.includes(normalizarTexto(palavra.trim()))) return false;
  }
  return true;
}

/** "sem_resposta": ativo, sem resposta humana de técnico e aberto há pelo menos `horas`. */
export function semRespostaHa(chamado: Chamado, horas: number, agora: Date): boolean {
  if (estaEncerrado(chamado.status)) return false;
  if (primeiraResposta(chamado)) return false;
  return agora.getTime() - new Date(chamado.criadoEm).getTime() >= horas * 3_600_000;
}

export interface ResultadoRegras {
  chamado: Chamado;
  /** Textos de macros a publicar como comentário automático. */
  comentarios: string[];
  execucoes: ExecucaoRegra[];
  /** Regras que deixaram de valer por mudança de uma regra anterior (conflito). */
  conflitos?: string[];
}

function evento(chamado: Chamado, descricao: string, agora: Date, sufixo: string) {
  return { id: `ev-${agora.getTime()}-${chamado.historico.length}-${sufixo}`, descricao, criadoEm: agora.toISOString() };
}

function executar(regra: Regra, chamado: Chamado, ctx: ContextoRegra, n: number): { chamado: Chamado; comentario: string; execucao: ExecucaoRegra } | null {
  let c = chamado;
  const efeitos: string[] = [];
  const ignoradas: string[] = [];
  let comentario = '';
  const avisos: string[] = [];
  for (const acao of regra.acoes) {
    if (acao.tipo === 'prioridade') {
      if (c.prioridade === acao.valor) {
        ignoradas.push(`prioridade já era ${ROTULO_PRIORIDADE[acao.valor]}`);
        continue;
      }
      efeitos.push(`prioridade ${ROTULO_PRIORIDADE[c.prioridade]} → ${ROTULO_PRIORIDADE[acao.valor]}`);
      c = { ...c, prioridade: acao.valor };
    } else if (acao.tipo === 'atribuir') {
      if (!acao.tecnico || c.tecnico === acao.tecnico) {
        ignoradas.push(acao.tecnico ? `já atribuído a ${acao.tecnico}` : 'técnico não informado');
        continue;
      }
      const tecnicoValido = ctx.tecnicosValidos?.find((t) => (typeof t === 'string' ? t : t.nome) === acao.tecnico);
      if (ctx.tecnicosValidos && !tecnicoValido) {
        ignoradas.push(`${acao.tecnico} não está cadastrado como técnico`);
        continue;
      }
      c = atribuirChamado(c, acao.tecnico, ctx.agora, typeof tecnicoValido === 'object' ? tecnicoValido.id : null);
      efeitos.push(`atribuído a ${acao.tecnico}`);
    } else if (acao.tipo === 'macro') {
      const macro = ctx.macros.find((m) => m.id === acao.macroId);
      if (!macro) {
        ignoradas.push('macro não encontrada (foi excluída?)');
        continue;
      }
      // "Atribuir a mim" não faz sentido numa automação (não há "mim"): use a ação "atribuir".
      const r = aplicarMacro(c, { ...macro, acoes: { ...macro.acoes, atribuirAMim: false } }, { nome: ctx.executor }, ctx.agora);
      if (macro.acoes.atribuirAMim) ignoradas.push('“atribuir a mim” da macro não vale em automação');
      c = r.chamado;
      if (r.comentario) comentario = r.comentario;
      if (r.aplicadas.length || r.comentario)
        efeitos.push(`macro “${macro.nome}”${r.aplicadas.length ? ` (${r.aplicadas.join(', ')})` : ''}`);
      ignoradas.push(...r.ignoradas);
    } else if (acao.tipo === 'notificar') {
      avisos.push(acao.mensagem.trim() || 'verificar chamado');
      efeitos.push('equipe notificada');
    }
  }
  if (efeitos.length === 0) return null;
  const iso = ctx.agora.toISOString();
  c = {
    ...c,
    atualizadoEm: iso,
    historico: [
      ...c.historico,
      evento(c, `${PREFIXO}${regra.nome}” [regra:${regra.id}]: ${efeitos.join('; ')}`, ctx.agora, `rg${n}`),
      ...avisos.map((a, i) => evento(c, `${PREFIXO_AVISO}${regra.nome}” [regra:${regra.id}]: ${a}`, ctx.agora, `av${n}-${i}`)),
    ],
  };
  return {
    chamado: c,
    comentario,
    execucao: {
      id: `ex-${ctx.agora.getTime().toString(36)}-${regra.id}-${chamado.id}`,
      regraId: regra.id,
      regraNome: regra.nome,
      gatilho: regra.gatilho,
      chamadoId: chamado.id,
      chamadoCodigo: chamado.codigo,
      em: iso,
      efeitos,
      ignoradas,
    },
  };
}

/** Roda as regras ativas de um gatilho de evento sobre o chamado (uma passada, na ordem da lista). */
export function avaliarRegras(regras: Regra[], gatilho: Exclude<GatilhoRegra, 'sem_resposta'>, chamado: Chamado, ctx: ContextoRegra): ResultadoRegras {
  let c = chamado;
  const comentarios: string[] = [];
  const execucoes: ExecucaoRegra[] = [];
  const conflitos: string[] = [];
  regras
    .filter((r) => r.ativa && !r.sistema && r.gatilho === gatilho)
    .forEach((regra, n) => {
      // Condições valem pelo chamado do EVENTO (regra não dispara regra),
      // mas são REVALIDADAS no estado atual: se uma regra anterior mudou o
      // chamado e esta deixou de valer, não aplica e registra o conflito.
      if (!condicoesAtendidas(regra, chamado, ctx.textoComentario)) return;
      if (!condicoesAtendidas(regra, c, ctx.textoComentario)) {
        conflitos.push(`“${regra.nome}” não rodou: uma regra anterior mudou o chamado e as condições deixaram de valer.`);
        return;
      }
      const r = executar(regra, c, ctx, n);
      if (!r) return;
      c = r.chamado;
      if (r.comentario) comentarios.push(r.comentario);
      execucoes.push(r.execucao);
    });
  return { chamado: c, comentarios, execucoes, conflitos };
}

/** Varredura por tempo: regras 'sem_resposta' que ainda não atuaram em cada chamado. */
export function avaliarRegrasPorTempo(regras: Regra[], chamados: Chamado[], ctx: ContextoRegra): ResultadoRegras[] {
  const doTempo = regras.filter((r) => r.ativa && !r.sistema && r.gatilho === 'sem_resposta' && (r.horas ?? 0) > 0);
  const resultados: ResultadoRegras[] = [];
  for (const chamado of chamados) {
    let c = chamado;
    const comentarios: string[] = [];
    const execucoes: ExecucaoRegra[] = [];
    doTempo.forEach((regra, n) => {
      if (jaAplicada(chamado, regra)) return;
      if (!semRespostaHa(chamado, regra.horas!, ctx.agora)) return;
      if (!condicoesAtendidas(regra, c)) return;
      const r = executar(regra, c, ctx, n);
      if (!r) return;
      c = r.chamado;
      if (r.comentario) comentarios.push(r.comentario);
      execucoes.push(r.execucao);
    });
    if (execucoes.length) resultados.push({ chamado: c, comentarios, execucoes });
  }
  return resultados;
}

/** Quais chamados a regra pegaria agora (pré-visualização na tela de automação). */
export function previaRegra(regra: Regra, chamados: Chamado[], agora: Date): Chamado[] {
  return chamados.filter((c) => {
    if (regra.gatilho === 'sem_resposta') return !jaAplicada(c, regra) && semRespostaHa(c, regra.horas ?? 0, agora) && condicoesAtendidas(regra, c);
    if (regra.gatilho === 'chamado_criado') return condicoesAtendidas(regra, c);
    return !estaEncerrado(c.status) && condicoesAtendidas(regra, c);
  });
}

export function validarRegra(r: Regra, macros: Macro[]): string | null {
  if (r.nome.trim().length < 3) return 'Dê um nome à regra (mínimo de 3 caracteres).';
  if (r.sistema) return null;
  if (r.gatilho === 'sem_resposta' && !((r.horas ?? 0) >= 1 && (r.horas ?? 0) <= 720)) return 'Informe de 1 a 720 horas.';
  if (r.acoes.length === 0) return 'Adicione pelo menos uma ação.';
  for (const a of r.acoes) {
    if (a.tipo === 'atribuir' && !a.tecnico) return 'Escolha o técnico da ação “atribuir”.';
    if (a.tipo === 'macro' && !macros.some((m) => m.id === a.macroId)) return 'Escolha a macro da ação.';
    if (a.tipo === 'notificar' && !a.mensagem.trim()) return 'Escreva a mensagem da notificação.';
  }
  return null;
}

/** Frase legível da regra: "Quando um chamado é criado, se categoria é Impressora: atribuir a Beatriz". */
export function descreverRegra(r: Regra, macros: Macro[] = []): string {
  const condicoes: string[] = [];
  if (r.condicoes.categoria) condicoes.push(`categoria é ${r.condicoes.categoria}`);
  if (r.condicoes.prioridade) condicoes.push(`prioridade é ${ROTULO_PRIORIDADE[r.condicoes.prioridade]}`);
  if (r.condicoes.status) condicoes.push(`status é ${ROTULO_STATUS[r.condicoes.status]}`);
  if (r.condicoes.palavra?.trim()) condicoes.push(`o texto contém “${r.condicoes.palavra.trim()}”`);
  const acoes = r.acoes.map((a) => {
    if (a.tipo === 'prioridade') return `prioridade → ${ROTULO_PRIORIDADE[a.valor]}`;
    if (a.tipo === 'atribuir') return `atribuir a ${a.tecnico || '…'}`;
    if (a.tipo === 'macro') return `aplicar macro “${macros.find((m) => m.id === a.macroId)?.nome ?? '…'}”`;
    return 'notificar a equipe';
  });
  const quando = r.gatilho === 'sem_resposta' && r.horas ? `Quando fica ${r.horas}h sem resposta do técnico` : ROTULO_GATILHO[r.gatilho];
  return `${quando}${condicoes.length ? `, se ${condicoes.join(' e ')}` : ''}: ${acoes.join(', ') || 'nenhuma ação'}.`;
}
