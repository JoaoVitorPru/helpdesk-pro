// Onda 1 — operação de fila madura: roteamento inteligente, presença
// (collision detection), notas internas com @menção, seguidores/CC,
// merge/split e chamado pai/filho. Tudo puro e testável; a UI só chama.
//
// Honestidade de escopo:
// - Presença aqui é a REGRA (quem está vendo/respondendo, com validade).
//   Na demo e na conta real sem backend de presença, o transporte é o
//   navegador (localStorage + BroadcastChannel entre abas/perfis do mesmo
//   aparelho). Entre aparelhos diferentes, a conta real usa o Supabase
//   Realtime Presence — passo documentado em supabase/v10.sql e no README.
// - Nota interna nunca vaza para o solicitante: `comentariosVisiveis` é a
//   única porta de leitura da conversa para quem pediu ajuda, e o banco
//   (v10.sql) barra a leitura por RLS na conta real.

import { empresaIdDoChamado, normalizarTexto, type Categoria, type Chamado, type Comentario } from './domain';

// ---------------------------------------------------------------------------
// 1) Roteamento inteligente
// ---------------------------------------------------------------------------

export type EstrategiaRoteamento = 'carga' | 'rodizio' | 'habilidade';

export const ROTULO_ESTRATEGIA: Record<EstrategiaRoteamento, string> = {
  carga: 'Menos carga primeiro',
  rodizio: 'Rodízio (um para cada um)',
  habilidade: 'Quem entende do assunto',
};

export interface HabilidadeTecnico {
  tecnico: string;
  categorias: Categoria[];
}

export interface ConfigRoteamento {
  ativo: boolean;
  estrategia: EstrategiaRoteamento;
  /** Teto de chamados ativos por técnico; null/ausente = sem teto. */
  limitePorTecnico?: number | null;
  /** Último técnico que recebeu pela distribuição (para o rodízio). */
  ultimoAtribuido?: string | null;
  habilidades: HabilidadeTecnico[];
}

export const ROTEAMENTO_PADRAO: ConfigRoteamento = {
  ativo: false,
  estrategia: 'carga',
  limitePorTecnico: null,
  ultimoAtribuido: null,
  habilidades: [
    { tecnico: 'Rafael Almeida', categorias: ['Rede', 'Hardware', 'Backup', 'Segurança'] },
    { tecnico: 'Marina Costa', categorias: ['Sistemas', 'Active Directory'] },
    { tecnico: 'Beatriz Santos', categorias: ['Impressora', 'Microsoft 365', 'Telefonia'] },
    { tecnico: 'Alex Ribeiro', categorias: ['Windows', 'Outro'] },
  ],
};

export interface CandidatoRoteamento {
  nome: string;
  /** Chamados ativos (aberto + em atendimento) já com a pessoa. */
  carga: number;
  /** Peso da carga: crítico/alto pesam mais que um chamado comum. */
  peso: number;
  /** Tem a categoria do chamado nas habilidades cadastradas? */
  habilitado: boolean;
  /** Bateu o teto configurado? */
  noLimite: boolean;
}

export interface DecisaoRoteamento {
  tecnico: string;
  /** Explicação em português simples de por que caiu para essa pessoa. */
  motivo: string;
  /** Todos os candidatos avaliados, na ordem em que foram considerados. */
  candidatos: CandidatoRoteamento[];
}

const PESO_PRIORIDADE: Record<Chamado['prioridade'], number> = { baixa: 1, media: 1, alta: 2, critica: 3 };
const ehAtivo = (c: Pick<Chamado, 'status'>) => c.status === 'aberto' || c.status === 'em_atendimento' || c.status === 'aguardando_solicitante';

/** Carga atual de cada técnico (só chamados ativos e não mesclados). */
export function cargaDosTecnicos(nomes: string[], chamados: Chamado[]): Map<string, { carga: number; peso: number }> {
  const mapa = new Map(nomes.map((n) => [n, { carga: 0, peso: 0 }]));
  for (const c of chamados) {
    if (!c.tecnico || !ehAtivo(c) || c.mescladoEmId) continue;
    const item = mapa.get(c.tecnico);
    if (!item) continue;
    item.carga += 1;
    item.peso += PESO_PRIORIDADE[c.prioridade];
  }
  return mapa;
}

