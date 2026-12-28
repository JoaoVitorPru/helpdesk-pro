// Permissões finas por cargo (onda 4) — regras puras, sem dependência de UI.
//
// O papel continua existindo (técnico x solicitante separa as experiências);
// o cargo refina o que cada pessoa pode ver e fazer dentro do papel:
// administrador, técnico sênior, técnico, atendente, solicitante e auditor
// somente-leitura. A matriz é editável na tela "Cargos e permissões" e é
// aplicada de verdade: navegação, telas permitidas e ações do App consultam
// `pode()` antes de mostrar ou executar qualquer coisa.
//
// Honestidade: na demonstração e nos cadastros deste navegador, a barreira é
// da interface + regras. Na conta real, o RLS do Supabase impõe a separação
// técnico/solicitante e o piso fixo por cargo; desde a v23 o servidor também
// consulta esta matriz (tenho_permissao) para APERTAR a escrita das áreas
// amarradas e a conversão de e-mail/chat — retirar aqui fecha lá, conceder
// além do piso continua não liberando (docs/adr/0006).

import type { CargoId, Usuario } from './domain';
import type { TelaApp } from './papeis';

export type { CargoId };

export type Permissao =
  | 'dashboard.ver'
  | 'chamados.ver_todos'
  | 'chamados.abrir'
  | 'chamados.comentar'
  | 'chamados.gerenciar' // assumir, mudar status/prioridade, transferir
  | 'chat.atender'
  | 'email.gerenciar'
  | 'catalogo.gerenciar'
  | 'conhecimento.gerenciar' // criar/editar/publicar/arquivar artigos da base
  | 'ativos.gerenciar'
  | 'automacao.gerenciar'
  | 'itil.ver'
  | 'itil.gerenciar' // problema e mudança
  | 'plantao.ver'
  | 'plantao.gerenciar'
  | 'aprovacoes.decidir'
  | 'contratos.gerenciar'
  | 'relatorios.ver'
  | 'empresas.gerenciar'
  | 'integracoes.gerenciar'
  | 'auditoria.ver'
  | 'cargos.ver'
  | 'cargos.editar'
  | 'backup.gerenciar'
  | 'config.gerenciar' // expediente/SLA, macros, equipes
  | 'status.gerenciar' // página de status e incidentes (onda 4 v8.4)
  | 'campo.gerenciar' // ordens de serviço em campo
  | 'cmdb.gerenciar' // itens de configuração e relacionamentos
  | 'importacao.gerenciar' // importação CSV em lote
  | 'assistente.gerenciar' // ligar/desligar o assistente local por empresa (onda 5)
  | 'retencao.gerenciar'; // retenção LGPD de chamados fechados (onda 5)

