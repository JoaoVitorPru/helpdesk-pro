// Onda 5 (v8.5) — fechamento sem custo: governança do assistente local
// (mascaramento de PII + desligar por empresa), correlação explicável de
// chamados parecidos, ESM (RH/Facilities/Financeiro), retenção LGPD com
// prévia e onboarding guiado. Tudo puro e testável; nada aqui chama IA
// externa nem serviço pago. MFA vive em lib/mfa.ts (Supabase Auth real).

import type { Chamado } from './domain';
import type { AreaAtendimento, Servico } from './catalogo';

export type { AreaAtendimento };
import type { Equipe } from './equipes';

// ---- Dados persistidos (parte 'onda5' da operação) -------------------------

export type AcaoRetencao = 'arquivar' | 'anonimizar';

export interface ConfigRetencao {
  /** Ligada = a prévia aparece e o admin pode aplicar; nunca apaga sozinha. */
  ativa: boolean;
  /** Meses após o fechamento para o chamado entrar na retenção. */
  meses: number;
  acao: AcaoRetencao;
}

export interface EstadoOnboarding {
  dispensado: boolean;
  concluidos: string[];
}

export interface DadosOnda5 {
  /** Empresas em que o assistente local foi desligado ('sem-empresa' = chamados sem empresa). */
  assistenteDesligadoEm: string[];
  /** Primeiros passos por pessoa+papel (chave: `${papel}:${nome}`). */
  onboarding: Record<string, EstadoOnboarding>;
  /** Assinaturas de correlações recusadas pelo técnico (não sugerir de novo). */
  correlacoesRecusadas: string[];
  retencao: ConfigRetencao;
  /** Migração única: permissões novas + serviços/filas ESM nos cadastros salvos. */
  migracaoAplicada: boolean;
}

export const CHAVE_SEM_EMPRESA = 'sem-empresa';

export const DADOS_ONDA5_PADRAO: DadosOnda5 = {
  assistenteDesligadoEm: [],
  onboarding: {},
  correlacoesRecusadas: [],
  retencao: { ativa: false, meses: 24, acao: 'anonimizar' },
  migracaoAplicada: false,
};

export function assistenteLigado(dados: DadosOnda5, empresaId: string | null | undefined): boolean {
  return !dados.assistenteDesligadoEm.includes(empresaId ?? CHAVE_SEM_EMPRESA);
}

export function alternarAssistente(dados: DadosOnda5, empresaId: string | null | undefined): DadosOnda5 {
  const chave = empresaId ?? CHAVE_SEM_EMPRESA;
  const desligado = dados.assistenteDesligadoEm.includes(chave);
  return {
    ...dados,
    assistenteDesligadoEm: desligado
      ? dados.assistenteDesligadoEm.filter((e) => e !== chave)
      : [...dados.assistenteDesligadoEm, chave],
  };
}

// ---- Mascaramento de PII ----------------------------------------------------
// O assistente resume/sugere a partir do texto do chamado. CPF, e-mail e
// telefone que a pessoa colou na descrição não precisam reaparecer no
// resumo, na sugestão nem no rascunho — são mascarados na exibição.
// O chamado original não muda (quem atende continua vendo a conversa).

export type TipoPii = 'cpf' | 'cnpj' | 'email' | 'telefone' | 'cartao';

export interface ResultadoMascara {
  texto: string;
  tipos: TipoPii[];
}

