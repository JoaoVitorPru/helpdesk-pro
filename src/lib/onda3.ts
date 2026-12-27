// Onda 3 (v8.3) — regras puras: base de conhecimento governada (dono,
// validade, busca sem resultado, rascunho a partir de chamado resolvido,
// lacunas), NPS/CES com fechamento de loop, AutoQA por regras explicáveis e
// voz do cliente/tendências. Nada aqui chama IA externa: é regra local,
// rotulada como tal na interface. Sem UI, sem armazenamento.

import {
  CATEGORIAS,
  META_PRIMEIRA_RESPOSTA_HORAS,
  empresaIdDoChamado,
  type Artigo,
  type Categoria,
  type Chamado,
  type Sentimento,
} from './domain';
import { triar } from './triagem';

// ---------------------------------------------------------------------------
// Base governada: artigo com dono, validade e estado de publicação
// ---------------------------------------------------------------------------

export type EstadoArtigo = 'rascunho' | 'publicado' | 'arquivado';

export interface ArtigoGovernado extends Artigo {
  /** Quem responde por manter o artigo certo. */
  dono: string;
  /** Data de validade/revisão (AAAA-MM-DD); '' = sem validade definida. */
  validadeEm: string;
  estado: EstadoArtigo;
  /** null = todas as empresas (e central pública); senão só aquela empresa. */
  empresaId: string | null;
  /** Código do chamado que gerou o rascunho, quando veio de um resolvido. */
  origemChamadoCodigo: string | null;
  atualizadoEm: string;
}

export interface BuscaSemResultado {
  /** Termo como a pessoa digitou (última vez). */
  termo: string;
  origem: 'publica' | 'interna';
  vezes: number;
  ultimaEm: string;
}

export interface AvaliacaoExtra {
  chamadoId: string;
  codigo: string;
  /** NPS: 0–10 ("recomendaria o suporte?"); null = não respondeu. */
  nps: number | null;
  /** CES: 1 (muito difícil) a 5 (muito fácil); null = não respondeu. */
  ces: number | null;
  comentario: string;
  /** Sinal inferido do comentário por palavras — não é fato (ver UI). */
  sentimento: Sentimento;
  em: string;
  empresaId: string;
}

export interface TarefaLoop {
  id: string;
  chamadoId: string;
  codigo: string;
  responsavel: string;
  /** Prazo para falar com a pessoa (ISO). */
  prazoEm: string;
  motivo: string;
  estado: 'aberta' | 'concluida';
  criadaEm: string;
  concluidaEm: string | null;
}

export interface DadosOnda3 {
  /** Artigos criados/editados no app (sobrepõem os de fábrica pelo id). */
  artigos: ArtigoGovernado[];
  buscasSemResultado: BuscaSemResultado[];
  avaliacoes: AvaliacaoExtra[];
  tarefasLoop: TarefaLoop[];
  /** Migração v8.3: permissão conhecimento.gerenciar já aplicada aos cargos salvos. */
  permissaoConhecimentoAplicada: boolean;
}

export const DADOS_ONDA3_VAZIO: DadosOnda3 = {
  artigos: [],
  buscasSemResultado: [],
  avaliacoes: [],
  tarefasLoop: [],
  permissaoConhecimentoAplicada: false,
};