/**
 * Escolhe o técnico do chamado e explica o porquê.
 * - `candidatosNomes`: quem pode receber (ex.: membros da equipe do chamado).
 * - habilidade: prefere quem tem a categoria; sem ninguém habilitado, cai
 *   para a menor carga e o motivo diz isso (nunca finge especialização).
 * - rodizio: próximo da fila depois do último que recebeu.
 * - carga: menor peso de chamados ativos; empate desempata por nome (estável).
 * - teto: quem bateu o limite sai da disputa, salvo se TODOS bateram —
 *   aí o chamado não fica órfão e o motivo avisa.
 */
export function escolherTecnico(
  chamado: Pick<Chamado, 'categoria' | 'codigo'>,
  candidatosNomes: string[],
  chamados: Chamado[],
  config: ConfigRoteamento,
): DecisaoRoteamento | null {
  const nomes = [...new Set(candidatosNomes.map((n) => n.trim()).filter(Boolean))];
  if (nomes.length === 0) return null;
  const cargas = cargaDosTecnicos(nomes, chamados);
  const limite = config.limitePorTecnico && config.limitePorTecnico >= 1 ? Math.floor(config.limitePorTecnico) : null;
  const candidatos: CandidatoRoteamento[] = nomes.map((nome) => {
    const { carga, peso } = cargas.get(nome) ?? { carga: 0, peso: 0 };
    return {
      nome,
      carga,
      peso,
      habilitado: (config.habilidades.find((h) => h.tecnico === nome)?.categorias ?? []).includes(chamado.categoria),
      noLimite: limite !== null && carga >= limite,
    };
  });

  const livres = candidatos.filter((c) => !c.noLimite);
  const todosNoLimite = livres.length === 0;
  const disputa = todosNoLimite ? candidatos : livres;
  const avisoLimite = todosNoLimite ? ' Todos já estão no limite configurado, então foi para quem tinha menos carga mesmo assim.' : '';
  const porCarga = [...disputa].sort((a, b) => a.peso - b.peso || a.carga - b.carga || a.nome.localeCompare(b.nome));
  const textoCarga = (c: CandidatoRoteamento) =>
    c.carga === 0 ? 'estava sem nenhum chamado ativo' : `tinha ${c.carga} chamado${c.carga === 1 ? '' : 's'} ativo${c.carga === 1 ? '' : 's'}`;

  if (config.estrategia === 'rodizio') {
    const ordem = [...disputa].sort((a, b) => a.nome.localeCompare(b.nome));
    const i = ordem.findIndex((c) => c.nome === config.ultimoAtribuido);
    const escolhido = ordem[(i + 1) % ordem.length];
    const motivo =
      i >= 0
        ? `Rodízio: o último chamado foi para ${config.ultimoAtribuido}, então agora é a vez de ${escolhido.nome} (que ${textoCarga(escolhido)}).${avisoLimite}`
        : `Rodízio: primeiro da fila, ${escolhido.nome} (que ${textoCarga(escolhido)}).${avisoLimite}`;
    return { tecnico: escolhido.nome, motivo, candidatos };
  }

  if (config.estrategia === 'habilidade') {
    const habilitados = porCarga.filter((c) => c.habilitado);
    if (habilitados.length > 0) {
      const escolhido = habilitados[0];
      return {
        tecnico: escolhido.nome,
        motivo: `${escolhido.nome} tem ${chamado.categoria} nas habilidades cadastradas e ${textoCarga(escolhido)} — o menor peso entre quem entende do assunto.${avisoLimite}`,
        candidatos,
      };
    }
    const escolhido = porCarga[0];
    return {
      tecnico: escolhido.nome,
      motivo: `Ninguém da equipe tem ${chamado.categoria} nas habilidades cadastradas, então foi para ${escolhido.nome}, que ${textoCarga(escolhido)} (menor carga).${avisoLimite}`,
      candidatos,
    };
  }

  const escolhido = porCarga[0];
  return {
    tecnico: escolhido.nome,
    motivo: `${escolhido.nome} ${textoCarga(escolhido)} — a menor carga da equipe agora.${avisoLimite}`,
    candidatos,
  };
}

// ---------------------------------------------------------------------------
// 2) Presença (collision detection)
// ---------------------------------------------------------------------------

export type AcaoPresenca = 'vendo' | 'respondendo';

