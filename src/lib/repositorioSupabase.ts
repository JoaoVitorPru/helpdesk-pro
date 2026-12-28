import type { RealtimeChannel } from '@supabase/supabase-js';
import { ARTIGOS } from './artigos';
import {
  CATEGORIAS,
  classificarAnexo,
  normalizarChamado,
  tipoDoAnexo,
  type Anexo,
  type Artigo,
  type CampoPreenchido,
  type Categoria,
  type Chamado,
  type OrigemChamado,
  type Prioridade,
  type RegistroTriagem,
  type Status,
} from './domain';
import { eventoAbertura, type NovoChamadoDados, type Repositorio, type Tecnico } from './repositorio';
import { comTimeout, supabase } from './supabase';
import { tentarDeNovoSeRede } from './erros';
import { textoDeCampo } from './texto';
import { comprimirImagem } from './imagem';
import { dataUrlParaBlob } from './perfil';
import { lerPdfOuLogValidado, nomeSeguroAnexo } from './arquivo';
import {
  ConflitoEdicaoError,
  MENSAGEM_SEM_PERMISSAO_UPDATE,
  chaveOperacao,
  comAviso,
  criarReservaIds,
  decidirUpdateSemLinha,
  ehPkDuplicada,
  montarAviso,
  avisarTeto,
  paginarAteOFim,
  paginarComTeto,
  passoAuxiliar,
  textoTetoPessoas,
  uuidDeterministico,
  type ListagemLimitada,
} from './integridade';

export { comTimeout } from './supabase';

/** Artigos do banco não são confiáveis: valida tipos/tetos, descarta linha inválida. */
export function validarArtigosBanco(data: unknown): Artigo[] {
  if (!Array.isArray(data)) return [];
  const artigos: Artigo[] = [];
  for (const bruto of data.slice(0, 500)) {
    if (!bruto || typeof bruto !== 'object') continue;
    const a = bruto as Record<string, unknown>;
    if (typeof a.id !== 'string' || typeof a.titulo !== 'string' || typeof a.conteudo !== 'string') continue;
    artigos.push({
      id: textoDeCampo(a.id, 100),
      titulo: textoDeCampo(a.titulo, 200),
      categoria: CATEGORIAS.includes(a.categoria as Categoria) ? (a.categoria as Categoria) : 'Outro',
      conteudo: textoDeCampo(a.conteudo, 200_000),
      palavrasChave: Array.isArray(a.palavras_chave)
        ? a.palavras_chave.filter((x): x is string => typeof x === 'string').slice(0, 50).map((x) => textoDeCampo(x, 100))
        : [],
    });
  }
  return artigos;
}

/** jsonb do banco não é confiável: valida forma/tetos antes de mapear. */
export function validarCamposServicoJson(valor: unknown): CampoPreenchido[] {
  if (!Array.isArray(valor)) return [];
  return valor.slice(0, 50).flatMap((x) => {
    const o = x as { rotulo?: unknown; valor?: unknown };
    return typeof o?.rotulo === 'string' && typeof o?.valor === 'string'
      ? [{ rotulo: o.rotulo.slice(0, 200), valor: o.valor.slice(0, 2000) }] : [];
  });
}
export function validarTriagemJson(valor: unknown): RegistroTriagem | null {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return null;
  const o = valor as Record<string, unknown>;
  const cats = CATEGORIAS as readonly string[];
  if (!cats.includes(String(o.categoria)) || !['baixa','media','alta','critica'].includes(String(o.prioridade)) ||
      !['negativo','neutro','positivo'].includes(String(o.sentimento)) || !['alta','normal','baixa'].includes(String(o.urgencia)))
    return null;
  return {
    categoria: o.categoria as RegistroTriagem['categoria'],
    prioridade: o.prioridade as RegistroTriagem['prioridade'],
    sentimento: o.sentimento as RegistroTriagem['sentimento'],
    urgencia: o.urgencia as RegistroTriagem['urgencia'],
    motivos: Array.isArray(o.motivos) ? o.motivos.filter((m): m is string => typeof m === 'string').slice(0, 20).map((m) => m.slice(0, 300)) : [],
    categoriaAceita: o.categoriaAceita === true,
    prioridadeAceita: o.prioridadeAceita === true,
  };
}

interface LinhaAnexo {
  id: string;
  nome: string;
  url: string;
  comentario_id: string | null;
}

interface LinhaChamado {
  id: string;
  codigo: string;
  titulo: string;
  descricao: string;
  categoria: Categoria;
  prioridade: Prioridade;
  status: Status;
  departamento: string;
  criado_em: string;
  atualizado_em: string;
  resolvido_em: string | null;
  reaberturas: number;
  resolucoes: number;
  satisfacao: number | null;
  solicitante_id?: string | null;
  tecnico_id?: string | null;
  solicitante: { nome: string } | null;
  tecnico: { nome: string } | null;
  // Colunas opcionais de supabase/v4.sql (ausentes em projetos que não rodaram o script).
  origem?: OrigemChamado | null;
  email_remetente?: string | null;
  servico_id?: string | null;
  servico_nome?: string | null;
  campos_servico?: CampoPreenchido[] | null;
  sla_horas?: number | null;
  ativo_id?: string | null;
  triagem?: RegistroTriagem | null;
  // Coluna opcional de supabase/v6.sql (multi-empresa).
  empresa_id?: string | null;
  // Colunas opcionais de supabase/v10.sql (onda 1: pai/filho, merge, CC).
  pai_id?: string | null;
  mesclado_em_id?: string | null;
  seguidores?: string[] | null;
  // Colunas opcionais de supabase/v11.sql (onda 2: pausa de SLA, tags, campos).
  pausas_sla?: { inicio: string; fim: string | null }[] | null;
  tags?: string[] | null;
  campos_personalizados?: Record<string, string> | null;
  comentarios: {
    id: string;
    texto: string;
    criado_em: string;
    canal?: 'portal' | 'email' | null;
    automatico?: boolean | null;
    interna?: boolean | null;
    mencoes?: string[] | null;
    autor: { nome: string; papel: 'tecnico' | 'solicitante' } | null;
    anexos: LinhaAnexo[] | null;
  }[];
  historico: { id: string; descricao: string; criado_em: string; autor_id?: string | null }[];
  anexos: LinhaAnexo[];
}