const DIA = 86_400_000;
const isoDia = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Exemplos da demonstração (rotulados na interface); conta real começa vazia. */
export function dadosOnda3Exemplo(agora: Date = new Date()): DadosOnda3 {
  const ha = (dias: number) => new Date(agora.getTime() - dias * DIA).toISOString();
  return {
    artigos: [],
    buscasSemResultado: [
      { termo: 'trocar toner da impressora', origem: 'publica', vezes: 4, ultimaEm: ha(1) },
      { termo: 'acesso ao sistema financeiro', origem: 'publica', vezes: 3, ultimaEm: ha(2) },
      { termo: 'assinatura de e-mail', origem: 'interna', vezes: 2, ultimaEm: ha(3) },
    ],
    avaliacoes: [
      { chamadoId: '', codigo: 'CH-1043', nps: 9, ces: 5, comentario: 'Resolveu rápido, obrigado!', sentimento: 'positivo', em: ha(2), empresaId: 'emp-vetor' },
      { chamadoId: '', codigo: 'CH-1042', nps: 8, ces: 4, comentario: '', sentimento: 'neutro', em: ha(3), empresaId: 'emp-vetor' },
      { chamadoId: '', codigo: 'CH-1038', nps: 10, ces: 5, comentario: 'Atendimento excelente.', sentimento: 'positivo', em: ha(4), empresaId: 'emp-vitta' },
      { chamadoId: '', codigo: 'CH-1037', nps: 4, ces: 2, comentario: 'Demorou demais e ninguém avisou o andamento.', sentimento: 'negativo', em: ha(5), empresaId: 'emp-vitta' },
      { chamadoId: '', codigo: 'CH-1036', nps: 7, ces: 3, comentario: '', sentimento: 'neutro', em: ha(6), empresaId: 'emp-horizonte' },
      { chamadoId: '', codigo: 'CH-1034', nps: 9, ces: 4, comentario: 'Fácil de acompanhar pelo portal.', sentimento: 'positivo', em: ha(7), empresaId: 'emp-horizonte' },
    ],
    tarefasLoop: [
      {
        id: 'loop-exemplo-1',
        chamadoId: '',
        codigo: 'CH-1037',
        responsavel: 'Marina Costa',
        prazoEm: new Date(agora.getTime() + DIA).toISOString(),
        motivo: 'NPS 4 de 10 · esforço 2 de 5 (muito difícil)',
        estado: 'aberta',
        criadaEm: ha(5),
        concluidaEm: null,
      },
    ],
    permissaoConhecimentoAplicada: false,
  };
}

/**
 * Artigos que valem agora: os de fábrica/banco com a camada editada por cima
 * (mesmo id substitui), só publicados. `publico` = central sem login (só
 * artigos de todas as empresas). `empresaId` recorta multi-empresa.
 */
export function artigosEfetivos(
  base: Artigo[],
  editados: ArtigoGovernado[],
  opcoes: { empresaId?: string | 'todas' | null; publico?: boolean } = {},
): ArtigoGovernado[] {
  const mapa = new Map<string, ArtigoGovernado>();
  for (const a of base) {
    mapa.set(a.id, {
      ...a,
      dono: 'Equipe de suporte',
      validadeEm: '',
      estado: 'publicado',
      empresaId: null,
      origemChamadoCodigo: null,
      atualizadoEm: '',
    });
  }
  for (const a of editados) mapa.set(a.id, a);
  return [...mapa.values()].filter((a) => {
    if (a.estado !== 'publicado') return false;
    if (opcoes.publico) return a.empresaId === null;
    const emp = opcoes.empresaId;
    if (emp && emp !== 'todas') return a.empresaId === null || a.empresaId === emp;
    return true;
  });
}

export type EstadoValidade = 'sem-validade' | 'vencido' | 'vence-em-breve' | 'em-dia';

export function estadoValidade(
  artigo: Pick<ArtigoGovernado, 'validadeEm'>,
  agora: Date = new Date(),
): { estado: EstadoValidade; diasRestantes: number | null } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(artigo.validadeEm);
  if (!m) return { estado: 'sem-validade', diasRestantes: null };
  const validade = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime();
  const dias = Math.round((validade - hoje) / DIA);
  if (dias < 0) return { estado: 'vencido', diasRestantes: dias };
  if (dias <= 30) return { estado: 'vence-em-breve', diasRestantes: dias };
  return { estado: 'em-dia', diasRestantes: dias };
}

export function validarArtigoGovernado(a: ArtigoGovernado, existentes: ArtigoGovernado[]): string | null {
  if (!a.id || ['__proto__', 'constructor', 'prototype'].includes(a.id)) return 'Artigo sem id válido.';
  if (a.titulo.trim().length < 5) return 'Dê um título claro ao artigo (pelo menos 5 letras).';
  if (!CATEGORIAS.includes(a.categoria)) return 'Escolha uma categoria válida.';
  if (a.conteudo.trim().length < 40)
    return 'O conteúdo está curto demais: escreva os sintomas e o passo a passo (pelo menos 40 letras).';
  if (a.dono.trim().length < 2) return 'Informe o dono do artigo — quem mantém ele certo.';
  if (a.estado === 'publicado' && !a.validadeEm)
    return 'Para publicar, defina a validade: a data em que o artigo precisa ser revisado de novo.';
  if (a.validadeEm && !/^\d{4}-\d{2}-\d{2}$/.test(a.validadeEm)) return 'Validade inválida (use AAAA-MM-DD).';
  if (
    existentes.some(
      (x) => x.id !== a.id && x.estado !== 'arquivado' && x.titulo.trim().toLowerCase() === a.titulo.trim().toLowerCase(),
    )
  )
    return 'Já existe um artigo com esse título.';
  return null;
}