const REGRAS_PII: { tipo: TipoPii; padrao: RegExp; mascara: string }[] = [
  // E-mail primeiro (contém dígitos que as outras regras pegariam).
  { tipo: 'email', padrao: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, mascara: '[e-mail mascarado]' },
  { tipo: 'cnpj', padrao: /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, mascara: '[CNPJ mascarado]' },
  // CPF com pontuação, espaços ou barra (123.456.789-00, 123 456 789 00).
  { tipo: 'cpf', padrao: /\b\d{3}[.\s]\d{3}[.\s]\d{3}[-/\s]\d{2}\b/g, mascara: '[CPF mascarado]' },
  // Cartão: 4 grupos de 4 (com espaço/hífen) ou 13–19 dígitos colados.
  // Mascarar um protocolo longo por engano é aceitável; vazar cartão, não.
  { tipo: 'cartao', padrao: /\b\d{4}[\s-]\d{4}[\s-]\d{4}[\s-]\d{3,4}\b/g, mascara: '[cartão mascarado]' },
  // Telefone BR: +55 opcional, DDD com ou sem parênteses, 8 ou 9 dígitos.
  {
    tipo: 'telefone',
    padrao: /(?:\+55\s?)?(?:\(\d{2}\)\s?|\b\d{2}\s)9?\d{4}[-\s]\d{4}\b/g,
    mascara: '[telefone mascarado]',
  },
  // CNPJ colado (14 dígitos) antes do CPF/telefone colado.
  { tipo: 'cnpj', padrao: /(?<!\d)\d{14}(?!\d)/g, mascara: '[CNPJ mascarado]' },
  { tipo: 'cartao', padrao: /(?<!\d)\d{13,19}(?!\d)/g, mascara: '[cartão mascarado]' },
  // CPF/telefone colados sem pontuação: 11 dígitos (DDD+9 ou CPF) e
  // fixo colado com DDD (10 dígitos começando por DDD válido 11–99).
  { tipo: 'cpf', padrao: /(?<!\d)\d{11}(?!\d)/g, mascara: '[número mascarado]' },
  { tipo: 'telefone', padrao: /(?<!\d)[1-9]\d[2-5]\d{7}(?!\d)/g, mascara: '[telefone mascarado]' },
];

export function mascararPii(texto: string): ResultadoMascara {
  let saida = texto;
  const tipos: TipoPii[] = [];
  for (const regra of REGRAS_PII) {
    saida = saida.replace(regra.padrao, () => {
      if (!tipos.includes(regra.tipo)) tipos.push(regra.tipo);
      return regra.mascara;
    });
  }
  return { texto: saida, tipos };
}

export const mascararTexto = (texto: string): string => mascararPii(texto).texto;

// ---- Correlação de chamados parecidos (AIOps simples e explicável) --------
// Agrupa chamados ativos recentes que parecem a mesma causa e sugere criar
// um Problema (ITIL). Sem modelo externo: palavras em comum + mesma
// categoria/departamento/empresa/equipamento, com os motivos visíveis.
// O técnico aceita (cria o problema ligado) ou recusa (não sugere de novo).

const PARADAS = new Set([
  'para', 'com', 'sem', 'que', 'nao', 'uma', 'dos', 'das', 'por', 'pelo', 'pela',
  'esta', 'este', 'isso', 'desde', 'quando', 'muito', 'mais', 'aqui', 'depois',
  'antes', 'sobre', 'tambem', 'toda', 'todo', 'todas', 'todos', 'meu', 'minha',
  'nosso', 'nossa', 'chamado', 'problema', 'preciso', 'ajuda', 'favor', 'hoje',
]);

export function palavrasChave(texto: string): Set<string> {
  const limpo = texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  return new Set(
    limpo
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length >= 4 && !PARADAS.has(p)),
  );
}

export interface ParCorrelacionado {
  pontos: number;
  motivos: string[];
  palavrasComuns: string[];
}

/** Pontos de semelhança entre dois chamados, com o porquê. */
export function semelhanca(
  a: Chamado,
  b: Chamado,
  palavrasA?: Set<string>,
  palavrasB?: Set<string>,
): ParCorrelacionado {
  const pa = palavrasA ?? palavrasChave(`${a.titulo} ${a.descricao}`);
  const pb = palavrasB ?? palavrasChave(`${b.titulo} ${b.descricao}`);
  const comuns = [...pa].filter((p) => pb.has(p)).sort();
  const motivos: string[] = [];
  let pontos = 0;
  if (comuns.length >= 2) {
    pontos += Math.min(comuns.length, 6);
    motivos.push(`palavras em comum: ${comuns.slice(0, 5).join(', ')}`);
  }
  if (a.categoria === b.categoria) {
    pontos += 2;
    motivos.push(`mesma categoria (${a.categoria})`);
  }
  if (a.departamento && a.departamento === b.departamento) {
    pontos += 1;
    motivos.push(`mesmo departamento (${a.departamento})`);
  }
  if (a.empresaId && a.empresaId === b.empresaId) {
    pontos += 1;
    motivos.push('mesma empresa');
  }
  if (a.ativoId && a.ativoId === b.ativoId) {
    pontos += 3;
    motivos.push('mesmo equipamento vinculado');
  }
  return { pontos, motivos, palavrasComuns: comuns };
}