export interface RegistroPresenca {
  chamadoId: string;
  nome: string;
  papel: 'tecnico' | 'solicitante';
  acao: AcaoPresenca;
  /** ISO do último sinal de vida (heartbeat). */
  em: string;
  /** Identifica a aba/perfil; a mesma pessoa em duas abas conta uma vez. */
  sessao: string;
}

/** Sem sinal por mais que isto, a presença expirou (aba fechou, caiu a rede…). */
export const VALIDADE_PRESENCA_MS = 45_000;

/**
 * Quem mais está neste chamado agora (sem você, sem registro velho).
 * "Respondendo" ganha de "vendo" para a mesma pessoa.
 */
export function presencasAtivas(
  registros: RegistroPresenca[],
  chamadoId: string,
  meuNome: string,
  agora: Date = new Date(),
): RegistroPresenca[] {
  const porPessoa = new Map<string, RegistroPresenca>();
  for (const r of registros) {
    if (r.chamadoId !== chamadoId || r.nome === meuNome) continue;
    const idade = agora.getTime() - new Date(r.em).getTime();
    if (!Number.isFinite(idade) || idade < -60_000 || idade > VALIDADE_PRESENCA_MS) continue;
    const atual = porPessoa.get(r.nome);
    if (!atual || (r.acao === 'respondendo' && atual.acao !== 'respondendo') || r.em > atual.em) porPessoa.set(r.nome, r);
  }
  return [...porPessoa.values()].sort((a, b) => a.nome.localeCompare(b.nome));
}

/** Frase do aviso de colisão, ou null quando não há ninguém. */
export function textoPresenca(presencas: RegistroPresenca[]): string | null {
  if (presencas.length === 0) return null;
  const respondendo = presencas.filter((p) => p.acao === 'respondendo').map((p) => p.nome);
  const vendo = presencas.filter((p) => p.acao === 'vendo').map((p) => p.nome);
  const partes: string[] = [];
  if (respondendo.length) partes.push(`${respondendo.join(', ')} está respondendo este chamado agora`);
  if (vendo.length) partes.push(`${vendo.join(', ')} está vendo este chamado agora`);
  return `${partes.join(' e ')}. Combine antes de responder para não duplicar o atendimento.`;
}

// ---------------------------------------------------------------------------
// 3) Notas internas, @menção e seguidores/CC
// ---------------------------------------------------------------------------

/** A conversa que cada papel pode ler. Solicitante NUNCA vê nota interna. */
export function comentariosVisiveis(comentarios: Comentario[], papel: 'tecnico' | 'solicitante'): Comentario[] {
  return papel === 'tecnico' ? comentarios : comentarios.filter((c) => !c.interna);
}

/**
 * Extrai @menções de um texto contra a lista de nomes conhecidos.
 * Aceita @Nome Completo e @PrimeiroNome (se o primeiro nome for único na
 * lista). Sem acento/caixa: @beatriz acha Beatriz Santos.
 */