/** Validade padrão ao publicar: revisão em 6 meses. */
export function validadePadrao(agora: Date = new Date()): string {
  return isoDia(new Date(agora.getFullYear(), agora.getMonth() + 6, agora.getDate()));
}

// ---------------------------------------------------------------------------
// Busca sem resultado (o que procuraram e não acharam)
// ---------------------------------------------------------------------------

export function normalizarTermoBusca(termo: string): string {
  return termo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export const MAX_BUSCAS_SEM_RESULTADO = 200;

/** Registra (ou soma) uma busca frustrada. Termo curto demais não conta. */
export function registrarBuscaSemResultado(
  lista: BuscaSemResultado[],
  termo: string,
  origem: BuscaSemResultado['origem'],
  agora: Date = new Date(),
): BuscaSemResultado[] {
  const limpo = termo.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (normalizarTermoBusca(limpo).length < 3) return lista;
  const chave = normalizarTermoBusca(limpo);
  const existente = lista.find((b) => b.origem === origem && normalizarTermoBusca(b.termo) === chave);
  const nova = existente
    ? lista.map((b) => (b === existente ? { ...b, termo: limpo, vezes: b.vezes + 1, ultimaEm: agora.toISOString() } : b))
    : [...lista, { termo: limpo, origem, vezes: 1, ultimaEm: agora.toISOString() }];
  return nova
    .sort((a, b) => b.vezes - a.vezes || b.ultimaEm.localeCompare(a.ultimaEm))
    .slice(0, MAX_BUSCAS_SEM_RESULTADO);
}

// ---------------------------------------------------------------------------
// Rascunho de artigo a partir de chamado resolvido (método local)
// ---------------------------------------------------------------------------

export const METODO_RASCUNHO =
  'Método local, sem IA generativa: o rascunho copia a descrição do problema e as respostas públicas do técnico que resolveram, em ordem, e monta sintomas + passo a passo. Nota interna nunca entra. Revise e ajuste antes de publicar.';

function frases(texto: string): string[] {
  return texto
    .split(/\n+/)
    .flatMap((linha) => linha.split(/(?<=[.!?])\s+/))
    .map((f) => f.replace(/^\d+[.)]\s*/, '').trim())
    .filter((f) => f.length >= 12);
}

/**
 * Um clique no chamado resolvido gera o rascunho editável da solução.
 * Só entra o que o solicitante viu (resposta pública do técnico).
 */
export function rascunhoDeChamado(
  chamado: Chamado,
  dono: string,
  agora: Date = new Date(),
): ArtigoGovernado {
  const respostas = chamado.comentarios.filter(
    (c) => c.papel === 'tecnico' && !c.interna && !c.automatico,
  );
  const passos = [...new Set(respostas.flatMap((c) => frases(c.texto)))].slice(0, 10);
  const sintomas = frases(chamado.descricao).slice(0, 2).join(' ') || chamado.descricao.trim();
  const conteudo = [
    `Sintomas: ${sintomas}`,
    ...(passos.length
      ? passos.map((p, i) => `${i + 1}. ${p.endsWith('.') ? p : `${p}.`}`)
      : ['1. Descreva aqui o passo a passo que resolveu (o chamado não tinha resposta pública do técnico).']),
    'Quando escalar: se os passos acima não resolverem, abra um chamado contando o que você já tentou.',
  ].join('\n');
  const palavras = [
    ...new Set(
      normalizarTermoBusca(`${chamado.titulo} ${chamado.categoria}`)
        .split(/[^a-z0-9]+/)
        .filter((p) => p.length >= 4),
    ),
  ].slice(0, 8);
  return {
    id: `kb-${chamado.codigo.toLowerCase()}-${agora.getTime().toString(36)}`,
    titulo: chamado.titulo.trim().slice(0, 120),
    categoria: chamado.categoria,
    palavrasChave: palavras,
    conteudo,
    dono,
    validadeEm: validadePadrao(agora),
    estado: 'rascunho',
    empresaId: null,
    origemChamadoCodigo: chamado.codigo,
    atualizadoEm: agora.toISOString(),
  };
}