function selectChamado(estendido: boolean, fila = false): string {
  const extrasComentario = `${estendido ? ', canal, automatico' : ''}${fila ? ', interna, mencoes' : ''}`;
  return `
  *,
  solicitante:perfis!chamados_solicitante_id_fkey(nome),
  tecnico:perfis!chamados_tecnico_id_fkey(nome),
  comentarios(id, texto, criado_em${extrasComentario}, autor:perfis!comentarios_autor_id_fkey(nome, papel), anexos(id, nome, url, comentario_id)),
  historico(id, descricao, criado_em${fila ? ', autor_id' : ''}),
  anexos(id, nome, url, comentario_id)
`;
}

/** Sem as colunas de v4.sql, o formulário do catálogo vai no próprio texto do chamado. */
function descricaoCompleta(dados: NovoChamadoDados, quem: string): string {
  const partes = [dados.descricao];
  if (dados.origem === 'email') partes.unshift(`Recebido por e-mail de ${quem}${dados.emailRemetente ? ` <${dados.emailRemetente}>` : ''}.`);
  return partes.join('\n\n');
}

/**
 * Bucket de anexos é privado (auditoria 23/12/2026): o banco guarda o
 * CAMINHO no storage e a tela recebe URL assinada temporária. Linhas antigas
 * guardavam a URL pública — o caminho é extraído dela.
 */
export function caminhoDoAnexo(url: string): string | null {
  const marcador = '/storage/v1/object/';
  const i = url.indexOf(marcador);
  if (i >= 0) {
    const resto = url.slice(i + marcador.length).split('?')[0];
    const partes = resto.split('/');
    // public/anexos/<caminho> ou sign/anexos/<caminho>
    return partes.length >= 3 && partes[1] === 'anexos' ? partes.slice(2).join('/') : null;
  }
  // Caminho válido é só `<uid>/<arquivo>` — sem traversal, esquema ou barra inicial.
  return /^[\w-]+\/[\w.\- ]+$/.test(url) && !url.includes('..') ? url : null;
}

function mapear(l: LinhaChamado, assinadas: Map<string, string> = new Map()): Chamado {
  const paraAnexo = (a: LinhaAnexo): Anexo => {
    const caminho = caminhoDoAnexo(a.url);
    const nome = textoDeCampo(a.nome ?? 'arquivo', 255);
    // O banco guarda só nome+caminho: o tipo vem da extensão (dado antigo
    // .jpg continua imagem) e o tamanho não é inventado na leitura.
    return { id: a.id, nome, url: (caminho && assinadas.get(caminho)) || a.url, tipo: tipoDoAnexo({ nome, url: caminho ?? a.url }) };
  };
  return normalizarChamado({
    id: l.id,
    codigo: l.codigo,
    titulo: textoDeCampo(l.titulo ?? '', 200),
    descricao: textoDeCampo(l.descricao ?? '', 20_000),
    categoria: l.categoria,
    prioridade: l.prioridade,
    status: l.status,
    solicitante: textoDeCampo(l.solicitante?.nome ?? 'Usuário removido', 120),
    solicitanteId: l.solicitante_id ?? null,
    departamento: textoDeCampo(l.departamento ?? '', 200),
    tecnico: l.tecnico?.nome ? textoDeCampo(l.tecnico.nome, 120) : null,
    tecnicoId: l.tecnico_id ?? null,
    criadoEm: l.criado_em,
    atualizadoEm: l.atualizado_em,
    resolvidoEm: l.resolvido_em,
    reaberturas: l.reaberturas,
    resolucoes: l.resolucoes,
    satisfacao: l.satisfacao,
    origem: l.origem ?? 'portal',
    emailRemetente: l.email_remetente ?? null,
    servicoId: l.servico_id ?? null,
    servicoNome: l.servico_nome ?? null,
    camposServico: validarCamposServicoJson(l.campos_servico),
    slaHoras: l.sla_horas ?? null,
    ativoId: l.ativo_id ?? null,
    triagem: validarTriagemJson(l.triagem),
    empresaId: l.empresa_id ?? null,
    paiId: l.pai_id ?? null,
    mescladoEmId: l.mesclado_em_id ?? null,
    seguidores: Array.isArray(l.seguidores) ? l.seguidores.filter((x) => typeof x === 'string').slice(0, 50) : [],
    pausasSla: Array.isArray(l.pausas_sla) ? l.pausas_sla.slice(-100) : [],
    tags: Array.isArray(l.tags) ? l.tags.filter((x) => typeof x === 'string').slice(0, 20) : [],
    camposPersonalizados:
      l.campos_personalizados && typeof l.campos_personalizados === 'object' && !Array.isArray(l.campos_personalizados)
        ? l.campos_personalizados
        : {},
    anexos: (l.anexos ?? []).slice(0, 50).filter((a) => !a.comentario_id).map(paraAnexo),
    comentarios: [...(l.comentarios ?? [])].slice(-1_000)
      .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
      .map((c) => ({
        id: c.id,
        autor: textoDeCampo(c.autor?.nome ?? 'Usuário removido', 120),
        papel: c.autor?.papel ?? 'solicitante',
        texto: textoDeCampo(c.texto ?? '', 20_000),
        criadoEm: c.criado_em,
        anexos: (c.anexos ?? []).slice(0, 50).map(paraAnexo),
        ...(c.canal === 'email' ? { canal: 'email' as const } : {}),
        ...(c.automatico ? { automatico: true } : {}),
        ...(c.interna ? { interna: true } : {}),
        ...(Array.isArray(c.mencoes) && c.mencoes.length ? { mencoes: c.mencoes.filter((x) => typeof x === 'string').slice(0, 20) } : {}),
      })),
    historico: [...(l.historico ?? [])].slice(-2_000)
      .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
      // autor_id (gravado pelo servidor; existe desde a v8, pré-requisito da v10):
      // só lido com a v10 detectada. Sem ele, evento fica sem autor — não se inventa.
      .map((h) => ({ id: h.id, descricao: textoDeCampo(h.descricao ?? '', 2_000), criadoEm: h.criado_em, ...(h.autor_id ? { autorId: h.autor_id } : {}) })),
  });
}

