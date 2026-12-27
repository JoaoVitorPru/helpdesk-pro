// Macros: respostas prontas com ações (status, prioridade, atribuir a mim),
// aplicadas em 1 clique no detalhe do chamado. Puras, sem UI.

import {
  PRIORIDADES,
  ROTULO_PRIORIDADE,
  ROTULO_STATUS,
  STATUS_LIST,
  aplicarTransicao,
  transicaoValida,
  type Chamado,
  type Prioridade,
  type Status,
  type Usuario,
} from './domain';
import { atribuirChamado } from './fluxo';

export interface AcoesMacro {
  status?: Status | null;
  prioridade?: Prioridade | null;
  atribuirAMim?: boolean;
  /** Transfere o chamado para esta equipe (id). A transferência em si é
   *  executada por quem chama (atribuições vivem fora do chamado). */
  equipeId?: string | null;
}

export interface Macro {
  id: string;
  nome: string;
  texto: string;
  acoes: AcoesMacro;
  /** Pessoal: só aparece para quem criou (conta real: macros.compartilhada=false + dono). */
  pessoal?: boolean;
  /** Id de quem criou (conta real); na demo, o nome do perfil. */
  donoId?: string | null;
}

/** Variáveis aceitas no texto da macro. */
export const VARIAVEIS_MACRO: { chave: string; descricao: string }[] = [
  { chave: '{nome}', descricao: 'Primeiro nome de quem abriu' },
  { chave: '{nome_completo}', descricao: 'Nome completo de quem abriu' },
  { chave: '{codigo}', descricao: 'Código do chamado (ex.: CH-1048)' },
  { chave: '{titulo}', descricao: 'Título do chamado' },
  { chave: '{tecnico}', descricao: 'Seu nome' },
];

export const MACROS_PADRAO: Macro[] = [
  {
    id: 'mc-recebido',
    nome: 'Recebido, já estou vendo',
    texto:
      'Olá, {nome}! Recebi o chamado {codigo} e já comecei a olhar. Assim que tiver uma posição, te aviso por aqui.\n\n{tecnico}',
    acoes: { status: 'em_atendimento', atribuirAMim: true },
  },
  {
    id: 'mc-pedir-print',
    nome: 'Pedir print do erro',
    texto:
      'Oi, {nome}. Para eu avançar no {codigo}, você consegue me mandar um print da mensagem de erro (tecla Windows + Shift + S) e dizer o horário em que aconteceu?\n\nObrigado!\n{tecnico}',
    acoes: {},
  },
  {
    id: 'mc-resolvido-confirmar',
    nome: 'Resolvido — confirme, por favor',
    texto:
      '{nome}, apliquei a correção no {codigo} (“{titulo}”). Pode testar e me confirmar? Se estiver tudo certo, avalie o atendimento — leva 5 segundos.\n\n{tecnico}',
    acoes: { status: 'resolvido' },
  },
  {
    id: 'mc-escalar-n2',
    nome: 'Escalar para nível 2',
    texto:
      'Olá, {nome}. O {codigo} precisa de uma análise mais aprofundada, então estou subindo a prioridade e transferindo para a equipe de Infraestrutura (nível 2). Sigo acompanhando e te atualizo hoje.\n\n{tecnico}',
    // Escalar transfere de verdade (antes só subia a prioridade e atribuía a mim).
    acoes: { prioridade: 'alta', equipeId: 'eq-infra' },
  },
];

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? '';
}

/** Troca as variáveis conhecidas; variáveis desconhecidas ficam como estão (o técnico vê e corrige). */
/** Teto da saída da macro (= teto do comentário): expansão não explode a memória. */
export const MAX_SAIDA_MACRO = 20_000;

export function substituirVariaveis(
  texto: string,
  chamado: Pick<Chamado, 'solicitante' | 'codigo' | 'titulo'>,
  tecnico: string,
): string {
  // Valores já cortados nos tetos dos campos; saída montada com teto —
  // {titulo}×10.000 com título gigante tentava alocar ~600 MB e lançava
  // RangeError (rodada 3 nº 21).
  const valores: Record<string, string> = {
    nome: primeiroNome(chamado.solicitante).slice(0, 120),
    nome_completo: chamado.solicitante.slice(0, 120),
    codigo: chamado.codigo.slice(0, 30),
    titulo: chamado.titulo.slice(0, 200),
    tecnico: tecnico.slice(0, 120),
  };
  let saida = '';
  let ultimo = 0;
  for (const m of texto.matchAll(/\{(\w+)\}/g)) {
    const i = m.index ?? 0;
    saida += texto.slice(ultimo, i);
    if (saida.length >= MAX_SAIDA_MACRO) return saida.slice(0, MAX_SAIDA_MACRO);
    saida += Object.hasOwn(valores, m[1]) ? valores[m[1]] : m[0];
    if (saida.length >= MAX_SAIDA_MACRO) return saida.slice(0, MAX_SAIDA_MACRO);
    ultimo = i + m[0].length;
  }
  saida += texto.slice(ultimo);
  return saida.slice(0, MAX_SAIDA_MACRO);
}