export interface LacunaBase {
  categoria: Categoria;
  chamados: number;
  artigos: number;
  /** Chamados por artigo publicado (∞ vira o próprio nº de chamados). */
  chamadosPorArtigo: number;
  lacuna: boolean;
}

/** Categorias com muito chamado e pouco artigo: onde escrever o próximo. */
export function lacunasBase(chamados: Chamado[], artigosPublicados: Artigo[]): LacunaBase[] {
  return CATEGORIAS.map((categoria) => {
    const nChamados = chamados.filter((c) => c.categoria === categoria && !c.mescladoEmId).length;
    const nArtigos = artigosPublicados.filter((a) => a.categoria === categoria).length;
    const razao = nArtigos === 0 ? nChamados : nChamados / nArtigos;
    return {
      categoria,
      chamados: nChamados,
      artigos: nArtigos,
      chamadosPorArtigo: Math.round(razao * 10) / 10,
      lacuna: nChamados >= 5 && (nArtigos <= 2 || razao >= 4),
    };
  })
    .filter((l) => l.chamados > 0 || l.artigos > 0)
    .sort((a, b) => Number(b.lacuna) - Number(a.lacuna) || b.chamadosPorArtigo - a.chamadosPorArtigo);
}

// ---------------------------------------------------------------------------
// NPS + CES + fechamento de loop
// ---------------------------------------------------------------------------

export interface ResumoNps {
  respostas: number;
  promotores: number;
  neutros: number;
  detratores: number;
  /** -100 a 100; null sem respostas. */
  nps: number | null;
}

export function calcularNps(avaliacoes: Pick<AvaliacaoExtra, 'nps'>[]): ResumoNps {
  const notas = avaliacoes.map((a) => a.nps).filter((n): n is number => typeof n === 'number' && n >= 0 && n <= 10);
  const promotores = notas.filter((n) => n >= 9).length;
  const detratores = notas.filter((n) => n <= 6).length;
  const neutros = notas.length - promotores - detratores;
  return {
    respostas: notas.length,
    promotores,
    neutros,
    detratores,
    nps: notas.length ? Math.round(((promotores - detratores) / notas.length) * 100) : null,
  };
}

export interface ResumoCes {
  respostas: number;
  /** Média 1–5; null sem respostas. */
  media: number | null;
  /** % que achou fácil (4 ou 5). */
  percentualFacil: number | null;
}

export function calcularCes(avaliacoes: Pick<AvaliacaoExtra, 'ces'>[]): ResumoCes {
  const notas = avaliacoes.map((a) => a.ces).filter((n): n is number => typeof n === 'number' && n >= 1 && n <= 5);
  return {
    respostas: notas.length,
    media: notas.length ? Math.round((notas.reduce((s, n) => s + n, 0) / notas.length) * 10) / 10 : null,
    percentualFacil: notas.length
      ? Math.round((notas.filter((n) => n >= 4).length / notas.length) * 100)
      : null,
  };
}

/** Motivos de nota baixa (vazio = nota boa). É o gatilho do fechamento de loop. */
export function motivosNotaBaixa(notas: {
  csat?: number | null;
  nps?: number | null;
  ces?: number | null;
}): string[] {
  const motivos: string[] = [];
  if (typeof notas.csat === 'number' && notas.csat <= 2) motivos.push(`satisfação ${notas.csat} de 5`);
  if (typeof notas.nps === 'number' && notas.nps <= 6) motivos.push(`NPS ${notas.nps} de 10`);
  if (typeof notas.ces === 'number' && notas.ces <= 2) motivos.push(`esforço ${notas.ces} de 5 (muito difícil)`);
  return motivos;
}

