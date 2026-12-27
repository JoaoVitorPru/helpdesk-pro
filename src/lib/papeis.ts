// Regras puras de papel (técnico x solicitante) — sem dependência de UI.

import { ROTULO_STATUS, STATUS_LIST, type Chamado, type Status, type Usuario } from './domain';

export type Papel = Usuario['papel'];
export type TelaApp =
  | 'inicio'
  | 'dashboard'
  | 'chamados'
  | 'novo'
  | 'conhecimento'
  // v4 — operação do técnico
  | 'caixa'
  | 'macros'
  | 'catalogo'
  | 'ativos'
  | 'automacao'
  | 'expediente'
  | 'integracoes'
  | 'auditoria'
  // v5 — Onda 2 (técnico)
  | 'chat'
  | 'equipes'
  | 'aprovacoes'
  | 'contratos'
  | 'relatorios'
  // v6 — Onda 3 (técnico)
  | 'empresas'
  // v7 — Onda 4 (técnico; recorte fino por cargo em lib/permissoes.ts)
  | 'itil'
  | 'plantao'
  | 'permissoes'
  | 'backup'
  // v8.4 — Onda 4 (técnico)
  | 'status'
  | 'campo'
  | 'cmdb'
  | 'importar'
  // v7 — ambos
  | 'aplicativo'
  // v4 — solicitante
  | 'equipamentos'
  // v5 — solicitante
  | 'conversa'
  // ambos
  | 'privacidade'
  // v8.5 — Onda 5 (ambos: segurança da própria conta, MFA)
  | 'seguranca'
  // v8.14 — ambos: perfil e configurações da própria conta
  | 'perfil';

/** Ferramentas do técnico (agrupadas na barra lateral e no menu "Mais" do celular). */
export const FERRAMENTAS_TECNICO: TelaApp[] = [
  'status',
  'campo',
  'cmdb',
  'importar',
  'itil',
  'plantao',
  'chat',
  'caixa',
  'empresas',
  'equipes',
  'aprovacoes',
  'contratos',
  'relatorios',
  'macros',
  'catalogo',
  'ativos',
  'automacao',
  'expediente',
  'integracoes',
  'permissoes',
  'backup',
  'aplicativo',
  'auditoria',
  'privacidade',
  'seguranca',
  'perfil',
];

/** Extras do solicitante, fora da navegação principal (menu "Mais"). */
export const EXTRAS_SOLICITANTE: TelaApp[] = ['perfil', 'conversa', 'equipamentos', 'aplicativo', 'privacidade', 'seguranca'];

// ---- Navegação v8: destinos diários + hubs + conta -------------------------

export type IdHub = 'operacao' | 'gestao' | 'configuracao';

export interface HubNav {
  id: IdHub;
  rotulo: string;
  telas: TelaApp[];
}

/** Hubs do técnico (acordeões fechados na barra lateral; seções na folha "Mais"). */
export const HUBS_TECNICO: HubNav[] = [
  { id: 'operacao', rotulo: 'Operação', telas: ['status', 'campo', 'equipes', 'aprovacoes', 'plantao', 'itil'] },
  { id: 'gestao', rotulo: 'Gestão', telas: ['relatorios', 'contratos', 'empresas', 'ativos', 'cmdb', 'importar', 'catalogo', 'macros'] },
  {
    id: 'configuracao',
    rotulo: 'Configuração',
    telas: ['expediente', 'automacao', 'integracoes', 'permissoes', 'backup', 'auditoria'],
  },
];

/** Telas da "Entrada" do técnico: e-mail e chat, em abas que trocam de rota. */
export const TELAS_ENTRADA: TelaApp[] = ['caixa', 'chat'];

/** Telas que moram no menu da conta (rodapé), por papel. */
export const CONTA_TECNICO: TelaApp[] = ['perfil', 'seguranca', 'aplicativo', 'privacidade'];
export const CONTA_SOLICITANTE: TelaApp[] = ['perfil', 'seguranca', 'equipamentos', 'conversa', 'aplicativo', 'privacidade'];

/** Telas que o filtro de empresa recorta (o seletor só aparece nelas). */
export const TELAS_COM_FILTRO_EMPRESA: TelaApp[] = ['dashboard', 'chamados', 'relatorios', 'ativos', 'contratos', 'empresas'];

/** Hub que contém a tela (ou null se ela fica fora dos hubs). */
export function hubDaTela(tela: TelaApp): IdHub | null {
  return HUBS_TECNICO.find((h) => h.telas.includes(tela))?.id ?? null;
}

export function ehTecnico(usuario: Pick<Usuario, 'papel'>): boolean {
  return usuario.papel === 'tecnico';
}