/** Rótulo curto de cada variável, mostrado no lugar do {código} na lista de macros. */
export const ROTULO_VARIAVEL: Record<string, string> = {
  '{nome}': 'primeiro nome',
  '{nome_completo}': 'nome completo',
  '{codigo}': 'código do chamado',
  '{titulo}': 'título do chamado',
  '{tecnico}': 'seu nome',
};

export type TrechoMacro = { tipo: 'texto'; valor: string } | { tipo: 'variavel'; chave: string; rotulo: string; conhecida: boolean };

/** Quebra o texto em trechos fixos e variáveis, para a tela destacar o que será preenchido. */
export function trechosDaMacro(texto: string): TrechoMacro[] {
  const trechos: TrechoMacro[] = [];
  let ultimo = 0;
  for (const m of texto.matchAll(/\{\w+\}/g)) {
    const i = m.index ?? 0;
    if (i > ultimo) trechos.push({ tipo: 'texto', valor: texto.slice(ultimo, i) });
    const chave = m[0];
    const rotulo = Object.hasOwn(ROTULO_VARIAVEL, chave) ? ROTULO_VARIAVEL[chave] : undefined;
    trechos.push({ tipo: 'variavel', chave, rotulo: rotulo ?? chave, conhecida: Boolean(rotulo) });
    ultimo = i + chave.length;
  }
  if (ultimo < texto.length) trechos.push({ tipo: 'texto', valor: texto.slice(ultimo) });
  return trechos;
}

/** Variáveis usadas no texto que a macro não sabe preencher. */
export function variaveisDesconhecidas(texto: string): string[] {
  const conhecidas = new Set(VARIAVEIS_MACRO.map((v) => v.chave));
  return [...new Set(texto.match(/\{\w+\}/g) ?? [])].filter((v) => !conhecidas.has(v));
}

export function validarMacro(m: Pick<Macro, 'nome' | 'texto' | 'acoes'>, existentes: Macro[] = [], idAtual?: string): string | null {
  if (m.nome.trim().length < 3) return 'Dê um nome à macro (mínimo de 3 caracteres).';
  if (existentes.some((x) => x.id !== idAtual && x.nome.trim().toLowerCase() === m.nome.trim().toLowerCase()))
    return 'Já existe uma macro com esse nome.';
  const temAcao = Boolean(m.acoes.status || m.acoes.prioridade || m.acoes.atribuirAMim || m.acoes.equipeId);
  if (!m.texto.trim() && !temAcao) return 'A macro precisa de um texto ou de pelo menos uma ação.';
  const desconhecidas = variaveisDesconhecidas(m.texto);
  if (desconhecidas.length) return `Variável desconhecida: ${desconhecidas.join(', ')}.`;
  if (m.acoes.status && !STATUS_LIST.includes(m.acoes.status)) return 'Status inválido.';
  if (m.acoes.prioridade && !PRIORIDADES.includes(m.acoes.prioridade)) return 'Prioridade inválida.';
  return null;
}

/** Resumo legível das ações ("Em atendimento · Prioridade Alta · Atribuir a mim"). */
export function descreverAcoes(acoes: AcoesMacro, equipes: { id: string; nome: string }[] = []): string[] {
  const partes: string[] = [];
  if (acoes.status) partes.push(`Status → ${ROTULO_STATUS[acoes.status]}`);
  if (acoes.prioridade) partes.push(`Prioridade → ${ROTULO_PRIORIDADE[acoes.prioridade]}`);
  if (acoes.atribuirAMim) partes.push('Atribuir a mim');
  if (acoes.equipeId) {
    const nome = equipes.find((e) => e.id === acoes.equipeId)?.nome;
    partes.push(nome ? `Transferir para ${nome}` : 'Transferir de equipe');
  }
  return partes;
}

/** Macros que esta pessoa vê: as da equipe + as pessoais dela (nunca a pessoal de outro). */
export function macrosVisiveisPara(macros: Macro[], pessoa: { id?: string; nome: string }): Macro[] {
  return macros.filter((m) => !m.pessoal || m.donoId === (pessoa.id ?? pessoa.nome) || m.donoId === pessoa.nome);
}