export interface GrupoCorrelacao {
  /** Assinatura estável (ids ordenados) — recusar guarda isto. */
  assinatura: string;
  chamados: Chamado[];
  motivos: string[];
  /** Menor pontuação entre os pares do grupo (o elo mais fraco). */
  forca: number;
  tituloSugerido: string;
}

export const JANELA_CORRELACAO_DIAS = 7;
export const MINIMO_PONTOS_CORRELACAO = 5;
/** Teto de recentes avaliados (mais novos primeiro): sem teto, 1.000 ativos
 *  travavam a tela por ~25 s no render (auditoria onda 3). */
export const MAX_RECENTES_CORRELACAO = 400;

/**
 * Grupos de chamados ativos recentes parecidos entre si. Só entra quem tem
 * semelhança de texto de verdade (≥2 palavras em comum) — mesma categoria
 * sozinha já era a recorrência antiga e não vira "correlação".
 */
export function correlacionarChamados(
  chamados: Chamado[],
  agora: Date = new Date(),
  recusadas: string[] = [],
): GrupoCorrelacao[] {
  const limite = agora.getTime() - JANELA_CORRELACAO_DIAS * 86_400_000;
  const recentes = chamados
    .filter((c) => {
      const ativo = c.status === 'aberto' || c.status === 'em_atendimento' || c.status === 'aguardando_solicitante';
      const criado = new Date(c.criadoEm).getTime();
      return ativo && Number.isFinite(criado) && criado >= limite && !c.mescladoEmId;
    })
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
    .slice(0, MAX_RECENTES_CORRELACAO);

  // União simples: pares fortes ligam os chamados num grupo só.
  const pai = new Map<string, string>(recentes.map((c) => [c.id, c.id]));
  const raiz = (id: string): string => {
    // Compressão de caminho: sem ela, a cadeia de uniões do incidente
    // maior tinha profundidade ~400 e cada consulta custava O(n).
    let r = id;
    while (pai.get(r) !== r) r = pai.get(r)!;
    let atual = id;
    while (pai.get(atual) !== r) {
      const proximo = pai.get(atual)!;
      pai.set(atual, r);
      atual = proximo;
    }
    return r;
  };
  const pares = new Map<string, ParCorrelacionado>();
  // Palavras uma vez por chamado + índice invertido: só pares que dividem
  // palavra são pontuados (antes era O(n²) retokenizando a cada par).
  // Com o teto de recentes, o pior caso (todos dividindo as mesmas
  // palavras — incidente maior) continua limitado e rápido.
  const palavras = recentes.map((c) => palavrasChave(`${c.titulo} ${c.descricao}`));
  const indice = new Map<string, number[]>();
  palavras.forEach((conjunto, i) => {
    for (const palavra of conjunto) {
      const lista = indice.get(palavra) ?? [];
      lista.push(i);
      indice.set(palavra, lista);
    }
  });
  // Candidatos por chamado, com chave numérica: gerar todos os pares de
  // cada palavra (string) era o custo dominante no incidente maior.
  const candidatos = new Set<number>();
  const n = recentes.length;
  for (let i = 0; i < n; i++) {
    const vizinhos = new Set<number>();
    for (const palavra of palavras[i])
      for (const j of indice.get(palavra) ?? []) if (j > i) vizinhos.add(j);
    for (const j of vizinhos) candidatos.add(i * n + j);
  }
  for (const chave of candidatos) {
    const i = Math.floor(chave / n);
    const j = chave % n;
    // Já ligados no mesmo grupo: pontuar de novo não muda o agrupamento
    // (motivos/força vêm das arestas que ligaram). Sem isto, incidente
    // maior com 400 chamados pontuava ~80 mil pares.
    if (raiz(recentes[i].id) === raiz(recentes[j].id)) continue;
    const s = semelhanca(recentes[i], recentes[j], palavras[i], palavras[j]);
    if (s.palavrasComuns.length >= 2 && s.pontos >= MINIMO_PONTOS_CORRELACAO) {
      pares.set(`${recentes[i].id}|${recentes[j].id}`, s);
      pai.set(raiz(recentes[i].id), raiz(recentes[j].id));
    }
  }

  const grupos = new Map<string, Chamado[]>();
  for (const c of recentes) {
    const r = raiz(c.id);
    grupos.set(r, [...(grupos.get(r) ?? []), c]);
  }

  return [...grupos.values()]
    .filter((g) => g.length >= 2)
    .map((g) => {
      const ordenados = [...g].sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
      const assinatura = ordenados.map((c) => c.id).sort().join('+');
      const motivos = new Set<string>();
      let forca = Infinity;
      const idsGrupo = new Set(ordenados.map((c) => c.id));
      for (const [chave, s] of pares) {
        const [a, b] = chave.split('|');
        if (!idsGrupo.has(a) || !idsGrupo.has(b)) continue;
        s.motivos.forEach((m) => motivos.add(m));
        forca = Math.min(forca, s.pontos);
      }
      const categoria = ordenados[0].categoria;
      return {
        assinatura,
        chamados: ordenados,
        motivos: [...motivos],
        forca: Number.isFinite(forca) ? forca : 0,
        tituloSugerido: `Possível causa comum: ${categoria.toLowerCase()} (${ordenados.length} chamados recentes)`,
      };
    })
    .filter((g) => !recusadas.includes(g.assinatura))
    .sort((a, b) => b.chamados.length - a.chamados.length || b.forca - a.forca);
}

