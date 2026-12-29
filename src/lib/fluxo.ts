// Regras do fluxo de atendimento usadas pelas ações rápidas, pelo quadro (kanban) e pelo detalhe.
import {
  ROTULO_STATUS,
  STATUS_LIST,
  TRANSICOES,
  transicaoValida,
  type Chamado,
  type Status,
  type Usuario,
} from './domain';

export function estaEncerrado(status: Status): boolean {
  return status === 'resolvido' || status === 'fechado';
}

/** A transição "para frente" de cada status (o caminho feliz do atendimento). */
export const PROXIMO_STATUS: Record<Status, Status | null> = {
  aberto: 'em_atendimento',
  em_atendimento: 'resolvido',
  aguardando_solicitante: 'em_atendimento',
  resolvido: 'fechado',
  fechado: null,
};

export interface AcaoRapida {
  para: Status;
  /** Texto curto do botão (ex.: "Resolver"). */
  rotulo: string;
  /** Texto completo, para title (ex.: "Marcar como resolvido"). O
   *  aria-label começa pelo rótulo visível (WCAG label-in-name). */
  descricao: string;
}

/** Rótulo do botão que leva o chamado de `de` para `para` (mesmos textos do detalhe). */
export function rotuloTransicao(de: Status, para: Status): string {
  if (para === 'aguardando_solicitante') return 'Aguardar solicitante';
  if (para === 'em_atendimento')
    return de === 'aberto' ? 'Iniciar atendimento' : de === 'aguardando_solicitante' ? 'Retomar atendimento' : 'Voltar para atendimento';
  if (para === 'resolvido') return 'Marcar como resolvido';
  if (para === 'fechado') return 'Fechar chamado';
  return de === 'fechado' ? 'Reabrir chamado' : 'Voltar para a fila';
}

const ROTULO_CURTO: Record<Status, string> = {
  aberto: 'Reabrir',
  em_atendimento: 'Iniciar',
  aguardando_solicitante: 'Aguardar',
  resolvido: 'Resolver',
  fechado: 'Fechar',
};

/** Próxima ação principal do chamado, ou null se não houver (chamado fechado). */
export function proximaAcao(chamado: Pick<Chamado, 'status'>): AcaoRapida | null {
  const para = PROXIMO_STATUS[chamado.status];
  if (!para || !transicaoValida(chamado.status, para)) return null;
  return { para, rotulo: ROTULO_CURTO[para], descricao: rotuloTransicao(chamado.status, para) };
}

/** Todas as ações de status possíveis a partir do status atual (para o menu de mover do quadro). */
export function acoesDisponiveis(chamado: Pick<Chamado, 'status'>): AcaoRapida[] {
  return TRANSICOES[chamado.status].map((para) => ({
    para,
    rotulo: ROTULO_STATUS[para],
    descricao: rotuloTransicao(chamado.status, para),
  }));
}

/** Fechar encerra o chamado de vez (só volta reabrindo), então pede confirmação. */
export function exigeConfirmacao(para: Status): boolean {
  return para === 'fechado';
}

/** Técnico pode assumir um chamado ativo que ainda não é dele. */
export function podeAssumir(chamado: Chamado, usuario: Pick<Usuario, 'nome' | 'papel'>): boolean {
  return usuario.papel === 'tecnico' && !estaEncerrado(chamado.status) && chamado.tecnico !== usuario.nome;
}

/** Atribui (ou remove, com null) o técnico, registrando no histórico. Imutável. */
export function atribuirChamado(chamado: Chamado, tecnico: string | null, agora: Date = new Date(), tecnicoId?: string | null): Chamado {
  const iso = agora.toISOString();
  return {
    ...chamado,
    tecnico,
    // Trocar de técnico sem id novo NÃO herda o id do anterior.
    tecnicoId: tecnico ? (tecnicoId ?? (tecnico === chamado.tecnico ? chamado.tecnicoId ?? null : null)) : null,
    atualizadoEm: iso,
    historico: [
      ...chamado.historico,
      {
        id: `ev-${agora.getTime()}-${chamado.historico.length}`,
        descricao: tecnico ? `Atribuído para ${tecnico}` : 'Atribuição removida',
        criadoEm: iso,
      },
    ],
  };
}

export type ResultadoDrop =
  | { ok: true }
  | { ok: false; motivo: 'mesmo_status' | 'transicao_invalida'; mensagem: string };

/** Valida soltar um cartão do quadro na coluna `para`. */
export function validarDrop(de: Status, para: Status): ResultadoDrop {
  if (de === para) return { ok: false, motivo: 'mesmo_status', mensagem: `O chamado já está em ${ROTULO_STATUS[para]}.` };
  if (!transicaoValida(de, para)) {
    const permitidos = TRANSICOES[de].map((s) => ROTULO_STATUS[s]).join(' ou ');
    return {
      ok: false,
      motivo: 'transicao_invalida',
      mensagem: `Não é possível mover de ${ROTULO_STATUS[de]} para ${ROTULO_STATUS[para]}. De ${ROTULO_STATUS[de]}, o chamado só pode ir para ${permitidos}.`,
    };
  }
  return { ok: true };
}

/** Agrupa os chamados nas colunas do quadro, mantendo a ordem recebida. */
export function agruparPorStatus(chamados: Chamado[]): Record<Status, Chamado[]> {
  const grupos = Object.fromEntries(STATUS_LIST.map((s) => [s, [] as Chamado[]])) as Record<Status, Chamado[]>;
  for (const c of chamados) grupos[c.status].push(c);
  return grupos;
}

/**
 * Carimba quem fez nos eventos NOVOS do histórico (os que não estavam em
 * `anterior`). Evento que já traz autor fica como está; o que já existia não é
 * reescrito. Na conta real o servidor grava historico.autor_id = quem está
 * logado — este carimbo é o equivalente na demonstração e vale até a releitura.
 */
export function carimbarAutor(novo: Chamado, anterior: Pick<Chamado, 'historico'> | null, autor: Pick<Usuario, 'nome'> & { id?: string | null }): Chamado {
  const conhecidos = new Set((anterior?.historico ?? []).map((h) => h.id));
  let mudou = false;
  const historico = novo.historico.map((h) => {
    if (conhecidos.has(h.id) || h.autor || h.autorId) return h;
    mudou = true;
    return { ...h, autor: autor.nome, ...(autor.id ? { autorId: autor.id } : {}) };
  });
  return mudou ? { ...novo, historico } : novo;
}

/** "Assumir": atribui o chamado ao próprio técnico logado. */
export function assumirChamado(chamado: Chamado, usuario: Pick<Usuario, 'nome' | 'id'>, agora: Date = new Date()): Chamado {
  return atribuirChamado(chamado, usuario.nome, agora, usuario.id ?? null);
}