function falhou(erro: { message: string; code?: string } | null, contexto: string): void {
  if (!erro) return;
  // Erro cru do PostgREST (tabela/coluna/constraint/policy) não vai à tela.
  const m = erro.message ?? '';
  if (/^Limite/i.test(m)) throw new Error(m); // quota do banco: mensagem já amigável
  if (erro.code === '42501' || /row-level security|permission denied/i.test(m))
    throw new Error(`${contexto}: sem permissão para esta operação.`);
  if (erro.code === '23505') throw new Error(`${contexto}: já existe um registro igual.`);
  // FK (23503) e check (23514) são defeito de dado, não de rede: nomear a
  // causa em português em vez do genérico "avise a TI" (28/12/2026: FK de
  // empresa fictícia da demo escondida atrás do genérico por duas rodadas).
  if (erro.code === '23503')
    throw new Error(`${contexto}: referência que não existe no servidor (empresa ou registro vinculado).`);
  if (erro.code === '23514')
    throw new Error(`${contexto}: algum valor está fora do permitido pelo servidor.`);
  if (erro.code === 'PGRST116') throw new Error(`${contexto}: registro não encontrado.`);
  throw new Error(`${contexto}. Tente de novo; se continuar, avise a TI.`);
}

export function criarRepositorioSupabase(): Repositorio {
  const cliente = supabase;
  if (!cliente) throw new Error('Supabase não configurado.');
  let tecnicos: Tecnico[] = [];
  let estendido: { em: number; valor: Promise<boolean> } | null = null;
  let multiEmpresa: { em: number; valor: Promise<boolean> } | null = null;
  let empresasReais: { em: number; valor: Promise<Set<string>> } | null = null;
  let filaV10: { em: number; valor: Promise<boolean> } | null = null;
  let onda2V11: { em: number; valor: Promise<boolean> } | null = null;
  const SONDA_VALIDADE_MS = 60_000; // erro transitório não rebaixa a sessão para sempre
  /** Última listagem parou no teto? (a tela mostra o aviso enquanto durar) */
  let ultimaListagem: ListagemLimitada | null = null;
  /** Id do cliente por tentativa: retry depois de timeout não duplica chamado/comentário. */
  const reservaChamados = criarReservaIds();
  const reservaComentarios = criarReservaIds();

  /** Detecta supabase/v6.sql (coluna empresa_id). Sem ela, nada quebra. */
  function temMultiEmpresa(): Promise<boolean> {
    if (!multiEmpresa || Date.now() - multiEmpresa.em > SONDA_VALIDADE_MS) {
      const valor = (async () => {
        try {
          const { error } = await comTimeout((signal) => cliente!.from('chamados').select('empresa_id').limit(1).abortSignal(signal), 10_000);
          return !error;
        } catch {
          return false;
        }
      })();
      multiEmpresa = { em: Date.now(), valor };
    }
    return multiEmpresa.valor;
  }

  /**
   * Empresa que pode ir ao banco real: só id que existe na tabela
   * `empresas`. Id fictício da demo ('emp-vetor', 'emp-propria'…) viola a
   * FK chamados_empresa_id_fkey e o insert inteiro morre (28/12/2026, conta
   * real do dono: toast genérico duas vezes). Mesmo critério do
   * empresaValida da sincronização v16. Sem leitura (tabela vazia, RLS,
   * rede), vai null: chamado sem empresa é válido, com empresa inventada
   * não grava nada.
   */
  async function empresaReal(id: string | null | undefined): Promise<string | null> {
    if (!id) return null;
    if (!empresasReais || Date.now() - empresasReais.em > SONDA_VALIDADE_MS) {
      const valor = (async () => {
        try {
          const { data, error } = await comTimeout(
            (signal) => cliente!.from('empresas').select('id').limit(1_000).abortSignal(signal), 10_000,
          );
          if (error || !Array.isArray(data)) return new Set<string>();
          return new Set(data.map((l) => (l as { id?: unknown }).id).filter((x): x is string => typeof x === 'string'));
        } catch {
          return new Set<string>();
        }
      })();
      empresasReais = { em: Date.now(), valor };
    }
    return (await empresasReais.valor).has(id) ? id : null;
  }

  /** Detecta supabase/v10.sql (onda 1). Sem ela, nota interna/merge/pai/CC são recusados com aviso — nunca viram dado público. */
  function temFilaV10(): Promise<boolean> {
    if (!filaV10 || Date.now() - filaV10.em > SONDA_VALIDADE_MS) {
      const valor = Promise.all([
        comTimeout((signal) => cliente!.from('chamados').select('pai_id, mesclado_em_id, seguidores').limit(1).abortSignal(signal), 10_000),
        comTimeout((signal) => cliente!.from('comentarios').select('interna, mencoes').limit(1).abortSignal(signal), 10_000),
      ]).then(([a, b]) => !a.error && !b.error).catch(() => false);
      filaV10 = { em: Date.now(), valor };
    }
    return filaV10.valor;
  }

  /** Detecta supabase/v11.sql (onda 2). Sem ela, aguardando/tags/campos são recusados com aviso. */
  function temOnda2V11(): Promise<boolean> {
    if (!onda2V11 || Date.now() - onda2V11.em > SONDA_VALIDADE_MS) {
      const valor = comTimeout(
        (signal) => cliente!.from('chamados').select('pausas_sla, tags, campos_personalizados').limit(1).abortSignal(signal),
        10_000,
      ).then((r) => !r.error).catch(() => false);
      onda2V11 = { em: Date.now(), valor };
    }
    return onda2V11.valor;
  }

  /**
   * Detecta se o projeto rodou supabase/v4.sql (colunas de serviço, ativo,
   * origem, triagem e canal). Sem elas, o app continua funcionando com o
   * esquema original — nada quebra no projeto já publicado.
   */
  function temRecursosEstendidos(): Promise<boolean> {
    if (!estendido || Date.now() - estendido.em > SONDA_VALIDADE_MS) {
      const valor = Promise.all([
        comTimeout((signal) => cliente!.from('chamados').select('origem, ativo_id, triagem').limit(1).abortSignal(signal), 10_000),
        comTimeout((signal) => cliente!.from('comentarios').select('canal, automatico').limit(1).abortSignal(signal), 10_000),
      ])
        .then(([a, b]) => !a.error && !b.error)
        .catch(() => false);
      estendido = { em: Date.now(), valor };
    }
    return estendido.valor;
  }

  /** Assina (1h) os caminhos de anexo de um lote de chamados. */
  async function assinarAnexos(linhas: LinhaChamado[]): Promise<Map<string, string>> {
    const caminhos = new Set<string>();
    for (const l of linhas) {
      for (const a of l.anexos ?? []) { const c = caminhoDoAnexo(a.url); if (c) caminhos.add(c); }
      for (const com of l.comentarios ?? [])
        for (const a of com.anexos ?? []) { const c = caminhoDoAnexo(a.url); if (c) caminhos.add(c); }
    }
    const mapa = new Map<string, string>();
    if (caminhos.size === 0) return mapa;
    // Em lotes de 100 com falha parcial tolerada: um anexo problemático
    // não derruba a listagem inteira.
    const lista = [...caminhos];
    for (let i = 0; i < lista.length; i += 100) {
      try {
        const { data } = await comTimeout(
          cliente!.storage.from('anexos').createSignedUrls(lista.slice(i, i + 100), 3600),
          20_000, 'Não foi possível assinar os anexos',
        );
        for (const item of data ?? [])
          if (item.signedUrl && item.path) mapa.set(item.path, item.signedUrl);
      } catch { /* lote sem assinatura: anexo vira placeholder, lista abre */ }
    }
    return mapa;
  }

  async function buscar(id: string): Promise<Chamado> {
    const sel = selectChamado(await temRecursosEstendidos(), await temFilaV10());
    const { data, error } = await comTimeout((signal) => cliente!.from('chamados').select(sel).eq('id', id).abortSignal(signal).single(), 20_000, 'Não foi possível carregar o chamado');
    falhou(error, 'Não foi possível carregar o chamado');
    const linha = data as unknown as LinhaChamado;
    return mapear(linha, await assinarAnexos([linha]));
  }

  async function carregarTecnicos(): Promise<Tecnico[]> {
    // Paginado até o fim (antes: limit(500) — o técnico 501 sumia da
    // atribuição e atualizarChamado recusava atribuir a ele).
    const { linhas, cortado } = await paginarAteOFim(async (de, ate) => {
      const { data, error } = await comTimeout((signal) => cliente!
        .from('perfis')
        .select('id, nome')
        .eq('papel', 'tecnico')
        .order('nome')
        .order('id')
        .range(de, ate)
        .abortSignal(signal), 15_000, 'Não foi possível carregar os técnicos');
      falhou(error, 'Não foi possível carregar os técnicos');
      return (data ?? []) as Tecnico[];
    });
    if (cortado) avisarTeto(textoTetoPessoas('técnicos'));
    tecnicos = linhas;
    return tecnicos;
  }

  return {
    modo: 'supabase',

    listarChamados: async () => {
      const sel = selectChamado(await temRecursosEstendidos(), await temFilaV10());
      // Paginado: o PostgREST corta em 1.000 linhas em silêncio sem range.
      // Ordem ÚNICA (criado_em + id): com empate de criado_em, offset sem
      // desempate podia pular ou repetir chamado entre páginas.
      // Teto (TETO_LISTAGEM): o app guarda tudo na memória da aba; passou
      // dele, `listagemLimitada()` informa e a tela avisa — nunca corta calado.
      const { linhas, limitada } = await paginarComTeto<LinhaChamado>({
        buscarPagina: async (de, ate) => {
          const { data, error } = await comTimeout(
            (signal) => cliente.from('chamados').select(sel)
              .order('criado_em', { ascending: false }).order('id', { ascending: false })
              .range(de, ate).abortSignal(signal),
            30_000, 'Não foi possível carregar os chamados',
          );
          falhou(error, 'Não foi possível carregar os chamados');
          return (data ?? []) as unknown as LinhaChamado[];
        },
        contarTotal: async () => {
          const { count, error } = await comTimeout(
            (signal) => cliente.from('chamados').select('id', { count: 'exact', head: true }).abortSignal(signal),
            20_000, 'Não foi possível contar os chamados',
          );
          return error || typeof count !== 'number' ? null : count;
        },
      });
      ultimaListagem = limitada;
      const assinadas = await assinarAnexos(linhas);
      return linhas.map((l) => mapear(l, assinadas));
    },

    listagemLimitada: () => ultimaListagem,

    listarTecnicos: carregarTecnicos,

    listarArtigos: async (): Promise<Artigo[]> => {
      const { data, error } = await comTimeout(
        (signal) => cliente.from('artigos').select('*').order('titulo').limit(500).abortSignal(signal),
        15_000, 'Não foi possível carregar a base de conhecimento',
      );
      const artigos = error ? [] : validarArtigosBanco(data);
      return artigos.length ? artigos : ARTIGOS; // tabela vazia/inválida: base embutida
    },

    criarChamado: async (dados, usuario) => {
      if (!usuario.id) throw new Error('Sessão inválida. Entre novamente.');
      const v4 = await temRecursosEstendidos();
      const v6 = await temMultiEmpresa();
      const v10 = await temFilaV10();
      if ((dados.paiId || dados.seguidores?.length) && !v10)
        throw new Error('Para chamado filho/CC na conta real, rode supabase/v10.sql no projeto. Nada foi criado.');
      // RLS: criação comum é sempre o próprio usuário (a policy exige
      // solicitante_id = auth.uid() e o trigger congela a coluna depois).
      // Conversão de e-mail/chat vai pela RPC criar_chamado_convertido
      // (v23): o chamado nasce na conta de quem pediu, se ela existir e
      // estiver ativa; sem conta (ou sem a v23 no banco), nasce no nome de
      // quem converteu e a tela avisa — nunca finge vínculo.
      const quem = dados.solicitante?.trim() || usuario.nome;
      // Empresa fictícia da demo nunca vai ao banco real (FK): só id que
      // existe na tabela empresas; o resto vira null (ver empresaReal).
      const empresaIdReal = v6 ? await empresaReal(dados.empresaId ?? usuario.empresaId) : null;
      // Id gerado aqui e reaproveitado se a pessoa tentar de novo o MESMO
      // pedido: timeout depois do commit + nova tentativa bate na PK em vez
      // de abrir um segundo chamado igual (a tabela aceita id do cliente; os
      // triggers de blindagem não mexem em id).
      const chaveReserva = chaveOperacao(
        'chamado', usuario.id, dados.titulo, dados.descricao, dados.categoria, dados.prioridade,
        dados.departamento, dados.origem ?? 'portal', dados.servicoId ?? null, dados.paiId ?? null,
        dados.anexos.map((a) => a.url),
      );
      const idCliente = reservaChamados.reservar(chaveReserva);
      // Dono confirmado pelo servidor na conversão (para o retorno montado
      // se a busca falhar); criação comum é sempre quem está logado.
      let donoId: string = usuario.id;
      let donoNome: string = usuario.nome;
      let codigoConfirmado: string | null = null;
      let convertido = false;
      if (dados.converterDe) {
        const { data, error: erroRpc } = await comTimeout((signal) => cliente
          .rpc('criar_chamado_convertido', {
            p_id: idCliente,
            p_origem: dados.converterDe,
            p_email: dados.emailRemetente ?? null,
            p_titulo: dados.titulo,
            p_descricao: dados.descricao,
            p_categoria: dados.categoria,
            p_prioridade: dados.prioridade,
            p_departamento: dados.departamento,
            p_empresa_id: empresaIdReal,
            p_triagem: dados.triagem ?? null,
            p_conversa_id: dados.conversaId ?? null,
          })
          .abortSignal(signal), 20_000, 'Não foi possível criar o chamado');
        if (!erroRpc) {
          const linha = (Array.isArray(data) ? data[0] : data) as
            | { chamado_codigo?: unknown; dono_id?: unknown; dono_nome?: unknown }
            | undefined;
          if (typeof linha?.dono_id === 'string') donoId = linha.dono_id;
          if (typeof linha?.dono_nome === 'string' && linha.dono_nome) donoNome = textoDeCampo(linha.dono_nome, 120);
          if (typeof linha?.chamado_codigo === 'string') codigoConfirmado = linha.chamado_codigo;
          convertido = true;
        } else if (!(erroRpc.code === 'PGRST202' || erroRpc.code === '42883' || /could not find the function/i.test(erroRpc.message ?? ''))) {
          // RPC existe e recusou (cargo/matriz): NÃO cai no insert comum,
          // que furaria a permissão retirada na matriz. Mensagem da RPC já
          // é em português e segura para a tela.
          const m = erroRpc.message ?? '';
          if (/^(Seu cargo|A permissão|Sessão inválida|Conversão inválida)/.test(m)) throw new Error(m);
          falhou(erroRpc, 'Não foi possível criar o chamado');
        }
        // RPC ausente (v23 não executada): segue para o insert comum abaixo,
        // que nasce no nome de quem converteu — a tela avisa pelo dono.
      }
      // Falha de rede no insert repete uma vez sozinha: o id reservado é o
      // mesmo, então se a primeira tentativa gravou e a resposta se perdeu,
      // a segunda bate na PK e conta como criada (ehPkDuplicada abaixo).
      const { error } = convertido ? { error: null } : await tentarDeNovoSeRede(() => comTimeout((signal) => cliente
        .from('chamados')
        .insert({
          id: idCliente,
          titulo: dados.titulo,
          descricao: v4 && dados.origem !== 'email' ? dados.descricao : descricaoCompleta(dados, quem),
          categoria: dados.categoria,
          prioridade: dados.prioridade,
          departamento: dados.departamento,
          solicitante_id: usuario.id,
          ...(v6 ? { empresa_id: empresaIdReal } : {}),
          ...(v10 ? { pai_id: dados.paiId ?? null, seguidores: dados.seguidores ?? [] } : {}),
          ...(v4
            ? {
                origem: dados.origem ?? 'portal',
                email_remetente: dados.emailRemetente ?? null,
                servico_id: dados.servicoId ?? null,
                servico_nome: dados.servicoNome ?? null,
                campos_servico: dados.camposServico ?? [],
                sla_horas: dados.slaHoras ?? null,
                ativo_id: dados.ativoId ?? null,
                triagem: dados.triagem ?? null,
              }
            : {}),
        })
        .abortSignal(signal), 20_000, 'Não foi possível criar o chamado'));
      // PK repetida = a tentativa anterior já tinha criado este chamado.
      if (error && !ehPkDuplicada(error, 'chamados')) falhou(error, 'Não foi possível criar o chamado');
      const id = idCliente;
      reservaChamados.concluir(chaveReserva);
      // Ponto de não-retorno: o chamado já existe. Falha daqui em diante
      // vira AVISO junto do chamado criado — nunca erro (retry duplicaria).
      // Ids determinísticos: gravar de novo bate na PK, não duplica.
      const falhas: string[] = [];
      const idAbertura = await uuidDeterministico(`abertura:${id}`);
      await passoAuxiliar(falhas, 'o registro de abertura no histórico não foi salvo', 'historico', () =>
        comTimeout((signal) => cliente.from('historico').insert({ id: idAbertura, chamado_id: id, descricao: eventoAbertura(dados, quem) }).abortSignal(signal), 15_000));
      if (dados.anexos.length > 0) {
        const linhasAnexos = await Promise.all(dados.anexos.slice(0, 50).map(async (a, i) => ({
          id: await uuidDeterministico(`anexo:${id}:${i}:${a.url}`), chamado_id: id, nome: a.nome, url: caminhoDoAnexo(a.url) ?? a.url,
        })));
        await passoAuxiliar(falhas, 'os arquivos anexados não foram salvos (anexe de novo num comentário)', 'anexos', () =>
          comTimeout((signal) => cliente.from('anexos').insert(linhasAnexos).abortSignal(signal), 15_000));
      }
      try {
        return comAviso(await buscar(id), montarAviso('Chamado criado', falhas));
      } catch {
        // O insert já confirmou: buscar falhar não é "criação falhou"
        // (retry da pessoa duplicaria). Devolve o chamado montado; a
        // próxima listagem/Realtime traz o código definitivo.
        const iso = new Date().toISOString();
        return comAviso(normalizarChamado({
          id, codigo: codigoConfirmado ?? 'CH-novo', titulo: textoDeCampo(dados.titulo, 200),
          descricao: textoDeCampo(dados.descricao, 20_000), categoria: dados.categoria,
          // Espelho do servidor: na conversão é o dono confirmado pela RPC
          // (quem pediu, se tinha conta); na criação comum, quem criou.
          prioridade: dados.prioridade, status: 'aberto', solicitante: donoNome,
          solicitanteId: donoId, departamento: textoDeCampo(dados.departamento, 200),
          tecnico: null, tecnicoId: null, criadoEm: iso, atualizadoEm: iso,
          resolvidoEm: null, reaberturas: 0, resolucoes: 0, satisfacao: null,
          comentarios: [], historico: [], anexos: dados.anexos,
          origem: dados.origem ?? 'portal', emailRemetente: dados.emailRemetente ?? null,
          servicoId: dados.servicoId ?? null, servicoNome: dados.servicoNome ?? null,
          camposServico: dados.camposServico ?? [], slaHoras: dados.slaHoras ?? null,
          ativoId: dados.ativoId ?? null, triagem: dados.triagem ?? null,
          empresaId: empresaIdReal,
          paiId: dados.paiId ?? null, mescladoEmId: null, seguidores: dados.seguidores ?? [],
        }), montarAviso('Chamado criado', [...falhas, 'o código definitivo aparece quando a lista recarregar']));
      }
    },

    atualizarChamado: async (novo, anterior) => {
      if (tecnicos.length === 0) await carregarTecnicos();
      // Atribuição por id; nome sem técnico cadastrado é erro, nunca null silencioso.
      let tecnicoId: string | null = null;
      if (novo.tecnico) {
        // Nome manda: tecnicoId velho de outro técnico não sobrevive à troca.
        tecnicoId = tecnicos.find((t) => t.nome === novo.tecnico)?.id ??
          (tecnicos.some((t) => t.id === novo.tecnicoId) ? novo.tecnicoId ?? null : null);
        if (!tecnicoId)
          throw new Error(`“${novo.tecnico}” não está cadastrado como técnico na conta real; atribuição não gravada.`);
      }
      const v4 = await temRecursosEstendidos();
      const v6 = await temMultiEmpresa();
      const v10 = await temFilaV10();
      const v11 = await temOnda2V11();
      const mudouOnda2 =
        novo.status === 'aguardando_solicitante' ||
        JSON.stringify(novo.pausasSla ?? []) !== JSON.stringify(anterior.pausasSla ?? []) ||
        JSON.stringify(novo.tags ?? []) !== JSON.stringify(anterior.tags ?? []) ||
        JSON.stringify(novo.camposPersonalizados ?? {}) !== JSON.stringify(anterior.camposPersonalizados ?? {});
      if (mudouOnda2 && !v11)
        throw new Error('Aguardando solicitante, tags e campos personalizados na conta real pedem supabase/v11.sql. Nada foi gravado.');
      const mudouFila =
        (novo.paiId ?? null) !== (anterior.paiId ?? null) ||
        (novo.mescladoEmId ?? null) !== (anterior.mescladoEmId ?? null) ||
        JSON.stringify(novo.seguidores ?? []) !== JSON.stringify(anterior.seguidores ?? []);
      if (mudouFila && !v10)
        throw new Error('Pai/filho, merge e seguidores/CC na conta real pedem supabase/v10.sql. Nada foi gravado.');
      // Comentários novos trazidos na atualização (ex.: notas do merge) só
      // entram no banco com a v10; sem ela o merge já foi recusado acima.
      const comentariosNovos = novo.comentarios.filter((cm) => !anterior.comentarios.some((a) => a.id === cm.id));
      // Mesma guarda da criação: empresa fictícia da demo não vai ao banco
      // real (FK) — vira null em vez de derrubar a atualização inteira.
      const empresaIdReal = v6 ? await empresaReal(novo.empresaId) : null;
      const { data: linhas, error } = await comTimeout((signal) => cliente
        .from('chamados')
        .update({
          titulo: novo.titulo,
          descricao: novo.descricao,
          departamento: novo.departamento,
          status: novo.status,
          prioridade: novo.prioridade,
          categoria: novo.categoria,
          ...(v4
            ? {
                ativo_id: novo.ativoId ?? null, triagem: novo.triagem ?? null,
                origem: novo.origem ?? 'portal', email_remetente: novo.emailRemetente ?? null,
                servico_id: novo.servicoId ?? null, servico_nome: novo.servicoNome ?? null,
                campos_servico: novo.camposServico ?? [], sla_horas: novo.slaHoras ?? null,
              }
            : {}),
          ...(v6 ? { empresa_id: empresaIdReal } : {}),
          ...(v10 ? { pai_id: novo.paiId ?? null, mesclado_em_id: novo.mescladoEmId ?? null, seguidores: novo.seguidores ?? [] } : {}),
          ...(v11 ? { pausas_sla: novo.pausasSla ?? [], tags: novo.tags ?? [], campos_personalizados: novo.camposPersonalizados ?? {} } : {}),
          tecnico_id: tecnicoId,
          atualizado_em: novo.atualizadoEm,
          resolvido_em: novo.resolvidoEm,
          reaberturas: novo.reaberturas,
          resolucoes: novo.resolucoes,
        })
        .eq('id', novo.id)
        // Trava otimista: só grava se o chamado ainda está na versão em que
        // esta edição se baseou (o trigger do servidor carimba atualizado_em
        // a cada UPDATE). Sem isso, a última gravação apagava a alheia.
        .eq('atualizado_em', anterior.atualizadoEm)
        .select('id, atualizado_em')
        .abortSignal(signal), 20_000, 'Não foi possível atualizar o chamado');
      falhou(error, 'Não foi possível atualizar o chamado');
      // 0 linhas = nada gravado (o histórico NÃO pode afirmar uma mudança
      // que não aconteceu). Relê para dizer o motivo certo: versão nova
      // (conflito) ou RLS/inexistente (sem permissão).
      if (!linhas || linhas.length === 0) {
        let releitura: { atualizado_em: string } | null;
        try {
          const r = await comTimeout(
            (signal) => cliente.from('chamados').select('atualizado_em').eq('id', novo.id).abortSignal(signal).maybeSingle(),
            15_000, 'Não foi possível conferir o chamado',
          );
          if (r.error) throw new Error('releitura');
          releitura = (r.data as { atualizado_em: string } | null) ?? null;
        } catch {
          throw new Error('Nada foi gravado e não deu para conferir o motivo agora. Recarregue o chamado e tente de novo.');
        }
        if (decidirUpdateSemLinha(releitura, anterior.atualizadoEm) === 'conflito') throw new ConflitoEdicaoError(novo.id);
        throw new Error(MENSAGEM_SEM_PERMISSAO_UPDATE);
      }
      // Ponto de não-retorno: o chamado já mudou no banco. Daqui em diante,
      // falha auxiliar vira AVISO junto do chamado salvo — erro convidaria a
      // repetir (e a repetição bateria na trava como conflito).
      const falhas: string[] = [];
      if (comentariosNovos.length > 0) {
        // Comentários novos trazidos na atualização: notas do merge (internas,
        // origem no texto [de CH-x]) e o aviso público do reflexo de problema
        // ITIL. Respeita `interna` de cada um — forçar interna escondia do
        // solicitante a explicação da resolução. Nota interna sem v10 não
        // vira pública: fica de fora com aviso (merge já é recusado sem v10).
        let uid: string | undefined;
        try { uid = (await cliente.auth.getUser()).data.user?.id; } catch { uid = undefined; }
        const descricaoFalha = 'os comentários novos desta alteração não foram gravados';
        const gravaveis = comentariosNovos.filter((cm) => v10 || !cm.interna);
        if (gravaveis.length < comentariosNovos.length)
          falhas.push('nota interna não gravada (pede supabase/v10.sql); ela não foi publicada');
        if (!uid) { if (gravaveis.length) falhas.push(descricaoFalha); }
        else if (gravaveis.length) {
          const notas = await Promise.all(gravaveis.slice(0, 100).map(async (cm) => ({
            id: await uuidDeterministico(`nota:${novo.id}:${cm.id}`),
            chamado_id: novo.id, autor_id: uid, texto: textoDeCampo(cm.texto, 20_000),
            ...(v4 ? { canal: cm.canal ?? 'portal', automatico: Boolean(cm.automatico) } : {}),
            ...(v10 ? { interna: Boolean(cm.interna), mencoes: cm.mencoes ?? [] } : {}),
          })));
          await passoAuxiliar(falhas, descricaoFalha, 'comentarios', () =>
            comTimeout((signal) => cliente.from('comentarios').insert(notas).abortSignal(signal), 15_000));
        }
      }
      const conhecidos = new Set(anterior.historico.map((h) => h.id));
      const novos = novo.historico.filter((h) => !conhecidos.has(h.id));
      if (novos.length > 0) {
        const linhasHist = await Promise.all(novos.slice(0, 50).map(async (h) => ({
          id: await uuidDeterministico(`historico:${novo.id}:${h.id}`),
          chamado_id: novo.id, descricao: textoDeCampo(h.descricao, 2_000),
        })));
        await passoAuxiliar(falhas, 'o histórico desta alteração não foi registrado', 'historico', () =>
          comTimeout((signal) => cliente.from('historico').insert(linhasHist).abortSignal(signal), 15_000));
      }
      try {
        return comAviso(await buscar(novo.id), montarAviso('Alteração salva', falhas));
      } catch {
        // Gravou, mas a releitura falhou: devolve o que foi gravado com a
        // versão do servidor; a próxima listagem/Realtime traz o resto.
        const versao = (linhas[0] as { atualizado_em?: string }).atualizado_em ?? novo.atualizadoEm;
        return comAviso(
          { ...novo, atualizadoEm: versao },
          montarAviso('Alteração salva', [...falhas, 'a tela pode mostrar dados antigos até recarregar']),
        );
      }
    },

    anonimizarChamado: async (chamado) => {
      // Anonimização de verdade no banco (comentários/histórico/anexos/
      // auditoria) é a RPC da v18; update comum não alcança essas tabelas
      // e fingir que anonimizou seria mentira LGPD (auditoria onda 3).
      const { data, error } = await comTimeout(
        (signal) => cliente.rpc('anonimizar_chamado', { p_chamado: chamado.id }).abortSignal(signal),
        30_000,
        'Não foi possível anonimizar o chamado',
      );
      if (error) {
        const msg = error.message ?? '';
        if (/anonimizar_chamado|function|schema cache/i.test(msg))
          throw new Error(
            'Anonimizar na conta real pede supabase/v18-auditoria-onda3.sql executado no projeto. Nada foi anonimizado.',
          );
        // Erro cru da RPC (constraint/policy/SQL) não vai à tela — mesmo
        // padrão de falhou(): mensagem genérica, detalhe fica no servidor.
        throw new Error('Não foi possível anonimizar o chamado. Tente de novo; se continuar, avise a TI.');
      }
      // A RPC devolve os caminhos dos anexos apagados da tabela; o arquivo
      // sai do Storage aqui (policy de exclusão é admin/sênior).
      const caminhos = Array.isArray(data)
        ? data.filter((x): x is string => typeof x === 'string')
        : [];
      if (caminhos.length) {
        const { error: erroStorage } = await comTimeout(
          cliente.storage.from('anexos').remove(caminhos),
          20_000,
          'Não foi possível apagar os anexos do chamado anonimizado',
        );
        if (erroStorage)
          throw new Error(
            'O chamado foi anonimizado no banco, mas os arquivos anexados não saíram do Storage. ' +
              'Apague-os manualmente no painel (bucket anexos) para completar a anonimização.',
          );
      }
      return buscar(chamado.id);
    },

    comentar: async (chamado, dados, usuario) => {
      if (!usuario.id) throw new Error('Sessão inválida. Entre novamente.');
      const v4 = await temRecursosEstendidos();
      const v10 = await temFilaV10();
      if (dados.interna && !v10)
        throw new Error('Nota interna na conta real pede supabase/v10.sql — ela NÃO foi enviada como comentário público.');
      const texto = textoDeCampo(dados.texto, 20_000);
      // Id do cliente, reaproveitado se a MESMA mensagem for reenviada depois
      // de falha/timeout: se a primeira tinha gravado, a PK acusa e conta
      // como enviada — não publica duas vezes.
      const chaveReserva = chaveOperacao(
        'comentario', chamado.id, usuario.id, texto, dados.canal ?? 'portal', Boolean(dados.automatico),
        Boolean(dados.interna), dados.anexos.map((a) => a.url),
      );
      const idComentario = reservaComentarios.reservar(chaveReserva);
      const { error } = await comTimeout((signal) => cliente
        .from('comentarios')
        .insert({
          id: idComentario,
          chamado_id: chamado.id,
          autor_id: usuario.id,
          texto,
          ...(v4
            ? { canal: dados.canal ?? 'portal', automatico: Boolean(dados.automatico) }
            : {}),
          ...(v10 ? { interna: Boolean(dados.interna), mencoes: dados.mencoes ?? [] } : {}),
        })
        .abortSignal(signal), 20_000, 'Não foi possível enviar o comentário');
      if (error && !ehPkDuplicada(error, 'comentarios')) falhou(error, 'Não foi possível enviar o comentário');
      reservaComentarios.concluir(chaveReserva);
      // Ponto de não-retorno: o comentário está publicado. Falha nos anexos
      // ou na releitura vira aviso — erro aqui fazia a pessoa reenviar e
      // duplicar o comentário.
      const falhas: string[] = [];
      const inicio = dados.interna ? 'Nota interna salva' : 'Comentário publicado';
      const anexosSalvos: Anexo[] = [];
      if (dados.anexos.length > 0) {
        const linhasAnexos = await Promise.all(dados.anexos.slice(0, 50).map(async (a, i) => ({
          id: await uuidDeterministico(`anexo:${idComentario}:${i}:${a.url}`),
          chamado_id: chamado.id, comentario_id: idComentario, nome: a.nome, url: caminhoDoAnexo(a.url) ?? a.url,
        })));
        const ok = await passoAuxiliar(falhas, 'os arquivos não foram salvos (envie de novo numa nova mensagem)', 'anexos', () =>
          comTimeout((signal) => cliente.from('anexos').insert(linhasAnexos).abortSignal(signal), 15_000));
        if (ok) anexosSalvos.push(...dados.anexos.slice(0, 50));
      }
      try {
        return comAviso(await buscar(chamado.id), montarAviso(inicio, falhas));
      } catch {
        // Publicado, mas a releitura falhou: mostra o comentário que foi
        // gravado; a próxima listagem/Realtime traz a versão do servidor.
        const comentario = {
          id: idComentario, autor: usuario.nome, papel: usuario.papel, texto,
          criadoEm: new Date().toISOString(), anexos: anexosSalvos,
          ...(dados.canal === 'email' ? { canal: 'email' as const } : {}),
          ...(dados.automatico ? { automatico: true } : {}),
          ...(dados.interna ? { interna: true } : {}),
          ...(dados.mencoes?.length ? { mencoes: dados.mencoes } : {}),
        };
        return comAviso(
          { ...chamado, comentarios: [...chamado.comentarios, comentario] },
          montarAviso(inicio, [...falhas, 'a tela pode mostrar dados antigos até recarregar']),
        );
      }
    },

    avaliar: async (chamado, nota) => {
      const { error } = await comTimeout((signal) => cliente.rpc('avaliar_chamado', { p_chamado: chamado.id, p_nota: nota }).abortSignal(signal), 15_000, 'Não foi possível registrar a avaliação');
      falhou(error, 'Não foi possível registrar a avaliação');
      return buscar(chamado.id);
    },

    enviarAnexo: async (arquivo, usuario) => {
      const classe = classificarAnexo(arquivo);
      if ('erro' in classe) throw new Error(classe.erro);
      let blob: Blob;
      let contentType: string;
      let nome: string;
      let tamanho: number;
      if (classe.tipo === 'imagem') {
        // Reencoda para JPEG como na demo: EXIF/GPS do original não sobe.
        const dataUrl = await comprimirImagem(arquivo);
        // Sem fetch(dataUrl): decodifica local (fetch podia rejeitar com
        // "Load failed" no Safari e derrubar o anexo sem rede envolvida).
        blob = dataUrlParaBlob(dataUrl);
        contentType = 'image/jpeg';
        nome = nomeSeguroAnexo(arquivo.name, 'imagem');
        tamanho = blob.size;
      } else {
        // PDF/log sobem como são, depois da conferência de conteúdo
        // (assinatura %PDF- / texto sem binário). O bucket privado já
        // aceita application/pdf e text/plain (supabase/v22) e serve por
        // URL assinada; o contentType é o nosso, nunca o declarado.
        const validado = await lerPdfOuLogValidado(arquivo);
        blob = new Blob([validado.bytes as BlobPart], { type: validado.mime });
        contentType = validado.mime;
        nome = nomeSeguroAnexo(arquivo.name, validado.tipo);
        tamanho = validado.bytes.length;
      }
      // Falha de rede no upload repete uma vez com nome novo (se a primeira
      // subiu e a resposta se perdeu, o arquivo órfão fica no bucket privado
      // sem linha apontando para ele — inofensivo; repetir no mesmo caminho
      // com upsert:false daria "já existe" e perderia o anexo).
      const caminho = await tentarDeNovoSeRede(async () => {
        const uuid = typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
        const destino = `${usuario.id ?? 'anonimo'}/${uuid}-${nome}`;
        const { error } = await comTimeout(
          cliente.storage.from('anexos').upload(destino, blob, { contentType, upsert: false }),
          60_000, 'Não foi possível enviar o arquivo',
        );
        falhou(error, 'Não foi possível enviar o arquivo');
        return destino;
      });
      // Assinar é só para exibir agora: se a rede falhar aqui, o arquivo já
      // subiu — devolve o caminho e a listagem assina depois (mapear).
      let url = caminho;
      try {
        const { data } = await comTimeout(cliente.storage.from('anexos').createSignedUrl(caminho, 3600), 15_000, 'Não foi possível assinar o arquivo');
        url = data?.signedUrl ?? caminho;
      } catch { /* caminho basta; a próxima listagem assina */ }
      return { id: `an-${Date.now()}`, nome, url, tipo: classe.tipo, tamanho };
    },

    recursosEstendidos: temRecursosEstendidos,

    assinar: (aoMudar) => {
      const pendentes = new Map<string, ReturnType<typeof setTimeout>>();
      const atualizar = (id: string | undefined, tipo: 'criado' | 'atualizado') => {
        if (!id) return;
        clearTimeout(pendentes.get(id));
        // Pequeno atraso agrupa várias mudanças seguidas (chamado + histórico + comentário).
        pendentes.set(
          id,
          setTimeout(() => {
            pendentes.delete(id);
            buscar(id)
              .then((chamado) => aoMudar({ tipo, chamado }))
              .catch(() => undefined);
          }, 350),
        );
      };
      const canal: RealtimeChannel = cliente
        .channel('helpdesk-tempo-real')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'chamados' }, (p) => {
          if (p.eventType === 'DELETE') aoMudar({ tipo: 'recarregar' });
          else atualizar((p.new as { id?: string }).id, p.eventType === 'INSERT' ? 'criado' : 'atualizado');
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'comentarios' }, (p) => {
          atualizar((p.new as { chamado_id?: string }).chamado_id, 'atualizado');
        })
        .subscribe((status) => {
          // Canal caiu/erro: recarrega a lista em vez de ficar velha em
          // silêncio até reload manual.
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED')
            aoMudar({ tipo: 'recarregar' });
        });
      const aoReconectar = () => aoMudar({ tipo: 'recarregar' });
      const aoVisivel = () => { if (document.visibilityState === 'visible') aoMudar({ tipo: 'recarregar' }); };
      window.addEventListener('online', aoReconectar);
      document.addEventListener('visibilitychange', aoVisivel);
      return () => {
        pendentes.forEach((t) => clearTimeout(t));
        window.removeEventListener('online', aoReconectar);
        document.removeEventListener('visibilitychange', aoVisivel);
        void cliente.removeChannel(canal);
      };
    },
  };
}