// ---- ESM: áreas além de TI --------------------------------------------------
// RH, Facilities e Financeiro usam o mesmo catálogo e a mesma fila: cada
// serviço declara a área e a fila (equipe) que recebe o pedido.

export const AREAS_ATENDIMENTO: AreaAtendimento[] = ['TI', 'RH', 'Facilities', 'Financeiro'];
export const ROTULO_AREA: Record<AreaAtendimento, string> = {
  TI: 'Tecnologia da informação',
  RH: 'Recursos humanos',
  Facilities: 'Estrutura e salas (Facilities)',
  Financeiro: 'Financeiro',
};

export const areaDoServico = (s: Pick<Servico, 'area'>): AreaAtendimento => s.area ?? 'TI';

export const EQUIPES_ESM: Equipe[] = [
  {
    id: 'eq-rh',
    nome: 'Recursos Humanos',
    descricao: 'Admissão, benefícios, férias, ponto e documentos de pessoal.',
    categorias: ['Outro'],
    membros: [],
  },
  {
    id: 'eq-facilities',
    nome: 'Estrutura e salas',
    descricao: 'Estrutura do escritório: ar-condicionado, mobiliário, limpeza, copa e salas.',
    categorias: ['Outro'],
    membros: [],
  },
  {
    id: 'eq-financeiro',
    nome: 'Financeiro',
    descricao: 'Reembolso, pagamento a fornecedor, centro de custo e notas.',
    categorias: ['Outro'],
    membros: [],
  },
];

