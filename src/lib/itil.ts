// ITIL — Problema e Mudança (onda 4). Regras puras, sem dependência de UI.
//
// Chamado (incidente) resolve o sintoma de uma pessoa. Problema agrupa os
// chamados recorrentes da mesma causa: registra causa raiz e solução de
// contorno, e ao fechar reflete nos chamados ligados. Mudança registra o que
// vai ser alterado no ambiente, com risco/impacto, janela planejada,
// aprovação e resultado — ligada aos chamados/problemas que a motivaram.

import { aplicarTransicao, dataIsoValida, type Chamado, type Prioridade } from './domain';
import { bloqueioPorAprovacao, type Aprovacao } from './aprovacoes';

// ---- Problema ---------------------------------------------------------------

export type StatusProblema = 'investigando' | 'causa_identificada' | 'contorno_aplicado' | 'resolvido' | 'fechado';

export const ROTULO_STATUS_PROBLEMA: Record<StatusProblema, string> = {
  investigando: 'Investigando',
  causa_identificada: 'Causa identificada',
  contorno_aplicado: 'Solução de contorno aplicada',
  resolvido: 'Resolvido',
  fechado: 'Fechado',
};

export interface Problema {
  id: string;
  codigo: string; // PB-101
  titulo: string;
  descricao: string;
  status: StatusProblema;
  prioridade: Prioridade;
  responsavel: string;
  /** Códigos dos chamados (incidentes) agrupados neste problema. */
  chamados: string[];
  causaRaiz: string;
  solucaoContorno: string;
  solucaoDefinitiva: string;
  criadoEm: string;
  atualizadoEm: string;
  fechadoEm: string | null;
}

const TRANSICOES_PROBLEMA: Record<StatusProblema, StatusProblema[]> = {
  investigando: ['causa_identificada', 'contorno_aplicado', 'fechado'],
  causa_identificada: ['contorno_aplicado', 'resolvido', 'investigando'],
  contorno_aplicado: ['resolvido', 'causa_identificada'],
  resolvido: ['fechado', 'investigando'],
  fechado: ['investigando'],
};

export function transicoesProblema(status: StatusProblema): StatusProblema[] {
  return TRANSICOES_PROBLEMA[status];
}

/** O que falta para avançar o problema (null = pode). */
export function bloqueioProblema(p: Problema, para: StatusProblema): string | null {
  if (!transicoesProblema(p.status).includes(para))
    return `De “${ROTULO_STATUS_PROBLEMA[p.status]}” não dá para ir direto para “${ROTULO_STATUS_PROBLEMA[para]}”.`;
  if (para === 'causa_identificada' && !p.causaRaiz.trim())
    return 'Registre a causa raiz antes de marcar “Causa identificada”.';
  if (para === 'contorno_aplicado' && !p.solucaoContorno.trim())
    return 'Registre a solução de contorno antes de marcá-la como aplicada.';
  if (para === 'resolvido' && !p.solucaoDefinitiva.trim())
    return 'Registre a solução definitiva antes de resolver o problema.';
  return null;
}

export function avancarProblema(p: Problema, para: StatusProblema, agora: Date = new Date()): Problema {
  const bloqueio = bloqueioProblema(p, para);
  if (bloqueio) throw new Error(bloqueio);
  return {
    ...p,
    status: para,
    atualizadoEm: agora.toISOString(),
    fechadoEm: para === 'fechado' ? agora.toISOString() : para === 'investigando' ? null : p.fechadoEm,
  };
}

export function novoProblema(
  dados: { titulo: string; descricao: string; prioridade: Prioridade; responsavel: string; chamados: string[] },
  existentes: Problema[],
  agora: Date = new Date(),
): Problema {
  const maior = existentes.reduce((m, p) => Math.max(m, Number(p.codigo.replace(/\D/g, '')) || 100), 100);
  const iso = agora.toISOString();
  return {
    id: `pb-${agora.getTime().toString(36)}`,
    codigo: `PB-${maior + 1}`,
    titulo: dados.titulo.trim(),
    descricao: dados.descricao.trim(),
    status: 'investigando',
    prioridade: dados.prioridade,
    responsavel: dados.responsavel,
    chamados: [...new Set(dados.chamados)],
    causaRaiz: '',
    solucaoContorno: '',
    solucaoDefinitiva: '',
    criadoEm: iso,
    atualizadoEm: iso,
    fechadoEm: null,
  };
}