/** Sinal de sentimento do texto (palavras), para exibir como sinal, não fato. */
export function sentimentoDoTexto(texto: string): Sentimento {
  if (!texto.trim()) return 'neutro';
  return triar({ titulo: texto }).sentimento;
}

/**
 * Nota baixa cria tarefa de fechamento de loop para o responsável, com prazo
 * de 2 dias. Se já há tarefa aberta do chamado, não duplica.
 */
export function tarefaLoopSeNotaBaixa(
  chamado: Pick<Chamado, 'id' | 'codigo' | 'tecnico' | 'satisfacao'>,
  avaliacao: Pick<AvaliacaoExtra, 'nps' | 'ces'>,
  existentes: TarefaLoop[],
  agora: Date = new Date(),
): TarefaLoop | null {
  const motivos = motivosNotaBaixa({ csat: chamado.satisfacao, nps: avaliacao.nps, ces: avaliacao.ces });
  if (!motivos.length) return null;
  if (existentes.some((t) => t.codigo === chamado.codigo && t.estado === 'aberta')) return null;
  return {
    id: `loop-${chamado.codigo.toLowerCase()}-${agora.getTime().toString(36)}`,
    chamadoId: chamado.id,
    codigo: chamado.codigo,
    responsavel: chamado.tecnico ?? 'Equipe de suporte',
    prazoEm: new Date(agora.getTime() + 2 * DIA).toISOString(),
    motivo: motivos.join(' · '),
    estado: 'aberta',
    criadaEm: agora.toISOString(),
    concluidaEm: null,
  };
}

/**
 * Registra a nota baixa na lista de tarefas de loop: cria a tarefa se não
 * existe e, se já existe uma aberta do chamado (ex.: CSAT baixo veio antes
 * do NPS), soma os motivos novos em vez de descartá-los — o responsável
 * precisa ver o quadro inteiro, não só a primeira nota.
 */
export function registrarTarefaLoop(
  tarefas: TarefaLoop[],
  chamado: Pick<Chamado, 'id' | 'codigo' | 'tecnico' | 'satisfacao'>,
  avaliacao: Pick<AvaliacaoExtra, 'nps' | 'ces'>,
  agora: Date = new Date(),
): TarefaLoop[] {
  const motivos = motivosNotaBaixa({ csat: chamado.satisfacao, nps: avaliacao.nps, ces: avaliacao.ces });
  if (!motivos.length) return tarefas;
  const aberta = tarefas.find((t) => t.codigo === chamado.codigo && t.estado === 'aberta');
  if (!aberta) {
    const nova = tarefaLoopSeNotaBaixa(chamado, avaliacao, tarefas, agora);
    return nova ? [...tarefas, nova] : tarefas;
  }
  const partes = aberta.motivo.split(' · ').filter(Boolean);
  const novas = motivos.filter((m) => !partes.includes(m));
  if (!novas.length) return tarefas;
  return tarefas.map((t) => (t.id === aberta.id ? { ...t, motivo: [...partes, ...novas].join(' · ') } : t));
}

export function tarefaLoopVencida(t: TarefaLoop, agora: Date = new Date()): boolean {
  return t.estado === 'aberta' && new Date(t.prazoEm).getTime() < agora.getTime();
}

// ---------------------------------------------------------------------------
// AutoQA local por regras explicáveis (não é IA)
// ---------------------------------------------------------------------------

export const ROTULO_AUTOQA = 'Avaliação automática por regras (AutoQA local)';
export const METODO_AUTOQA =
  'Pontuação por regras visíveis sobre a conversa: tempo da primeira resposta, clareza das respostas, resolução e tom. Nota interna que vaza para a resposta pública zera a nota. Não é IA nem avaliação humana — é um sinal para revisar, não um veredito.';

/** Frases que denunciam nota interna vazando na resposta pública. */
export const MARCAS_VAZAMENTO = [
  'nota interna',
  'não contar ao cliente',
  'nao contar ao cliente',
  'não fala pro cliente',
  'nao fala pro cliente',
  'internamente',
  'só entre nós',
  'so entre nos',
  'cliente chato',
  'usuário burro',
  'usuario burro',
];