export const SERVICOS_ESM: Servico[] = [
  {
    id: 'sv-rh-admissao',
    nome: 'Admissão de colaborador (RH)',
    descricao: 'Documentos, exame admissional, benefícios e primeiro dia de quem está chegando.',
    categoria: 'Outro', prioridade: 'media', slaHoras: 24, icone: 'user-plus', ativo: true,
    area: 'RH', equipeId: 'eq-rh',
    campos: [
      { id: 'nome', rotulo: 'Nome de quem chega', tipo: 'texto', obrigatorio: true },
      { id: 'inicio', rotulo: 'Data de início', tipo: 'data', obrigatorio: true },
      { id: 'cargo', rotulo: 'Cargo e departamento', tipo: 'texto', obrigatorio: true },
    ],
  },
  {
    id: 'sv-rh-ferias',
    nome: 'Férias e afastamento (RH)',
    descricao: 'Programar férias, tirar dúvida de saldo ou registrar afastamento.',
    categoria: 'Outro', prioridade: 'baixa', slaHoras: 40, icone: 'calendar', ativo: true,
    area: 'RH', equipeId: 'eq-rh',
    campos: [
      { id: 'tipo', rotulo: 'O que você precisa', tipo: 'selecao', obrigatorio: true, opcoes: ['Programar férias', 'Dúvida de saldo de férias', 'Registrar afastamento', 'Outro'] },
      { id: 'periodo', rotulo: 'Período pretendido', tipo: 'texto', obrigatorio: false, ajuda: 'Ex.: 12/01 a 30/01' },
    ],
  },
  {
    id: 'sv-fac-manutencao',
    nome: 'Manutenção do escritório (Facilities)',
    descricao: 'Ar-condicionado, lâmpada, vazamento, porta, cadeira ou mesa com problema.',
    categoria: 'Outro', prioridade: 'media', slaHoras: 24, icone: 'wrench', ativo: true,
    area: 'Facilities', equipeId: 'eq-facilities',
    campos: [
      { id: 'local', rotulo: 'Local (andar, sala ou baia)', tipo: 'texto', obrigatorio: true },
      { id: 'problema', rotulo: 'O que aconteceu', tipo: 'texto_longo', obrigatorio: true },
      { id: 'urgente', rotulo: 'Está atrapalhando o trabalho agora?', tipo: 'sim_nao', obrigatorio: true },
    ],
  },
  {
    id: 'sv-fac-sala',
    nome: 'Reservar sala ou espaço (Facilities)',
    descricao: 'Sala de reunião, auditório ou espaço para evento interno.',
    categoria: 'Outro', prioridade: 'baixa', slaHoras: 16, icone: 'door-open', ativo: true,
    area: 'Facilities', equipeId: 'eq-facilities',
    campos: [
      { id: 'data', rotulo: 'Data', tipo: 'data', obrigatorio: true },
      { id: 'horario', rotulo: 'Horário e duração', tipo: 'texto', obrigatorio: true, ajuda: 'Ex.: 14h às 15h30' },
      { id: 'pessoas', rotulo: 'Quantas pessoas', tipo: 'texto', obrigatorio: true },
    ],
  },
  {
    id: 'sv-fin-reembolso',
    nome: 'Reembolso de despesa (Financeiro)',
    descricao: 'Despesa de trabalho para reembolsar, com nota ou recibo anexado no chamado.',
    categoria: 'Outro', prioridade: 'media', slaHoras: 40, icone: 'receipt', ativo: true,
    area: 'Financeiro', equipeId: 'eq-financeiro',
    campos: [
      { id: 'valor', rotulo: 'Valor (R$)', tipo: 'texto', obrigatorio: true },
      { id: 'motivo', rotulo: 'Motivo da despesa', tipo: 'texto_longo', obrigatorio: true },
      { id: 'centro', rotulo: 'Centro de custo', tipo: 'texto', obrigatorio: false },
    ],
  },
  {
    id: 'sv-fin-fornecedor',
    nome: 'Pagamento a fornecedor (Financeiro)',
    descricao: 'Boleto ou nota de fornecedor para programar o pagamento.',
    categoria: 'Outro', prioridade: 'alta', slaHoras: 24, icone: 'landmark', ativo: true,
    area: 'Financeiro', equipeId: 'eq-financeiro',
    campos: [
      { id: 'fornecedor', rotulo: 'Fornecedor', tipo: 'texto', obrigatorio: true },
      { id: 'vencimento', rotulo: 'Data de vencimento', tipo: 'data', obrigatorio: true },
      { id: 'valor', rotulo: 'Valor (R$)', tipo: 'texto', obrigatorio: true },
    ],
  },
];

/** Serviços de uma área (sem área declarada = TI, como sempre foi). */
export function servicosDaArea(servicos: Servico[], area: AreaAtendimento | 'todas'): Servico[] {
  return area === 'todas' ? servicos : servicos.filter((s) => areaDoServico(s) === area);
}