export function vincularChamadoAoProblema(p: Problema, codigoChamado: string, agora: Date = new Date()): Problema {
  if (p.status === 'fechado' || p.status === 'resolvido')
    throw new Error(`Problema ${p.codigo} já está ${p.status}; reabra antes de vincular chamados.`);
  if (p.chamados.includes(codigoChamado)) return p;
  return { ...p, chamados: [...p.chamados, codigoChamado], atualizadoEm: agora.toISOString() };
}

/** Problemas que contêm um chamado (para mostrar no detalhe). */
export function problemasDoChamado(problemas: Problema[], codigoChamado: string): Problema[] {
  return problemas.filter((p) => p.chamados.includes(codigoChamado));
}

/**
 * Fechar/resolver o problema reflete nos chamados ligados ainda ativos:
 * eles são resolvidos com a solução registrada no histórico. Chamado já
 * resolvido/fechado não é tocado. Retorna só os chamados alterados.
 */
export function refletirFechamentoNosChamados(
  problema: Problema,
  chamados: Chamado[],
  agora: Date = new Date(),
  aprovacoes: Aprovacao[] = [],
  autor = 'Equipe de suporte',
): Chamado[] {
  // Fechar sem solução registrada não resolve chamado nenhum.
  const solucao = problema.solucaoDefinitiva.trim() || problema.solucaoContorno.trim();
  if (!solucao) return [];
  if (problema.status !== 'resolvido' && problema.status !== 'fechado') return [];
  const alterados: Chamado[] = [];
  for (const c of chamados) {
    if (!problema.chamados.includes(c.codigo)) continue;
    // Aguardando o solicitante também reflete: a causa foi resolvida, ele
    // recebe a explicação e pode reabrir se o sintoma continuar.
    if (c.status !== 'aberto' && c.status !== 'em_atendimento' && c.status !== 'aguardando_solicitante') continue;
    // Aprovação pendente/recusada bloqueia também o reflexo do problema.
    const aprov = aprovacoes.find((a) => a.chamadoCodigo === c.codigo) ?? null;
    if (bloqueioPorAprovacao(aprov, c.status, 'resolvido')) continue;
    // A máquina de estados não pula etapa: aberto passa por em_atendimento.
    let atual = c;
    if (atual.status === 'aberto') atual = aplicarTransicao(atual, 'em_atendimento', agora);
    atual = aplicarTransicao(atual, 'resolvido', agora);
    alterados.push({
      ...atual,
      // A solução vai como comentário público: o solicitante vê POR QUE
      // resolveu, não só o status mudando (antes ia só para o histórico).
      comentarios: [
        ...atual.comentarios,
        {
          id: `cm-${problema.codigo.toLowerCase()}-${atual.codigo.toLowerCase()}`,
          autor,
          papel: 'tecnico' as const,
          texto: `Resolvemos a causa deste problema (${problema.codigo} — ${problema.titulo}). ${solucao} Se o sintoma voltar, reabra este chamado e conte o que aconteceu.`,
          criadoEm: agora.toISOString(),
          automatico: true,
        },
      ].filter((cm, i, lista) => lista.findIndex((x) => x.id === cm.id) === i),
      historico: [
        ...atual.historico,
        {
          id: `ev-${agora.getTime()}-${atual.codigo}-pb`,
          descricao: `Resolvido pelo problema ${problema.codigo} (${problema.titulo})${solucao ? `: ${solucao}` : ''}`,
          criadoEm: agora.toISOString(),
        },
      ],
    });
  }
  return alterados;
}