const PALAVRAS_CORDIAIS = ['obrigado', 'por favor', 'desculpe', 'sinto muito', 'posso ajudar', 'fico à disposição', 'fico a disposicao', 'bom dia', 'boa tarde'];
const PALAVRAS_RISPISDAS = ['como já disse', 'como ja disse', 'já falei', 'ja falei', 'é óbvio', 'e obvio', 'presta atenção', 'presta atencao', 'não é minha culpa', 'nao e minha culpa'];
const JARGOES = ['flushdns', 'gpo', 'ou do ad', 'kerberos', 'dhcp lease', 'spooler', 'registry', 'regedit', 'powershell -'];

export interface CriterioAutoQa {
  id: 'primeira-resposta' | 'clareza' | 'resolucao' | 'tom' | 'vazamento';
  rotulo: string;
  pontos: number;
  maximo: number;
  explicacao: string;
}

export interface ResultadoAutoQa {
  /** 0–100. Vazamento de nota interna = 0. */
  nota: number;
  criterios: CriterioAutoQa[];
  vazamento: boolean;
}

export function autoQa(chamado: Chamado): ResultadoAutoQa {
  const publicasTecnico = chamado.comentarios.filter(
    (c) => c.papel === 'tecnico' && !c.interna && !c.automatico,
  );
  const textoPublico = publicasTecnico.map((c) => c.texto.toLowerCase()).join('\n');
  const marca = MARCAS_VAZAMENTO.find((m) => textoPublico.includes(m));
  const vazamento = Boolean(marca);

  // Primeira resposta (25): dentro da meta da prioridade = cheio.
  const meta = META_PRIMEIRA_RESPOSTA_HORAS[chamado.prioridade];
  const primeira = publicasTecnico[0];
  let pontosPrimeira = 0;
  let explicaPrimeira = 'Ainda sem resposta pública do técnico.';
  if (primeira) {
    const horas = Math.max(0, (new Date(primeira.criadoEm).getTime() - new Date(chamado.criadoEm).getTime()) / 3_600_000);
    pontosPrimeira = horas <= meta ? 25 : horas <= meta * 2 ? 15 : horas <= meta * 4 ? 8 : 3;
    explicaPrimeira = `Primeira resposta em ${horas < 1 ? `${Math.round(horas * 60)} min` : `${Math.round(horas * 10) / 10} h`} (meta: ${meta < 1 ? `${meta * 60} min` : `${meta} h`}).`;
  }

  // Clareza (25): resposta com tamanho útil, passos/parágrafos, sem jargão cru.
  let pontosClareza = 0;
  let explicaClareza = 'Sem resposta pública para avaliar a clareza.';
  if (publicasTecnico.length) {
    const textos = publicasTecnico.map((c) => c.texto);
    const maior = Math.max(...textos.map((t) => t.trim().length));
    const temPassos = textos.some((t) => /^\s*\d+[.)]/m.test(t) || t.includes('\n'));
    const jargoes = JARGOES.filter((j) => textoPublico.includes(j));
    pontosClareza = (maior >= 120 ? 12 : maior >= 50 ? 8 : 4) + (temPassos ? 8 : 3) + (jargoes.length ? 0 : 5);
    explicaClareza = `Resposta mais longa com ${maior} letras${temPassos ? ', com passos/parágrafos' : ', sem passos nem parágrafos'}${jargoes.length ? `; jargão sem explicar: ${jargoes.join(', ')}` : '; sem jargão cru'}.`;
  }

  // Resolução (30): resolvido/fechado, sem reabertura, satisfação quando há.
  const encerrado = chamado.status === 'resolvido' || chamado.status === 'fechado';
  let pontosResolucao = encerrado ? 18 : chamado.status === 'em_atendimento' ? 8 : 0;
  if (encerrado && chamado.reaberturas === 0) pontosResolucao += 6;
  if (typeof chamado.satisfacao === 'number') pontosResolucao += chamado.satisfacao >= 4 ? 6 : chamado.satisfacao === 3 ? 3 : 0;
  else if (encerrado) pontosResolucao += 3;
  pontosResolucao = Math.min(30, pontosResolucao);
  const explicaResolucao = encerrado
    ? `Chamado ${chamado.status === 'fechado' ? 'fechado' : 'resolvido'}${chamado.reaberturas ? `, reaberto ${chamado.reaberturas}x` : ', sem reabertura'}${typeof chamado.satisfacao === 'number' ? `, satisfação ${chamado.satisfacao} de 5` : ', sem avaliação ainda'}.`
    : 'Chamado ainda não resolvido.';

  // Tom (20): cordialidade presente, rispidez ausente.
  const cordiais = PALAVRAS_CORDIAIS.filter((p) => textoPublico.includes(p));
  const rispidas = PALAVRAS_RISPISDAS.filter((p) => textoPublico.includes(p));
  const pontosTom = publicasTecnico.length ? Math.max(0, 12 + (cordiais.length ? 8 : 0) - rispidas.length * 8) : 0;
  const explicaTom = publicasTecnico.length
    ? `${cordiais.length ? `Cordialidade detectada (“${cordiais[0]}”)` : 'Sem marca de cordialidade (obrigado, por favor, desculpe…)' }${rispidas.length ? `; rispidez detectada (“${rispidas[0]}”)` : ''}.`
    : 'Sem resposta pública para avaliar o tom.';

  const criterios: CriterioAutoQa[] = [
    { id: 'primeira-resposta', rotulo: 'Primeira resposta', pontos: pontosPrimeira, maximo: 25, explicacao: explicaPrimeira },
    { id: 'clareza', rotulo: 'Clareza', pontos: pontosClareza, maximo: 25, explicacao: explicaClareza },
    { id: 'resolucao', rotulo: 'Resolução', pontos: pontosResolucao, maximo: 30, explicacao: explicaResolucao },
    { id: 'tom', rotulo: 'Tom', pontos: pontosTom, maximo: 20, explicacao: explicaTom },
    {
      id: 'vazamento',
      rotulo: 'Nota interna na resposta pública',
      pontos: vazamento ? 0 : 0,
      maximo: 0,
      explicacao: vazamento
        ? `Vazamento detectado (“${marca}” na resposta que o solicitante vê) — a nota zera.`
        : 'Nenhuma marca de nota interna na resposta pública.',
    },
  ];
  const nota = vazamento ? 0 : criterios.reduce((s, c) => s + c.pontos, 0);
  return { nota, criterios, vazamento };
}