/** Só técnico gerencia (assumir, mudar status, fila, dashboard) — vale para demo e modo real. */
export function podeGerenciar(usuario: Pick<Usuario, 'papel'> | null | undefined): boolean {
  return !!usuario && ehTecnico(usuario);
}

/**
 * Este chamado é do solicitante? Na conta real quem identifica é o id:
 * renomear no Meu perfil não pode fazer os próprios chamados sumirem
 * (o nome gravado no chamado é o antigo até recarregar), e homônimo com
 * id diferente nunca herda chamado alheio. Sem id dos dois lados (demo,
 * chamado antigo), o nome decide.
 */
export function ehSolicitanteDoChamado(
  chamado: Pick<Chamado, 'solicitante' | 'solicitanteId'>,
  usuario: Pick<Usuario, 'id' | 'nome'>,
): boolean {
  if (chamado.solicitanteId && usuario.id) return chamado.solicitanteId === usuario.id;
  return chamado.solicitante === usuario.nome;
}

/** Técnico vê todos os chamados; solicitante só os que ele mesmo abriu. */
export function chamadosVisiveisPara(
  chamados: Chamado[],
  usuario: Pick<Usuario, 'id' | 'nome' | 'papel'>,
): Chamado[] {
  if (ehTecnico(usuario)) return chamados;
  return chamados.filter((c) => ehSolicitanteDoChamado(c, usuario));
}

export function telaInicial(papel: Papel): TelaApp {
  return papel === 'tecnico' ? 'dashboard' : 'inicio';
}

export function telasPermitidas(papel: Papel): TelaApp[] {
  return papel === 'tecnico'
    ? ['dashboard', 'chamados', 'novo', 'conhecimento', ...FERRAMENTAS_TECNICO]
    : ['inicio', 'catalogo', 'novo', 'conhecimento', ...EXTRAS_SOLICITANTE];
}

/** Rótulos de status na linguagem de quem pede ajuda. */
export const ROTULO_STATUS_SIMPLES: Record<Status, string> = {
  aberto: 'Aguardando atendimento',
  em_atendimento: 'Sendo atendido',
  aguardando_solicitante: 'Precisamos da sua resposta',
  resolvido: 'Resolvido',
  fechado: 'Concluído',
};

/** O que está acontecendo agora e qual é o próximo passo, para o solicitante. */
export const EXPLICACAO_STATUS_SIMPLES: Record<Status, string> = {
  aberto: 'Recebemos seu pedido. Em breve um técnico vai começar a cuidar dele.',
  em_atendimento: 'Um técnico está trabalhando no seu pedido. Fique de olho nas mensagens.',
  aguardando_solicitante:
    'O técnico precisa de uma informação sua para continuar. Responda na conversa abaixo — enquanto isso, o prazo fica pausado e você não perde tempo de atendimento.',
  resolvido: 'O técnico informou que resolveu. Confira se ficou tudo certo e avalie.',
  fechado: 'Este pedido foi encerrado. Se o problema voltar, abra um novo chamado.',
};

/**
 * Histórico na língua de quem pede (exibição; o dado gravado não muda).
 * "Status alterado de Aberto para Em atendimento" vira frase de pessoa;
 * o que não casa com padrão conhecido passa como está.
 */
export function traduzirHistoricoSolicitante(descricao: string): string {
  const mStatus = /^Status alterado de .+ para (.+)$/.exec(descricao);
  if (mStatus) {
    const para = STATUS_LIST.find((st) => ROTULO_STATUS[st] === mStatus[1]);
    if (para) return `Seu pedido agora está: ${ROTULO_STATUS_SIMPLES[para].toLowerCase()}`;
  }
  const mAtrib = /^Atribuído para (.+)$/.exec(descricao);
  if (mAtrib) return `${mAtrib[1]} passou a cuidar do seu pedido`;
  if (descricao.startsWith('Escalonamento automático'))
    return 'A equipe foi avisada para dar prioridade ao seu pedido';
  return descricao;
}

const ATIVOS: Status[] = ['aberto', 'em_atendimento', 'aguardando_solicitante'];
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
  // Categorias mutuamente exclusivas: os três cartões somam o total
  // (concluído aguardando avaliação não conta duas vezes).
  for (const c of chamados) {
    if (chamadoAtivo(c)) emAndamento++;
    else if (aguardaAvaliacao(c)) aguardandoAvaliacao++;
    else if (FINALIZADOS.includes(c.status)) concluidos++;
  }
  return { emAndamento, aguardandoAvaliacao, concluidos, total: chamados.length };
}