/** Sugestão de agrupamento: chamados ativos da mesma categoria (recorrência). */
export function candidatosAProblema(chamados: Chamado[], minimo = 2): { categoria: string; chamados: Chamado[] }[] {
  const porCategoria = new Map<string, Chamado[]>();
  for (const c of chamados) {
    // Aguardando o solicitante também reflete: a causa foi resolvida, ele
    // recebe a explicação e pode reabrir se o sintoma continuar.
    if (c.status !== 'aberto' && c.status !== 'em_atendimento' && c.status !== 'aguardando_solicitante') continue;
    const lista = porCategoria.get(c.categoria) ?? [];
    lista.push(c);
    porCategoria.set(c.categoria, lista);
  }
  return [...porCategoria.entries()]
    .filter(([, lista]) => lista.length >= minimo)
    .map(([categoria, lista]) => ({ categoria, chamados: lista }))
    .sort((a, b) => b.chamados.length - a.chamados.length);
}

// ---- Mudança ----------------------------------------------------------------

export type StatusMudanca =
  | 'rascunho'
  | 'aguardando_aprovacao'
  | 'aprovada'
  | 'recusada'
  | 'em_execucao'
  | 'concluida'
  | 'falhou'
  | 'cancelada';

export const ROTULO_STATUS_MUDANCA: Record<StatusMudanca, string> = {
  rascunho: 'Rascunho',
  aguardando_aprovacao: 'Aguardando aprovação',
  aprovada: 'Aprovada',
  recusada: 'Recusada',
  em_execucao: 'Em execução',
  concluida: 'Concluída com sucesso',
  falhou: 'Falhou (revertida)',
  cancelada: 'Cancelada',
};

export type NivelRisco = 'baixo' | 'medio' | 'alto';
export const ROTULO_RISCO: Record<NivelRisco, string> = { baixo: 'Baixo', medio: 'Médio', alto: 'Alto' };

export interface Mudanca {
  id: string;
  codigo: string; // GM-201 (gestão de mudança)
  titulo: string;
  descricao: string;
  /** O que acontece se der errado e como volta atrás. */
  planoRetorno: string;
  risco: NivelRisco;
  impacto: NivelRisco;
  status: StatusMudanca;
  responsavel: string;
  /** Janela planejada (ISO). */
  janelaInicio: string;
  janelaFim: string;
  /** Chamados e problemas ligados (códigos CH-/PB-). */
  vinculos: string[];
  aprovadaPor: string | null;
  aprovadaEm: string | null;
  comentarioAprovacao: string;
  resultado: string;
  criadoEm: string;
  atualizadoEm: string;
}

const TRANSICOES_MUDANCA: Record<StatusMudanca, StatusMudanca[]> = {
  rascunho: ['aguardando_aprovacao', 'cancelada'],
  aguardando_aprovacao: ['aprovada', 'recusada', 'cancelada'],
  aprovada: ['em_execucao', 'cancelada'],
  recusada: ['rascunho', 'cancelada'],
  em_execucao: ['concluida', 'falhou'],
  concluida: [],
  falhou: ['rascunho'],
  cancelada: ['rascunho'],
};

export function transicoesMudanca(status: StatusMudanca): StatusMudanca[] {
  return TRANSICOES_MUDANCA[status];
}

/** Pontuação de risco 1–9 (risco × impacto) e a leitura em português. */
export function pontuacaoRisco(m: Pick<Mudanca, 'risco' | 'impacto'>): { pontos: number; leitura: string } {
  const valor: Record<NivelRisco, number> = { baixo: 1, medio: 2, alto: 3 };
  const pontos = valor[m.risco] * valor[m.impacto];
  const leitura =
    pontos >= 6 ? 'Mudança crítica: exige janela fora do expediente e plano de retorno testado.'
    : pontos >= 3 ? 'Mudança relevante: janela planejada e comunicação aos afetados.'
    : 'Mudança simples: pode seguir o fluxo padrão.';
  return { pontos, leitura };
}