// ---- Retenção automática configurável (LGPD) -------------------------------
// Chamado FECHADO há mais de X meses entra na prévia. Aplicar é decisão do
// administrador, com a lista na tela e registro na auditoria — nada é
// apagado: arquivar marca e tira da operação; anonimizar troca quem pediu
// e mascara dados pessoais do texto, mantendo código, datas e categoria
// para estatística. A regra "automática" é a seleção pela data; a execução
// nunca é silenciosa.

export const TAG_ARQUIVADO = 'arquivado-retencao';
export const TAG_ANONIMIZADO = 'anonimizado-retencao';

function referenciaFechamento(c: Chamado): number {
  const t = new Date(c.resolvidoEm ?? c.atualizadoEm).getTime();
  return Number.isFinite(t) ? t : NaN;
}

export function previaRetencao(chamados: Chamado[], config: ConfigRetencao, agora: Date = new Date()): Chamado[] {
  if (!config.ativa || config.meses < 1) return [];
  const limite = new Date(agora);
  limite.setMonth(limite.getMonth() - config.meses);
  return chamados
    .filter((c) => c.status === 'fechado')
    .filter((c) => !(c.tags ?? []).includes(config.acao === 'arquivar' ? TAG_ARQUIVADO : TAG_ANONIMIZADO))
    .filter((c) => referenciaFechamento(c) <= limite.getTime())
    .sort((a, b) => referenciaFechamento(a) - referenciaFechamento(b));
}

export function aplicarRetencaoEm(chamado: Chamado, acao: AcaoRetencao, agora: Date = new Date()): Chamado {
  const iso = agora.toISOString();
  const evento = {
    id: `ev-${agora.getTime()}-${chamado.codigo}-ret`,
    descricao:
      acao === 'arquivar'
        ? 'Arquivado pela política de retenção (LGPD), com confirmação do administrador'
        : 'Anonimizado pela política de retenção (LGPD), com confirmação do administrador',
    criadoEm: iso,
  };
  if (acao === 'arquivar') {
    return {
      ...chamado,
      tags: [...new Set([...(chamado.tags ?? []), TAG_ARQUIVADO])],
      historico: [...chamado.historico, evento],
    };
  }
  // Anonimizar de verdade (auditoria onda 3): além dos padrões de PII, o
  // NOME do solicitante sai de título/descrição/comentários/histórico e os
  // campos personalizados são mascarados — antes sobrava tudo isso.
  const nome = chamado.solicitante.trim();
  const semNome = (texto: string): string => {
    let t = mascararTexto(texto);
    if (nome.length >= 3) {
      const escapado = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      t = t.replace(new RegExp(escapado, 'gi'), 'Solicitante anonimizado');
    }
    return t;
  };
  return {
    ...chamado,
    solicitante: 'Solicitante anonimizado',
    solicitanteId: null,
    emailRemetente: null,
    titulo: semNome(chamado.titulo),
    descricao: semNome(chamado.descricao),
    camposServico: chamado.camposServico?.map((c) => ({ ...c, valor: semNome(c.valor) })),
    camposPersonalizados: chamado.camposPersonalizados
      ? Object.fromEntries(Object.entries(chamado.camposPersonalizados).map(([k, v]) => [k, semNome(v)]))
      : chamado.camposPersonalizados,
    comentarios: chamado.comentarios.map((c) => ({
      ...c,
      autor: c.autor === chamado.solicitante ? 'Solicitante anonimizado' : c.autor,
      texto: semNome(c.texto),
      anexos: undefined,
      mencoes: undefined,
    })),
    anexos: undefined,
    seguidores: [],
    tags: [...new Set([...(chamado.tags ?? []), TAG_ANONIMIZADO])],
    historico: [
      ...chamado.historico.map((h) => ({ ...h, descricao: semNome(h.descricao) })),
      evento,
    ],
  };
}

// ---- Onboarding guiado ------------------------------------------------------