export function extrairMencoes(texto: string, nomesConhecidos: string[]): string[] {
  const achadas: string[] = [];
  const normalizado = ` ${normalizarTexto(texto)} `;
  const primeiroNome = new Map<string, string[]>();
  for (const nome of nomesConhecidos) {
    const primeiro = normalizarTexto(nome.split(/\s+/)[0] ?? '');
    primeiroNome.set(primeiro, [...(primeiroNome.get(primeiro) ?? []), nome]);
  }
  for (const nome of nomesConhecidos) {
    const completo = normalizarTexto(nome);
    const primeiro = normalizarTexto(nome.split(/\s+/)[0] ?? '');
    const unico = (primeiroNome.get(primeiro) ?? []).length === 1;
    const padroes = [`@${completo}`, ...(unico && primeiro !== completo ? [`@${primeiro}`] : [])];
    // Depois da menção precisa vir fim, espaço ou pontuação — @Ana não casa @Anabela.
    if (padroes.some((p) => new RegExp(`${p.replace(/[.*+?^${'{}'}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(normalizado)))
      achadas.push(nome);
  }
  return achadas;
}

/** Seguidores válidos: sem repetidos, sem o solicitante/técnico (já acompanham). */
export function normalizarSeguidores(seguidores: string[], chamado: Pick<Chamado, 'solicitante' | 'tecnico'>): string[] {
  return [...new Set(seguidores.map((s) => s.trim()).filter(Boolean))]
    .filter((s) => s !== chamado.solicitante && s !== chamado.tecnico)
    .slice(0, 50);
}

/** Quem acompanha o chamado: solicitante, técnico e seguidores/CC. */
export function envolvidos(chamado: Pick<Chamado, 'solicitante' | 'tecnico' | 'seguidores'>): string[] {
  return [...new Set([chamado.solicitante, chamado.tecnico, ...(chamado.seguidores ?? [])].filter(Boolean) as string[])];
}

// ---------------------------------------------------------------------------
// 4) Merge/split e pai/filho
// ---------------------------------------------------------------------------

export type ResultadoFila<T> = { ok: true; valor: T } | { ok: false; erro: string };

function evento(descricao: string, agora: Date, sufixo: string) {
  return { id: `ev-${agora.getTime()}-${sufixo}-${Math.random().toString(36).slice(2, 8)}`, descricao, criadoEm: agora.toISOString() };
}

function mesmaEmpresa(a: Chamado, b: Chamado): boolean {
  return empresaIdDoChamado(a) === empresaIdDoChamado(b);
}

/**
 * Junta um duplicado no principal preservando o histórico: as respostas do
 * duplicado entram no principal como notas internas identificadas (não
 * viram resposta pública de outra pessoa), o histórico dele é copiado com
 * o código de origem, seguidores e anexos são unidos. O duplicado fecha
 * apontando para o principal (`mescladoEmId`) — nada é apagado.
 */
export function mesclarChamados(
  principal: Chamado,
  duplicado: Chamado,
  por: string,
  agora: Date = new Date(),
): ResultadoFila<{ principal: Chamado; duplicado: Chamado }> {
  if (principal.id === duplicado.id) return { ok: false, erro: 'Um chamado não pode ser mesclado nele mesmo.' };
  if (principal.mescladoEmId) return { ok: false, erro: `${principal.codigo} já foi mesclado em outro chamado; use o chamado principal.` };
  if (duplicado.mescladoEmId) return { ok: false, erro: `${duplicado.codigo} já foi mesclado antes.` };
  if (!ehAtivo(principal)) return { ok: false, erro: `${principal.codigo} já está encerrado; escolha um chamado ativo como principal.` };
  if (!mesmaEmpresa(principal, duplicado)) return { ok: false, erro: 'Os chamados são de empresas diferentes e não podem ser juntados.' };
  const iso = agora.toISOString();
  const notasDoDuplicado: Comentario[] = duplicado.comentarios.map((cm, i) => ({
    id: `cm-merge-${duplicado.id}-${cm.id}-${i}`,
    autor: cm.autor,
    papel: cm.papel,
    texto: `[de ${duplicado.codigo}] ${cm.texto}`,
    criadoEm: cm.criadoEm,
    anexos: cm.anexos ?? [],
    interna: true,
    ...(cm.mencoes?.length ? { mencoes: cm.mencoes } : {}),
  }));
  const historicoDoDuplicado = duplicado.historico.map((h, i) => ({
    id: `ev-merge-${duplicado.id}-${h.id}-${i}`,
    descricao: `[${duplicado.codigo}] ${h.descricao}`,
    criadoEm: h.criadoEm,
  }));
  const idsAnexos = new Set((principal.anexos ?? []).map((a) => a.id));
  const novoPrincipal: Chamado = {
    ...principal,
    atualizadoEm: iso,
    comentarios: [...principal.comentarios, ...notasDoDuplicado].slice(-1_000),
    historico: [
      ...principal.historico,
      ...historicoDoDuplicado,
      evento(
        `Chamado duplicado ${duplicado.codigo} (“${duplicado.titulo}”, de ${duplicado.solicitante}) mesclado aqui por ${por}; respostas dele entraram como notas internas`,
        agora,
        'merge',
      ),
    ].slice(-2_000),
    anexos: [...(principal.anexos ?? []), ...(duplicado.anexos ?? []).filter((a) => !idsAnexos.has(a.id))].slice(0, 50),
    seguidores: normalizarSeguidores(
      [...(principal.seguidores ?? []), ...(duplicado.seguidores ?? []), duplicado.solicitante],
      principal,
    ),
  };
  const novoDuplicado: Chamado = {
    ...duplicado,
    status: 'fechado',
    mescladoEmId: principal.id,
    atualizadoEm: iso,
    resolvidoEm: duplicado.resolvidoEm ?? iso,
    historico: [
      ...duplicado.historico,
      evento(`Mesclado em ${principal.codigo} por ${por} por ser duplicado; o atendimento continua lá`, agora, 'merge'),
    ],
  };
  return { ok: true, valor: { principal: novoPrincipal, duplicado: novoDuplicado } };
}

/**
 * Divide um assunto: prepara os dados do chamado novo (filho do original,
 * mesmo solicitante/empresa/categoria) e o evento que entra no original.
 * Quem cria de verdade é o repositório (demo ou Supabase).
 */
export function prepararDivisao(
  origem: Chamado,
  titulo: string,
  descricao: string,
  por: string,
  agora: Date = new Date(),
): ResultadoFila<{ origem: Chamado; novo: { titulo: string; descricao: string; paiId: string } }> {
  const tituloLimpo = titulo.trim();
  if (tituloLimpo.length < 5) return { ok: false, erro: 'Dê um título de pelo menos 5 letras ao chamado novo.' };
  if (origem.mescladoEmId) return { ok: false, erro: `${origem.codigo} foi mesclado em outro chamado; divida a partir do principal.` };
  const descricaoLimpa =
    descricao.trim() || `Assunto separado de ${origem.codigo} (“${origem.titulo}”) por ${por} para tratar à parte.`;
  return {
    ok: true,
    valor: {
      origem: {
        ...origem,
        atualizadoEm: agora.toISOString(),
        historico: [...origem.historico, evento(`Assunto “${tituloLimpo}” separado em chamado novo por ${por}`, agora, 'split')],
      },
      novo: { titulo: tituloLimpo, descricao: descricaoLimpa, paiId: origem.id },
    },
  };
}

/** Filhos diretos de um chamado (sem os mesclados). */
export function filhosDe(paiId: string, chamados: Chamado[]): Chamado[] {
  return chamados.filter((c) => c.paiId === paiId && !c.mescladoEmId);
}

/** "2 de 3 filhos resolvidos" — null quando não há filhos. */
export function progressoFilhos(paiId: string, chamados: Chamado[]): { total: number; resolvidos: number } | null {
  const filhos = filhosDe(paiId, chamados);
  if (filhos.length === 0) return null;
  return { total: filhos.length, resolvidos: filhos.filter((f) => f.status === 'resolvido' || f.status === 'fechado').length };
}

/** Vincula (ou desvincula, com paiId null) um chamado a um pai, sem ciclo. */
export function vincularPai(
  filho: Chamado,
  paiId: string | null,
  todos: Chamado[],
  por: string,
  agora: Date = new Date(),
): ResultadoFila<Chamado> {
  if (paiId === (filho.paiId ?? null)) return { ok: false, erro: 'Esse vínculo já está assim.' };
  if (paiId) {
    if (paiId === filho.id) return { ok: false, erro: 'Um chamado não pode ser pai dele mesmo.' };
    const pai = todos.find((c) => c.id === paiId);
    if (!pai) return { ok: false, erro: 'Chamado pai não encontrado.' };
    if (pai.mescladoEmId) return { ok: false, erro: `${pai.codigo} foi mesclado; vincule ao chamado principal.` };
    if (!mesmaEmpresa(filho, pai)) return { ok: false, erro: 'Pai e filho precisam ser da mesma empresa.' };
    // Sobe a árvore do pai: se encontrar o filho, viraria um ciclo.
    let atual: Chamado | undefined = pai;
    const vistos = new Set<string>();
    while (atual?.paiId && !vistos.has(atual.id)) {
      if (atual.paiId === filho.id) return { ok: false, erro: 'Isso criaria um ciclo (o pai já depende deste chamado).' };
      vistos.add(atual.id);
      atual = todos.find((c) => c.id === atual!.paiId);
    }
    return {
      ok: true,
      valor: {
        ...filho,
        paiId,
        atualizadoEm: agora.toISOString(),
        historico: [...filho.historico, evento(`Vinculado como filho de ${pai.codigo} por ${por}`, agora, 'pai')],
      },
    };
  }
  return {
    ok: true,
    valor: {
      ...filho,
      paiId: null,
      atualizadoEm: agora.toISOString(),
      historico: [...filho.historico, evento(`Desvinculado do chamado pai por ${por}`, agora, 'pai')],
    },
  };
}