/** O que falta para avançar a mudança (null = pode). */
export function bloqueioMudanca(m: Mudanca, para: StatusMudanca, agora: Date = new Date()): string | null {
  if (!transicoesMudanca(m.status).includes(para))
    return `De “${ROTULO_STATUS_MUDANCA[m.status]}” não dá para ir direto para “${ROTULO_STATUS_MUDANCA[para]}”.`;
  if (para === 'aguardando_aprovacao' || para === 'aprovada' || para === 'em_execucao') {
    if (!dataIsoValida(m.janelaInicio) || !dataIsoValida(m.janelaFim))
      return 'Informe a janela planejada (início e fim válidos).';
    if (new Date(m.janelaFim) <= new Date(m.janelaInicio)) return 'A janela planejada precisa terminar depois de começar.';
  }
  if (para === 'aguardando_aprovacao') {
    if (!m.planoRetorno.trim()) return 'Descreva o plano de retorno (como desfazer) antes de pedir aprovação.';
    if (new Date(m.janelaFim).getTime() < agora.getTime()) return 'A janela planejada já passou; escolha uma janela futura.';
  }
  if ((para === 'concluida' || para === 'falhou') && !m.resultado.trim())
    return 'Registre o resultado (o que aconteceu) antes de encerrar a mudança.';
  return null;
}

export function avancarMudanca(
  m: Mudanca,
  para: StatusMudanca,
  quem: string,
  comentario = '',
  agora: Date = new Date(),
): Mudanca {
  const bloqueio = bloqueioMudanca(m, para, agora);
  if (bloqueio) throw new Error(bloqueio);
  const iso = agora.toISOString();
  return {
    ...m,
    status: para,
    atualizadoEm: iso,
    // Voltar a rascunho apaga aprovação/recusa e resultado anteriores.
    aprovadaPor: para === 'rascunho' ? null : para === 'aprovada' || para === 'recusada' ? quem : m.aprovadaPor,
    aprovadaEm: para === 'rascunho' ? null : para === 'aprovada' || para === 'recusada' ? iso : m.aprovadaEm,
    comentarioAprovacao: para === 'rascunho' ? '' : para === 'aprovada' || para === 'recusada' ? comentario : m.comentarioAprovacao,
    resultado: para === 'rascunho' ? '' : m.resultado,
  };
}

export function novaMudanca(
  dados: {
    titulo: string;
    descricao: string;
    planoRetorno: string;
    risco: NivelRisco;
    impacto: NivelRisco;
    responsavel: string;
    janelaInicio: string;
    janelaFim: string;
    vinculos: string[];
  },
  existentes: Mudanca[],
  agora: Date = new Date(),
): Mudanca {
  const maior = existentes.reduce((mx, m) => Math.max(mx, Number(m.codigo.replace(/\D/g, '')) || 200), 200);
  const iso = agora.toISOString();
  return {
    id: `gm-${agora.getTime().toString(36)}`,
    codigo: `GM-${maior + 1}`,
    titulo: dados.titulo.trim(),
    descricao: dados.descricao.trim(),
    planoRetorno: dados.planoRetorno.trim(),
    risco: dados.risco,
    impacto: dados.impacto,
    status: 'rascunho',
    responsavel: dados.responsavel,
    janelaInicio: dados.janelaInicio,
    janelaFim: dados.janelaFim,
    vinculos: [...new Set(dados.vinculos)],
    aprovadaPor: null,
    aprovadaEm: null,
    comentarioAprovacao: '',
    resultado: '',
    criadoEm: iso,
    atualizadoEm: iso,
  };
}

/** Mudanças cuja janela se sobrepõe à desta (conflito de janela). */
export function conflitosDeJanela(m: Mudanca, todas: Mudanca[]): Mudanca[] {
  if (!dataIsoValida(m.janelaInicio) || !dataIsoValida(m.janelaFim)) return [];
  const inicio = new Date(m.janelaInicio).getTime();
  const fim = new Date(m.janelaFim).getTime();
  return todas.filter((outra) => {
    if (outra.id === m.id) return false;
    if (outra.status === 'cancelada' || outra.status === 'recusada' || outra.status === 'concluida') return false;
    if (!dataIsoValida(outra.janelaInicio) || !dataIsoValida(outra.janelaFim)) return false;
    const oi = new Date(outra.janelaInicio).getTime();
    const of = new Date(outra.janelaFim).getTime();
    return inicio < of && oi < fim;
  });
}