export interface ResumoAutoQa {
  avaliados: number;
  media: number | null;
  vazamentos: number;
  piores: { chamado: Chamado; resultado: ResultadoAutoQa }[];
}

/** Média e piores conversas (só chamados com resposta pública do técnico). */
export function resumoAutoQa(chamados: Chamado[], limitePiores = 5): ResumoAutoQa {
  const avaliados = chamados
    .filter((c) => !c.mescladoEmId && c.comentarios.some((x) => x.papel === 'tecnico' && !x.interna && !x.automatico))
    .map((chamado) => ({ chamado, resultado: autoQa(chamado) }));
  return {
    avaliados: avaliados.length,
    media: avaliados.length
      ? Math.round(avaliados.reduce((s, a) => s + a.resultado.nota, 0) / avaliados.length)
      : null,
    vazamentos: avaliados.filter((a) => a.resultado.vazamento).length,
    piores: [...avaliados].sort((a, b) => a.resultado.nota - b.resultado.nota).slice(0, limitePiores),
  };
}

// ---------------------------------------------------------------------------
// Voz do cliente / tendências
// ---------------------------------------------------------------------------

const PARADAS = new Set(
  'para com sem que não nao uma uns umas dos das pelo pela pelos pelas esse essa isso este esta aqui ali meu minha seu sua quando onde porque muito mais menos já ja foi ser ter está esta estão estao hoje ontem agora depois antes sobre entre também tambem só so ao aos à às do da de em no na nos nas os as o a e ou mas se por favor obrigado preciso queria gostaria'.split(' '),
);

export interface TemaEmAlta {
  rotulo: string;
  tipo: 'categoria' | 'tag' | 'palavra';
  /** Chamados no período atual. */
  atual: number;
  /** Chamados no período anterior de mesmo tamanho. */
  anterior: number;
  /** Variação % (null quando não havia base). */
  variacao: number | null;
}