export interface PassoOnboarding {
  id: string;
  titulo: string;
  texto: string;
  /** Tela que o botão do passo abre. */
  tela: string;
  rotuloAcao: string;
  /** Permissão necessária para a tela do passo existir para o cargo. */
  permissao?: string;
}

/**
 * Passos que fazem sentido para o cargo: passo cuja tela o cargo não vê
 * (ex.: Entrada sem email.gerenciar) some da lista, em vez de cair no Hoje
 * e marcar feito sem a pessoa ter visto nada.
 */
export function passosVisiveis(
  papel: string,
  pode: (permissao: string) => boolean,
): PassoOnboarding[] {
  const passos = papel === 'tecnico' ? PASSOS_TECNICO : PASSOS_SOLICITANTE;
  return passos.filter((p) => !p.permissao || pode(p.permissao));
}

export const PASSOS_SOLICITANTE: PassoOnboarding[] = [
  {
    id: 'sol-abrir',
    titulo: 'Precisa de ajuda? Abra um chamado',
    texto: 'Conte o problema com suas palavras. Se já existir uma resposta pronta, a gente mostra antes de você enviar.',
    tela: 'novo',
    rotuloAcao: 'Abrir um chamado',
  },
  {
    id: 'sol-servicos',
    titulo: 'Pedidos prontos nos Serviços',
    texto: 'Senha, equipamento, férias, reembolso… Os serviços têm formulário próprio e prazo definido.',
    tela: 'catalogo',
    rotuloAcao: 'Ver serviços',
  },
  {
    id: 'sol-acompanhar',
    titulo: 'Acompanhe e responda por aqui',
    texto: 'Quando o técnico responder, o chamado aparece na sua tela inicial. Responda na conversa do chamado.',
    tela: 'inicio',
    rotuloAcao: 'Ver meus chamados',
  },
  {
    id: 'sol-ajuda',
    titulo: 'Respostas rápidas na Ajuda',
    texto: 'Senha, impressora, Wi-Fi e outros temas têm passo a passo para resolver na hora, sem esperar.',
    tela: 'conhecimento',
    rotuloAcao: 'Abrir a ajuda',
  },
];

export const PASSOS_TECNICO: PassoOnboarding[] = [
  {
    id: 'tec-fila',
    titulo: 'Sua fila fica em Chamados',
    texto: 'Busca, filtros salvos, ações em lote e quadro kanban. Urgente e vencido aparecem primeiro.',
    tela: 'chamados',
    rotuloAcao: 'Ver a fila',
  },
  {
    id: 'tec-hoje',
    titulo: 'Hoje mostra o que pede atenção',
    texto: 'SLA em risco e os números do dia, sem precisar caçar na fila.',
    tela: 'dashboard',
    rotuloAcao: 'Ver o Hoje',
  },
  {
    id: 'tec-entrada',
    titulo: 'E-mail e chat chegam na Entrada',
    texto: 'Conversa e e-mail viram chamado com um clique, já com o histórico junto.',
    tela: 'caixa',
    rotuloAcao: 'Abrir a Entrada',
    permissao: 'email.gerenciar',
  },
  {
    id: 'tec-base',
    titulo: 'Base e macros economizam resposta',
    texto: 'Artigos sugeridos na abertura e respostas prontas dentro do chamado, com variáveis.',
    tela: 'conhecimento',
    rotuloAcao: 'Ver a base',
  },
];

export const chaveOnboarding = (papel: string, nome: string) => `${papel}:${nome}`;

export function estadoOnboarding(dados: DadosOnda5, papel: string, nome: string): EstadoOnboarding {
  return dados.onboarding[chaveOnboarding(papel, nome)] ?? { dispensado: false, concluidos: [] };
}

export function atualizarOnboarding(
  dados: DadosOnda5,
  papel: string,
  nome: string,
  mudanca: Partial<EstadoOnboarding>,
): DadosOnda5 {
  const atual = estadoOnboarding(dados, papel, nome);
  return {
    ...dados,
    onboarding: {
      ...dados.onboarding,
      [chaveOnboarding(papel, nome)]: { ...atual, ...mudanca },
    },
  };
}