// ---- Exemplos da demonstração ------------------------------------------------

const H = 60 * 60 * 1000;

export function problemasExemplo(agora: Date = new Date()): Problema[] {
  const iso = (horasAtras: number) => new Date(agora.getTime() - horasAtras * H).toISOString();
  return [
    {
      id: 'pb-ex-1',
      codigo: 'PB-101',
      titulo: 'Internet caindo repetidamente na Expedição',
      descricao: 'Quedas curtas de rede no setor de Expedição, várias vezes ao dia, afetando a separação de pedidos.',
      status: 'causa_identificada',
      prioridade: 'alta',
      responsavel: 'Rafael Almeida',
      chamados: ['CH-1045', 'CH-1040'],
      causaRaiz: 'Switch antigo do rack da Expedição reiniciando por superaquecimento (ventoinha parada).',
      solucaoContorno: 'Reiniciar o switch no início do turno e ligar os coletores no Wi-Fi da sala de reuniões.',
      solucaoDefinitiva: '',
      criadoEm: iso(72),
      atualizadoEm: iso(5),
      fechadoEm: null,
    },
    {
      id: 'pb-ex-2',
      codigo: 'PB-102',
      titulo: 'Impressoras do 2º andar atolando toda semana',
      descricao: 'Atolamento constante nas impressoras do 2º andar e etiquetas saindo em branco.',
      status: 'investigando',
      prioridade: 'media',
      responsavel: 'Alex Ribeiro',
      chamados: ['CH-1047', 'CH-1038'],
      causaRaiz: '',
      solucaoContorno: '',
      solucaoDefinitiva: '',
      criadoEm: iso(30),
      atualizadoEm: iso(30),
      fechadoEm: null,
    },
  ];
}

export function mudancasExemplo(agora: Date = new Date()): Mudanca[] {
  const iso = (horas: number) => new Date(agora.getTime() + horas * H).toISOString();
  // Próximo sábado 08:00–10:00 local (janela fora do expediente).
  const sabado = new Date(agora);
  sabado.setDate(sabado.getDate() + ((6 - sabado.getDay() + 7) % 7 || 7));
  sabado.setHours(8, 0, 0, 0);
  const sabadoFim = new Date(sabado.getTime() + 2 * H);
  return [
    {
      id: 'gm-ex-1',
      codigo: 'GM-201',
      titulo: 'Trocar o switch do rack da Expedição',
      descricao: 'Substituir o switch que superaquece por um novo com ventoinha redundante e atualizar o firmware.',
      planoRetorno: 'Manter o switch antigo configurado ao lado; se a rede não voltar em 15 min, religar os cabos nele.',
      risco: 'medio',
      impacto: 'alto',
      status: 'aguardando_aprovacao',
      responsavel: 'Rafael Almeida',
      janelaInicio: sabado.toISOString(),
      janelaFim: sabadoFim.toISOString(),
      vinculos: ['PB-101', 'CH-1045'],
      aprovadaPor: null,
      aprovadaEm: null,
      comentarioAprovacao: '',
      resultado: '',
      criadoEm: iso(-20),
      atualizadoEm: iso(-20),
    },
    {
      id: 'gm-ex-2',
      codigo: 'GM-202',
      titulo: 'Atualizar o Microsoft 365 dos notebooks do Financeiro',
      descricao: 'Aplicar a atualização semestral do Office em lote, fora do horário de fechamento.',
      planoRetorno: 'Restaurar a imagem anterior do notebook a partir do backup semanal.',
      risco: 'baixo',
      impacto: 'medio',
      status: 'aprovada',
      responsavel: 'Alex Ribeiro',
      janelaInicio: iso(48),
      janelaFim: iso(50),
      vinculos: ['CH-1048'],
      aprovadaPor: 'Marina Costa',
      aprovadaEm: iso(-4),
      comentarioAprovacao: 'Aprovado fora do fechamento do mês.',
      resultado: '',
      criadoEm: iso(-50),
      atualizadoEm: iso(-4),
    },
  ];
}
