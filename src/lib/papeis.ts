// Regras puras de papel (técnico x solicitante) — sem dependência de UI.

import type { Chamado, Status, Usuario } from './domain';

export type Papel = Usuario['papel'];
export type TelaApp = 'inicio' | 'dashboard' | 'chamados' | 'novo' | 'conhecimento';

export function ehTecnico(usuario: Pick<Usuario, 'papel'>): boolean {
  return usuario.papel === 'tecnico';
}

/** Só técnico gerencia (assumir, mudar status, fila, dashboard) — vale para demo e modo real. */
export function podeGerenciar(usuario: Pick<Usuario, 'papel'> | null | undefined): boolean {
  return !!usuario && ehTecnico(usuario);
}

/** Técnico vê todos os chamados; solicitante só os que ele mesmo abriu. */
export function chamadosVisiveisPara(chamados: Chamado[], usuario: Pick<Usuario, 'nome' | 'papel'>): Chamado[] {
  if (ehTecnico(usuario)) return chamados;
  return chamados.filter((c) => c.solicitante === usuario.nome);
}

export function telaInicial(papel: Papel): TelaApp {
  return papel === 'tecnico' ? 'dashboard' : 'inicio';
}

export function telasPermitidas(papel: Papel): TelaApp[] {
  return papel === 'tecnico'
    ? ['dashboard', 'chamados', 'novo', 'conhecimento']
    : ['inicio', 'novo', 'conhecimento'];
}

/** Rótulos de status na linguagem de quem pede ajuda. */
export const ROTULO_STATUS_SIMPLES: Record<Status, string> = {
  aberto: 'Aguardando atendimento',
  em_atendimento: 'Sendo atendido',
  resolvido: 'Resolvido',
  fechado: 'Concluído',
};

/** O que está acontecendo agora e qual é o próximo passo, para o solicitante. */
export const EXPLICACAO_STATUS_SIMPLES: Record<Status, string> = {
  aberto: 'Recebemos seu pedido. Em breve um técnico vai começar a cuidar dele.',
  em_atendimento: 'Um técnico está trabalhando no seu pedido. Fique de olho nas mensagens.',
  resolvido: 'O técnico informou que resolveu. Confira se ficou tudo certo e avalie.',
  fechado: 'Este pedido foi encerrado. Se o problema voltar, abra um novo chamado.',
};

const ATIVOS: Status[] = ['aberto', 'em_atendimento'];
const FINALIZADOS: Status[] = ['resolvido', 'fechado'];

export function chamadoAtivo(c: Pick<Chamado, 'status'>): boolean {
  return ATIVOS.includes(c.status);
}

export function aguardaAvaliacao(c: Pick<Chamado, 'status' | 'satisfacao'>): boolean {
  return FINALIZADOS.includes(c.status) && (c.satisfacao === null || c.satisfacao === undefined);
}

export function resumoSolicitante(chamados: Chamado[]): {
  emAndamento: number;
  aguardandoAvaliacao: number;
  concluidos: number;
  total: number;
} {
  let emAndamento = 0;
  let aguardandoAvaliacao = 0;
  let concluidos = 0;
  for (const c of chamados) {
    if (chamadoAtivo(c)) emAndamento++;
    if (FINALIZADOS.includes(c.status)) concluidos++;
    if (aguardaAvaliacao(c)) aguardandoAvaliacao++;
  }
  return { emAndamento, aguardandoAvaliacao, concluidos, total: chamados.length };
}