export interface VozDoCliente {
  dias: number;
  temas: TemaEmAlta[];
  /** Categoria/tag/palavra com pico (crescimento forte com volume mínimo). */
  pico: TemaEmAlta | null;
  /** Chamados do período com sinal negativo ou nota baixa. */
  reclamacoes: number;
  /** Chamados do período que falam de defeito/erro. */
  defeitos: number;
  totalPeriodo: number;
}

const MARCAS_DEFEITO = ['erro', 'falha', 'quebrou', 'não funciona', 'nao funciona', 'parou de funcionar', 'travando', 'caiu', 'fora do ar'];

function palavrasDoChamado(c: Chamado): string[] {
  return [
    ...new Set(
      normalizarTermoBusca(`${c.titulo} ${c.descricao}`)
        .split(/[^a-z0-9]+/)
        .filter((p) => p.length >= 4 && !PARADAS.has(p)),
    ),
  ];
}

/**
 * Temas em alta por categoria, tag e palavra: período atual × anterior.
 * Contagem simples e explicável — sem modelo externo.
 */
export function vozDoCliente(
  chamados: Chamado[],
  avaliacoes: AvaliacaoExtra[],
  agora: Date = new Date(),
  dias = 30,
): VozDoCliente {
  const corteAtual = agora.getTime() - dias * DIA;
  const corteAnterior = agora.getTime() - dias * 2 * DIA;
  const validos = chamados.filter((c) => !c.mescladoEmId);
  const noAtual = (c: Chamado) => new Date(c.criadoEm).getTime() >= corteAtual;
  const noAnterior = (c: Chamado) => {
    const t = new Date(c.criadoEm).getTime();
    return t >= corteAnterior && t < corteAtual;
  };

  const contar = (lista: Chamado[], chaves: (c: Chamado) => string[]) => {
    const mapa = new Map<string, number>();
    for (const c of lista) for (const k of chaves(c)) mapa.set(k, (mapa.get(k) ?? 0) + 1);
    return mapa;
  };
  const atuais = validos.filter(noAtual);
  const anteriores = validos.filter(noAnterior);

  const temas: TemaEmAlta[] = [];
  const montar = (tipo: TemaEmAlta['tipo'], chaves: (c: Chamado) => string[], minimo: number) => {
    const a = contar(atuais, chaves);
    const b = contar(anteriores, chaves);
    for (const [rotulo, atual] of a) {
      if (atual < minimo) continue;
      const anterior = b.get(rotulo) ?? 0;
      temas.push({
        rotulo,
        tipo,
        atual,
        anterior,
        variacao: anterior ? Math.round(((atual - anterior) / anterior) * 100) : null,
      });
    }
  };
  montar('categoria', (c) => [c.categoria], 2);
  montar('tag', (c) => c.tags ?? [], 2);
  montar('palavra', palavrasDoChamado, 3);
  temas.sort(
    (x, y) =>
      (y.variacao ?? 999) - (x.variacao ?? 999) || y.atual - x.atual,
  );

  const pico =
    temas.find((t) => t.atual >= 4 && (t.variacao === null || t.variacao >= 50)) ?? null;

  const codigosNotaBaixa = new Set(
    avaliacoes
      .filter((a) => motivosNotaBaixa({ nps: a.nps, ces: a.ces }).length > 0)
      .map((a) => a.codigo),
  );
  const reclamacoes = atuais.filter(
    (c) =>
      c.triagem?.sentimento === 'negativo' ||
      (typeof c.satisfacao === 'number' && c.satisfacao <= 2) ||
      codigosNotaBaixa.has(c.codigo),
  ).length;
  const defeitos = atuais.filter((c) => {
    const texto = `${c.titulo} ${c.descricao}`.toLowerCase();
    return MARCAS_DEFEITO.some((m) => texto.includes(m));
  }).length;

  return { dias, temas: temas.slice(0, 12), pico, reclamacoes, defeitos, totalPeriodo: atuais.length };
}

/** Avaliações recortadas pela empresa (multi-empresa); 'todas' = sem recorte. */
export function avaliacoesDaEmpresa(
  avaliacoes: AvaliacaoExtra[],
  empresaId: string | 'todas',
): AvaliacaoExtra[] {
  return empresaId === 'todas' ? avaliacoes : avaliacoes.filter((a) => a.empresaId === empresaId);
}

export { empresaIdDoChamado };