export const PERMISSOES: { id: Permissao; rotulo: string; grupo: string }[] = [
  { id: 'dashboard.ver', rotulo: 'Ver dashboard de gestão', grupo: 'Operação' },
  { id: 'chamados.ver_todos', rotulo: 'Ver todos os chamados', grupo: 'Operação' },
  { id: 'chamados.abrir', rotulo: 'Abrir chamado', grupo: 'Operação' },
  { id: 'chamados.comentar', rotulo: 'Comentar em chamados', grupo: 'Operação' },
  { id: 'chamados.gerenciar', rotulo: 'Assumir e mudar status/prioridade', grupo: 'Operação' },
  { id: 'chat.atender', rotulo: 'Atender o chat ao vivo', grupo: 'Canais' },
  { id: 'email.gerenciar', rotulo: 'Gerenciar a caixa de e-mail', grupo: 'Canais' },
  { id: 'catalogo.gerenciar', rotulo: 'Editar o catálogo de serviços', grupo: 'Cadastros' },
  { id: 'conhecimento.gerenciar', rotulo: 'Editar e publicar artigos da base', grupo: 'Cadastros' },
  { id: 'ativos.gerenciar', rotulo: 'Editar ativos/equipamentos', grupo: 'Cadastros' },
  { id: 'automacao.gerenciar', rotulo: 'Editar regras de automação', grupo: 'Cadastros' },
  { id: 'itil.ver', rotulo: 'Ver problemas e mudanças (ITIL)', grupo: 'ITIL e plantão' },
  { id: 'itil.gerenciar', rotulo: 'Gerenciar problemas e mudanças', grupo: 'ITIL e plantão' },
  { id: 'plantao.ver', rotulo: 'Ver a escala de plantão', grupo: 'ITIL e plantão' },
  { id: 'plantao.gerenciar', rotulo: 'Editar a escala de plantão', grupo: 'ITIL e plantão' },
  { id: 'aprovacoes.decidir', rotulo: 'Decidir aprovações', grupo: 'Gestão' },
  { id: 'contratos.gerenciar', rotulo: 'Editar contratos e horas', grupo: 'Gestão' },
  { id: 'relatorios.ver', rotulo: 'Ver e exportar relatórios', grupo: 'Gestão' },
  { id: 'empresas.gerenciar', rotulo: 'Editar empresas', grupo: 'Gestão' },
  { id: 'integracoes.gerenciar', rotulo: 'Gerenciar API, webhooks e integrações', grupo: 'Plataforma' },
  { id: 'auditoria.ver', rotulo: 'Ver a trilha de auditoria', grupo: 'Plataforma' },
  { id: 'cargos.ver', rotulo: 'Ver cargos e permissões', grupo: 'Plataforma' },
  { id: 'cargos.editar', rotulo: 'Editar cargos e permissões', grupo: 'Plataforma' },
  { id: 'backup.gerenciar', rotulo: 'Exportar e restaurar backup', grupo: 'Plataforma' },
  { id: 'config.gerenciar', rotulo: 'Editar expediente, macros e equipes', grupo: 'Plataforma' },
  { id: 'status.gerenciar', rotulo: 'Atualizar página de status e incidentes', grupo: 'Operação' },
  { id: 'campo.gerenciar', rotulo: 'Criar e executar ordens de serviço em campo', grupo: 'Operação' },
  { id: 'cmdb.gerenciar', rotulo: 'Editar CMDB (itens e relacionamentos)', grupo: 'Cadastros' },
  { id: 'importacao.gerenciar', rotulo: 'Importar chamados/ativos/solicitantes por CSV', grupo: 'Cadastros' },
  { id: 'assistente.gerenciar', rotulo: 'Ligar/desligar o assistente local por empresa', grupo: 'Plataforma' },
  { id: 'retencao.gerenciar', rotulo: 'Aplicar retenção LGPD em chamados fechados', grupo: 'Plataforma' },
];

export interface Cargo {
  id: CargoId;
  nome: string;
  descricao: string;
  /** Papel base: quem tem este cargo entra como técnico ou solicitante. */
  papel: Usuario['papel'];
  permissoes: Permissao[];
  /** Cargo do sistema: pode editar permissões, mas não pode ser excluído nem ficar sem acesso total. */
  sistema?: boolean;
}

const TODAS = PERMISSOES.map((p) => p.id);

export const CARGOS_PADRAO: Cargo[] = [
  {
    id: 'admin',
    nome: 'Administrador',
    descricao: 'Acesso total: operação, cadastros, cargos, backup e plataforma.',
    papel: 'tecnico',
    permissoes: TODAS,
    sistema: true,
  },
  {
    id: 'tecnico_senior',
    nome: 'Técnico sênior',
    descricao: 'Opera tudo e decide aprovações, ITIL e plantão; não edita cargos nem restaura backup.',
    papel: 'tecnico',
    permissoes: TODAS.filter((p) => p !== 'cargos.editar' && p !== 'backup.gerenciar'),
  },
  {
    id: 'tecnico',
    nome: 'Técnico',
    descricao: 'Atende chamados, chat e e-mail, vê ITIL e plantão; cadastros só de leitura.',
    papel: 'tecnico',
    permissoes: [
      'dashboard.ver',
      'chamados.ver_todos',
      'chamados.abrir',
      'chamados.comentar',
      'chamados.gerenciar',
      'chat.atender',
      'email.gerenciar',
      'conhecimento.gerenciar',
      'itil.ver',
      'plantao.ver',
      'relatorios.ver',
      'campo.gerenciar',
      'cmdb.gerenciar',
    ],
  },
  {
    id: 'atendente',
    nome: 'Atendente (N1)',
    descricao: 'Primeiro atendimento: abre, comenta e assume chamados simples, atende chat; sem gestão.',
    papel: 'tecnico',
    permissoes: [
      'dashboard.ver',
      'chamados.ver_todos',
      'chamados.abrir',
      'chamados.comentar',
      'chamados.gerenciar',
      'chat.atender',
      'plantao.ver',
      'campo.gerenciar',
    ],
  },
  {
    id: 'auditor',
    nome: 'Auditor (somente leitura)',
    descricao: 'Enxerga operação, relatórios, ITIL, plantão, cargos e auditoria — não altera nada.',
    papel: 'tecnico',
    permissoes: [
      'dashboard.ver',
      'chamados.ver_todos',
      'itil.ver',
      'plantao.ver',
      'relatorios.ver',
      'auditoria.ver',
      'cargos.ver',
    ],
  },
  {
    id: 'solicitante',
    nome: 'Solicitante',
    descricao: 'Quem pede ajuda: abre e acompanha os próprios chamados, usa catálogo e central de ajuda.',
    papel: 'solicitante',
    permissoes: ['chamados.abrir', 'chamados.comentar'],
  },
];

