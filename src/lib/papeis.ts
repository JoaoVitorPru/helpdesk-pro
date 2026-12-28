// Regras puras de papel (técnico x solicitante) — sem dependência de UI.

import type { Chamado, Status, Usuario } from './domain';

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
  | 'perfil'
  // v8.24 — configurações com casa própria (antes escondidas em outra tela)
  | 'campos'
  | 'retencao'
  | 'assistente';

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
  { id: 'gestao', rotulo: 'Gestão', telas: ['relatorios', 'contratos', 'empresas', 'ativos', 'cmdb', 'catalogo'] },
  {
    id: 'configuracao',
    rotulo: 'Configurações',
    telas: ['expediente', 'campos', 'macros', 'automacao', 'integracoes', 'assistente', 'retencao', 'permissoes', 'importar', 'backup', 'auditoria'],
  },
];

/** Telas da "Entrada" do técnico: e-mail e chat, em abas que trocam de rota. */
export const TELAS_ENTRADA: TelaApp[] = ['caixa', 'chat'];

/** Telas que moram no menu da conta (rodapé), por papel. */
export const CONTA_TECNICO: TelaApp[] = ['perfil', 'seguranca', 'aplicativo', 'privacidade'];
export const CONTA_SOLICITANTE: TelaApp[] = ['equipamentos', 'perfil', 'seguranca', 'aplicativo', 'privacidade'];

/**
 * Ferramentas do técnico, derivadas dos lugares onde moram (Entrada, hubs e
 * conta): a lista não é mais mantida à mão, então uma tela nova não pode
 * existir sem casa nem morar em dois lugares.
 */
export const FERRAMENTAS_TECNICO: TelaApp[] = [
  ...TELAS_ENTRADA,
  ...HUBS_TECNICO.flatMap((h) => h.telas),
  ...CONTA_TECNICO,
];

/**
 * Extras do solicitante fora da navegação principal. A conversa mora na aba
 * da Ajuda (não no menu da conta); o resto é a conta, derivada dela.
 */
export const EXTRAS_SOLICITANTE: TelaApp[] = ['conversa', ...CONTA_SOLICITANTE];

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