export interface ResultadoMacro {
  chamado: Chamado;
  /** Texto pronto para o comentário (já com variáveis trocadas); vazio se a macro só tem ações. */
  comentario: string;
  /** O que foi aplicado, para o toast/auditoria. */
  aplicadas: string[];
  /** Ações puladas e por quê (ex.: transição inválida a partir do status atual). */
  ignoradas: string[];
  /** Equipe de destino pedida pela macro (quem chama transfere e registra). */
  equipeDestinoId: string | null;
}

/**
 * Aplica a macro: atribui, muda prioridade e status (respeitando a máquina de
 * estados — "Resolvido" a partir de "Aberto" passa por "Em atendimento") e
 * registra no histórico. Não envia o comentário: quem chama decide.
 */
export function aplicarMacro(
  chamado: Chamado,
  macro: Macro,
  usuario: Pick<Usuario, 'nome' | 'id'>,
  agora: Date = new Date(),
  opcoes: {
    /**
     * Não resolve/fecha agora: o texto não vai junto (macro só com ações, ou
     * texto para revisar). Resolver sem explicação não sai pela macro.
     */
    adiarEncerramento?: boolean;
    /** Equipes existentes, para validar/nomear o destino da transferência. */
    equipes?: { id: string; nome: string }[];
    /** Equipe atual do chamado: transferir para a mesma é ignorado com aviso. */
    equipeAtualId?: string | null;
  } = {},
): ResultadoMacro {
  let c = chamado;
  const aplicadas: string[] = [];
  const ignoradas: string[] = [];
  const { acoes } = macro;

  if (acoes.atribuirAMim && c.tecnico !== usuario.nome) {
    c = atribuirChamado(c, usuario.nome, agora, usuario.id ?? null);
    aplicadas.push(`atribuído a ${usuario.nome}`);
  }
  if (acoes.prioridade && acoes.prioridade !== c.prioridade) {
    const iso = agora.toISOString();
    c = {
      ...c,
      prioridade: acoes.prioridade,
      atualizadoEm: iso,
      historico: [
        ...c.historico,
        {
          id: `ev-${agora.getTime()}-${c.historico.length}-pri`,
          descricao: `Prioridade alterada de ${ROTULO_PRIORIDADE[chamado.prioridade]} para ${ROTULO_PRIORIDADE[acoes.prioridade]}`,
          criadoEm: iso,
        },
      ],
    };
    aplicadas.push(`prioridade ${ROTULO_PRIORIDADE[acoes.prioridade]}`);
  }
  if (acoes.status && acoes.status !== c.status) {
    const destino = acoes.status;
    if (opcoes.adiarEncerramento && (destino === 'resolvido' || destino === 'fechado')) {
      ignoradas.push(
        macro.texto.trim()
          ? `status ${ROTULO_STATUS[destino]} (envie o texto primeiro e depois ${destino === 'resolvido' ? 'resolva' : 'feche'})`
          : `status ${ROTULO_STATUS[destino]} (a macro não tem texto; ${destino === 'resolvido' ? 'resolva' : 'feche'} com a solução)`,
      );
    } else if (transicaoValida(c.status, destino)) {
      c = aplicarTransicao(c, destino, agora);
      aplicadas.push(`status ${ROTULO_STATUS[destino]}`);
    } else if (destino === 'resolvido' && c.status === 'aberto') {
      c = aplicarTransicao(aplicarTransicao(c, 'em_atendimento', agora), 'resolvido', agora);
      aplicadas.push(`status ${ROTULO_STATUS.resolvido}`);
    } else {
      ignoradas.push(`status ${ROTULO_STATUS[destino]} (não é possível a partir de ${ROTULO_STATUS[c.status]})`);
    }
  }
  if (aplicadas.length > 0) {
    const iso = agora.toISOString();
    c = {
      ...c,
      atualizadoEm: iso,
      historico: [
        ...c.historico,
        { id: `ev-${agora.getTime()}-${c.historico.length}-macro`, descricao: `Macro “${macro.nome}” aplicada por ${usuario.nome}`, criadoEm: iso },
      ],
    };
  }
  let equipeDestinoId: string | null = null;
  if (acoes.equipeId) {
    const destino = opcoes.equipes?.find((e) => e.id === acoes.equipeId);
    if (opcoes.equipes && !destino) {
      ignoradas.push('transferência de equipe (a equipe de destino não existe mais)');
    } else if (opcoes.equipeAtualId && opcoes.equipeAtualId === acoes.equipeId) {
      ignoradas.push(`transferência para ${destino?.nome ?? 'a mesma equipe'} (o chamado já está nessa fila)`);
    } else {
      equipeDestinoId = acoes.equipeId;
      aplicadas.push(`transferido para ${destino?.nome ?? 'outra equipe'}`);
    }
  }
  return { chamado: c, comentario: substituirVariaveis(macro.texto, chamado, usuario.nome).trim(), aplicadas, ignoradas, equipeDestinoId };
}