/** Cargo de cada pessoa conhecida (demonstração). Editável na tela de cargos. */
export interface AtribuicaoCargo {
  nome: string;
  /** Id do usuário (conta real). Nome sozinho NÃO identifica ninguém:
      atribuição só por nome vale apenas na demonstração (sem id). */
  usuarioId?: string;
  cargoId: CargoId;
}

export const ATRIBUICOES_CARGO_PADRAO: AtribuicaoCargo[] = [
  { nome: 'Alex Ribeiro', cargoId: 'admin' },
  { nome: 'Marina Costa', cargoId: 'tecnico_senior' },
  { nome: 'Rafael Almeida', cargoId: 'tecnico' },
  { nome: 'Beatriz Santos', cargoId: 'atendente' },
  { nome: 'Clara Auditora', cargoId: 'auditor' },
  { nome: 'Fernanda Rocha', cargoId: 'solicitante' },
];

/**
 * Cargo efetivo de uma pessoa: atribuição editável manda; depois o cargo da
 * sessão (perfil de demonstração/conta real); por fim o padrão do papel.
 */
export function cargoEfetivo(
  usuario: Pick<Usuario, 'id' | 'nome' | 'papel' | 'cargo'>,
  atribuicoes: AtribuicaoCargo[] = [],
): CargoId {
  // Conta real (com id): só atribuição amarrada ao id. Casar por nome
  // deixaria qualquer cadastro com o nome do admin herdar o cargo dele.
  const VALIDOS: CargoId[] = ['admin', 'tecnico_senior', 'tecnico', 'atendente', 'solicitante', 'auditor'];
  // Conta real: o cargo do servidor (perfis.cargo) manda sobre a atribuição
  // local deste navegador — senão um cadastro local promovia a si mesmo.
  if (usuario.id && usuario.cargo && VALIDOS.includes(usuario.cargo)) return usuario.cargo;
  const atribuido = usuario.id
    ? atribuicoes.find((a) => a.usuarioId === usuario.id)?.cargoId
    : atribuicoes.find((a) => !a.usuarioId && a.nome === usuario.nome)?.cargoId;
  if (atribuido && VALIDOS.includes(atribuido)) return atribuido;
  if (usuario.cargo && VALIDOS.includes(usuario.cargo)) return usuario.cargo;
  // Cargo PRESENTE mas desconhecido NÃO cai para técnico (privilégio):
  // entra como auditor somente-leitura. Cargo ausente (coluna ainda não
  // existe no banco) usa o papel que o servidor já confirmou.
  if (usuario.cargo) return 'auditor';
  return usuario.papel === 'tecnico' ? 'tecnico' : 'solicitante';
}

export function cargoPorId(cargos: Cargo[], id: CargoId): Cargo {
  return cargos.find((c) => c.id === id) ?? CARGOS_PADRAO.find((c) => c.id === id) ?? CARGOS_PADRAO.find((c) => c.id === 'auditor')!;
}

/** A pergunta central: este cargo pode fazer isto nesta matriz? */
export function pode(cargos: Cargo[], cargoId: CargoId, permissao: Permissao): boolean {
  // Administrador nunca fica trancado fora do próprio sistema.
  if (cargoId === 'admin') return true;
  return cargoPorId(cargos, cargoId).permissoes.includes(permissao);
}

/**
 * Permissões que a matriz NÃO consegue afrouxar na conta real: o servidor
 * (RLS por cargo, v15/v16/v18) tem limites fixos e a matriz editável só
 * controla o app. Conceder estas na tela faria a pessoa editar e o envio
 * ser descartado — por isso a tela trava a caixa e explica. Só os casos
 * provados no SQL entram aqui; o resto continua editável e, se divergir,
 * o descarte é avisado na hora (useOperacao).
 * Retorna o motivo, ou null se a matriz pode decidir.
 */
export function permissaoBloqueadaNoServidor(cargoId: CargoId, permissao: Permissao): string | null {
  if (cargoId === 'admin') return null;
  if (permissao === 'cargos.editar')
    return 'No servidor, só o administrador edita cargos e permissões.';
  if (cargoId === 'solicitante' && permissao !== 'chamados.abrir' && permissao !== 'chamados.comentar')
    return 'Solicitante só abre e acompanha os próprios chamados no servidor.';
  if (permissao === 'email.gerenciar' && (cargoId === 'atendente' || cargoId === 'auditor'))
    return 'No servidor, a caixa de e-mail é de administrador, sênior e técnico.';
  const escrita =
    permissao.endsWith('.gerenciar') || permissao.endsWith('.editar') ||
    permissao === 'chamados.abrir' || permissao === 'chamados.comentar' ||
    permissao === 'chat.atender' || permissao === 'aprovacoes.decidir';
  if (cargoId === 'auditor' && escrita)
    return 'Auditor é somente leitura no servidor: nenhuma escrita é aceita.';
  return null;
}

/** Alterna uma permissão na matriz (admin é imutável: sempre tudo). */
export function alternarPermissao(cargos: Cargo[], cargoId: CargoId, permissao: Permissao): Cargo[] {
  if (cargoId === 'admin') return cargos;
  return cargos.map((c) => {
    if (c.id !== cargoId) return c;
    const tem = c.permissoes.includes(permissao);
    return { ...c, permissoes: tem ? c.permissoes.filter((p) => p !== permissao) : [...c.permissoes, permissao] };
  });
}

export function atribuirCargo(atribuicoes: AtribuicaoCargo[], nome: string, cargoId: CargoId, usuarioId?: string | null): AtribuicaoCargo[] {
  const sem = atribuicoes.filter((a) => (usuarioId ? a.usuarioId !== usuarioId : a.nome !== nome || a.usuarioId));
  return [...sem, { nome, cargoId, ...(usuarioId ? { usuarioId } : {}) }];
}

/**
 * Permissão exigida para enxergar cada tela (null = todo mundo do papel vê).
 * É isto que faz o auditor não ver "Novo chamado" e o atendente não ver
 * "Automação", mesmo os dois entrando como técnico.
 */
export const PERMISSAO_DA_TELA: Partial<Record<TelaApp, Permissao>> = {
  dashboard: 'dashboard.ver',
  chamados: 'chamados.ver_todos',
  novo: 'chamados.abrir',
  chat: 'chat.atender',
  caixa: 'email.gerenciar',
  macros: 'config.gerenciar',
  ativos: 'ativos.gerenciar',
  automacao: 'automacao.gerenciar',
  expediente: 'config.gerenciar',
  integracoes: 'integracoes.gerenciar',
  auditoria: 'auditoria.ver',
  equipes: 'config.gerenciar',
  aprovacoes: 'aprovacoes.decidir',
  contratos: 'contratos.gerenciar',
  relatorios: 'relatorios.ver',
  empresas: 'empresas.gerenciar',
  itil: 'itil.ver',
  plantao: 'plantao.ver',
  permissoes: 'cargos.ver',
  backup: 'backup.gerenciar',
  importar: 'importacao.gerenciar',
  campos: 'config.gerenciar',
  retencao: 'retencao.gerenciar',
  assistente: 'assistente.gerenciar',
  // conhecimento, catalogo, inicio, conversa, equipamentos, privacidade,
  // aplicativo: liberadas para o papel (catálogo tem edição própria).
  // status, campo e cmdb também ficam visíveis para todo técnico de
  // propósito: acompanhar a operação é leitura; escrever exige a permissão
  // própria de cada tela (status/campo/cmdb.gerenciar), barrada no salvar.
};

export function podeVerTela(cargos: Cargo[], cargoId: CargoId, tela: TelaApp): boolean {
  const exigida = Object.hasOwn(PERMISSAO_DA_TELA, tela) ? PERMISSAO_DA_TELA[tela] : undefined;
  return !exigida || pode(cargos, cargoId, exigida);
}

/** Telas do papel recortadas pelo cargo (navegação e guarda de rota usam isto). */
export function telasDoCargo(cargos: Cargo[], cargoId: CargoId, telasDoPapel: TelaApp[]): TelaApp[] {
  return telasDoPapel.filter((t) => podeVerTela(cargos, cargoId, t));
}

/** Resumo honesto do cargo para a interface ("somente leitura" etc.). */
export function resumoCargo(cargo: Cargo): string {
  if (cargo.id === 'admin') return 'Acesso total';
  const escreve = cargo.permissoes.some((p) => p.endsWith('.gerenciar') || p.endsWith('.editar') || p === 'chamados.comentar' || p === 'aprovacoes.decidir');
  return escreve ? `${cargo.permissoes.length} permissões` : 'Somente leitura';
}