export function novaMacroVazia(): Macro {
  return { id: `mc-${Date.now().toString(36)}`, nome: '', texto: '', acoes: {} };
}

export interface DependenciasMacro {
  /** Publica o comentário; null = falhou (o erro já foi avisado). */
  comentar: (chamado: Chamado, texto: string) => Promise<Chamado | null>;
  /** Grava as ações; null = não gravou (bloqueio/erro já avisado). */
  salvar: (novo: Chamado, anterior: Chamado, resultado: ResultadoMacro) => Promise<Chamado | null>;
  /** Transfere de equipe; 'ja' = já estava lá (não é erro). Ausente = ação ignorada com aviso. */
  transferirEquipe?: (chamado: Chamado, equipeId: string) => Promise<'ok' | 'ja' | 'falhou'>;
  equipes?: { id: string; nome: string }[];
  equipeAtualId?: string | null;
}

export type EtapaMacro = 'ok' | 'comentario_falhou' | 'acoes_falharam' | 'equipe_falhou';

export interface ExecucaoMacro {
  etapa: EtapaMacro;
  resultado: ResultadoMacro;
  /** Texto para o campo de resposta (quando não foi enviado). */
  textoParaRevisar: string;
}

/**
 * Aplica a macro na ordem certa:
 * - com texto a enviar: COMENTA PRIMEIRO; se o comentário falhar, nenhuma ação
 *   (status, prioridade, atribuição) é aplicada. Depois refaz as ações sobre a
 *   versão já comentada e grava.
 * - sem texto a enviar (revisar antes, ou macro só de ações): aplica as ações
 *   que não encerram; resolver/fechar fica para depois do texto.
 * Vale igual na demonstração e na conta real (o repositório vem injetado).
 */
export async function executarMacro(
  chamado: Chamado,
  macro: Macro,
  usuario: Pick<Usuario, 'nome' | 'id'>,
  enviarTexto: boolean,
  deps: DependenciasMacro,
  agora: Date = new Date(),
): Promise<ExecucaoMacro> {
  const opcoes = { equipes: deps.equipes, equipeAtualId: deps.equipeAtualId };
  // Transferência é a última ação: comentário e gravação vêm antes, para
  // não mover de fila um chamado cuja explicação não saiu.
  async function transferir(r: ResultadoMacro, base: Chamado): Promise<EtapaMacro> {
    if (!r.equipeDestinoId) return 'ok';
    if (!deps.transferirEquipe) {
      r.ignoradas.push('transferência de equipe (indisponível nesta tela)');
      return 'ok';
    }
    const res = await deps.transferirEquipe(base, r.equipeDestinoId).catch(() => 'falhou' as const);
    return res === 'falhou' ? 'equipe_falhou' : 'ok';
  }
  const texto = substituirVariaveis(macro.texto, chamado, usuario.nome).trim();
  if (enviarTexto && texto) {
    const comentado = await deps.comentar(chamado, texto);
    if (!comentado) return { etapa: 'comentario_falhou', resultado: aplicarMacro(chamado, macro, usuario, agora, { adiarEncerramento: true, ...opcoes }), textoParaRevisar: texto };
    const r = aplicarMacro(comentado, macro, usuario, agora, opcoes);
    const soEquipe = r.aplicadas.length === 1 && Boolean(r.equipeDestinoId);
    if (r.aplicadas.length && !soEquipe) {
      const salvo = await deps.salvar(r.chamado, comentado, r);
      if (!salvo) return { etapa: 'acoes_falharam', resultado: r, textoParaRevisar: '' };
    }
    const etapa = await transferir(r, comentado);
    return { etapa, resultado: r, textoParaRevisar: '' };
  }
  const r = aplicarMacro(chamado, macro, usuario, agora, { adiarEncerramento: true, ...opcoes });
  const soEquipe = r.aplicadas.length === 1 && Boolean(r.equipeDestinoId);
  if (r.aplicadas.length && !soEquipe) {
    const salvo = await deps.salvar(r.chamado, chamado, r);
    if (!salvo) return { etapa: 'acoes_falharam', resultado: r, textoParaRevisar: r.comentario };
  }
  const etapa = await transferir(r, chamado);
  return { etapa, resultado: r, textoParaRevisar: r.comentario };
}
