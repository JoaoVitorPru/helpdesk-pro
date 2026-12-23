import type { RealtimeChannel } from '@supabase/supabase-js';
import { ARTIGOS } from './artigos';
import {
  CATEGORIAS,
  normalizarChamado,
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
import { supabase } from './supabase';
import { comprimirImagem } from './imagem';

/** Timeout das chamadas ao Supabase: lento vira erro com retry, não tela travada. */
export function comTimeout<T>(promessa: PromiseLike<T>, ms = 20_000, contexto = 'O servidor demorou demais'): Promise<T> {
  return Promise.race([
    Promise.resolve(promessa),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`${contexto}. Confira a conexão e tente de novo.`)), ms)),
  ]);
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
  comentarios: {
    id: string;
    texto: string;
    criado_em: string;
    canal?: 'portal' | 'email' | null;
    automatico?: boolean | null;
    autor: { nome: string; papel: 'tecnico' | 'solicitante' } | null;
    anexos: LinhaAnexo[] | null;
  }[];
  historico: { id: string; descricao: string; criado_em: string }[];
  anexos: LinhaAnexo[];
}

function selectChamado(estendido: boolean): string {
  const extrasComentario = estendido ? ', canal, automatico' : '';
  return `
  *,
  solicitante:perfis!chamados_solicitante_id_fkey(nome),
  tecnico:perfis!chamados_tecnico_id_fkey(nome),
  comentarios(id, texto, criado_em${extrasComentario}, autor:perfis!comentarios_autor_id_fkey(nome, papel), anexos(id, nome, url, comentario_id)),
  historico(id, descricao, criado_em),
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
    return { id: a.id, nome: a.nome, url: (caminho && assinadas.get(caminho)) || a.url };
  };
  return normalizarChamado({
    id: l.id,
    codigo: l.codigo,
    titulo: l.titulo,
    descricao: l.descricao,
    categoria: l.categoria,
    prioridade: l.prioridade,
    status: l.status,
    solicitante: l.solicitante?.nome ?? 'Usuário removido',
    solicitanteId: l.solicitante_id ?? null,
    departamento: l.departamento,
    tecnico: l.tecnico?.nome ?? null,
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
    anexos: (l.anexos ?? []).filter((a) => !a.comentario_id).map(paraAnexo),
    comentarios: [...(l.comentarios ?? [])]
      .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
      .map((c) => ({
        id: c.id,
        autor: c.autor?.nome ?? 'Usuário removido',
        papel: c.autor?.papel ?? 'solicitante',
        texto: c.texto,
        criadoEm: c.criado_em,
        anexos: (c.anexos ?? []).map(paraAnexo),
        ...(c.canal === 'email' ? { canal: 'email' as const } : {}),
        ...(c.automatico ? { automatico: true } : {}),
      })),
    historico: [...(l.historico ?? [])]
      .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
      .map((h) => ({ id: h.id, descricao: h.descricao, criadoEm: h.criado_em })),
  });
}

function falhou(erro: { message: string } | null, contexto: string): void {
  if (erro) throw new Error(`${contexto}: ${erro.message}`);
}

export function criarRepositorioSupabase(): Repositorio {
  const cliente = supabase;
  if (!cliente) throw new Error('Supabase não configurado.');
  let tecnicos: Tecnico[] = [];
  let estendido: { em: number; valor: Promise<boolean> } | null = null;
  let multiEmpresa: { em: number; valor: Promise<boolean> } | null = null;
  const SONDA_VALIDADE_MS = 60_000; // erro transitório não rebaixa a sessão para sempre

  /** Detecta supabase/v6.sql (coluna empresa_id). Sem ela, nada quebra. */
  function temMultiEmpresa(): Promise<boolean> {
    if (!multiEmpresa || Date.now() - multiEmpresa.em > SONDA_VALIDADE_MS) {
      const valor = (async () => {
        try {
          const { error } = await cliente!.from('chamados').select('empresa_id').limit(1);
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
   * Detecta se o projeto rodou supabase/v4.sql (colunas de serviço, ativo,
   * origem, triagem e canal). Sem elas, o app continua funcionando com o
   * esquema original — nada quebra no projeto já publicado.
   */
  function temRecursosEstendidos(): Promise<boolean> {
    if (!estendido || Date.now() - estendido.em > SONDA_VALIDADE_MS) {
      const valor = Promise.all([
        cliente!.from('chamados').select('origem, ativo_id, triagem').limit(1),
        cliente!.from('comentarios').select('canal, automatico').limit(1),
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
    const { data } = await cliente!.storage.from('anexos').createSignedUrls([...caminhos], 3600);
    for (const item of data ?? [])
      if (item.signedUrl && item.path) mapa.set(item.path, item.signedUrl);
    return mapa;
  }

  async function buscar(id: string): Promise<Chamado> {
    const sel = selectChamado(await temRecursosEstendidos());
    const { data, error } = await comTimeout(cliente!.from('chamados').select(sel).eq('id', id).single(), 20_000, 'Não foi possível carregar o chamado');
    falhou(error, 'Não foi possível carregar o chamado');
    const linha = data as unknown as LinhaChamado;
    return mapear(linha, await assinarAnexos([linha]));
  }

  async function carregarTecnicos(): Promise<Tecnico[]> {
    const { data, error } = await cliente!
      .from('perfis')
      .select('id, nome')
      .eq('papel', 'tecnico')
      .order('nome');
    falhou(error, 'Não foi possível carregar os técnicos');
    tecnicos = (data ?? []) as Tecnico[];
    return tecnicos;
  }

  return {
    modo: 'supabase',

    listarChamados: async () => {
      const sel = selectChamado(await temRecursosEstendidos());
      // Paginado: o PostgREST corta em 1.000 linhas em silêncio sem range.
      const linhas: LinhaChamado[] = [];
      const PAGINA = 500;
      for (let de = 0; ; de += PAGINA) {
        const { data, error } = await comTimeout(
          cliente.from('chamados').select(sel).order('criado_em', { ascending: false }).range(de, de + PAGINA - 1),
          30_000, 'Não foi possível carregar os chamados',
        );
        falhou(error, 'Não foi possível carregar os chamados');
        const lote = (data ?? []) as unknown as LinhaChamado[];
        linhas.push(...lote);
        if (lote.length < PAGINA) break;
      }
      const assinadas = await assinarAnexos(linhas);
      return linhas.map((l) => mapear(l, assinadas));
    },

    listarTecnicos: carregarTecnicos,

    listarArtigos: async (): Promise<Artigo[]> => {
      const { data, error } = await cliente.from('artigos').select('*').order('titulo');
      if (error || !data || data.length === 0) return ARTIGOS; // tabela vazia: usa a base embutida
      return data.map((a) => ({
        id: a.id as string,
        titulo: a.titulo as string,
        // Categoria fora do domínio (base antiga/editada à mão) cai em "Outro"
        // para não quebrar ícone, filtro e agrupamento da tela da base.
        categoria: CATEGORIAS.includes(a.categoria as Categoria)
          ? (a.categoria as Categoria)
          : 'Outro',
        conteudo: a.conteudo as string,
        palavrasChave: (a.palavras_chave ?? []) as string[],
      }));
    },

    criarChamado: async (dados, usuario) => {
      if (!usuario.id) throw new Error('Sessão inválida. Entre novamente.');
      const v4 = await temRecursosEstendidos();
      const v6 = await temMultiEmpresa();
      // RLS: quem cria é sempre o próprio usuário. Pedido em nome de outra pessoa (e-mail)
      // fica registrado no texto e no histórico.
      const quem = dados.solicitante?.trim() || usuario.nome;
      const { data, error } = await cliente
        .from('chamados')
        .insert({
          titulo: dados.titulo,
          descricao: v4 && dados.origem !== 'email' ? dados.descricao : descricaoCompleta(dados, quem),
          categoria: dados.categoria,
          prioridade: dados.prioridade,
          departamento: dados.departamento,
          solicitante_id: usuario.id,
          ...(v6 ? { empresa_id: dados.empresaId ?? usuario.empresaId ?? null } : {}),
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
        .select('id')
        .single();
      falhou(error, 'Não foi possível criar o chamado');
      const id = (data as { id: string }).id;
      // Pós-insert: o chamado já existe — falha aqui não vira "criação falhou"
      // (retry duplicaria). Registra o que der e devolve o chamado criado.
      try {
        await cliente.from('historico').insert({ chamado_id: id, descricao: eventoAbertura(dados, quem) });
        if (dados.anexos.length > 0)
          await cliente.from('anexos').insert(dados.anexos.map((a) => ({ chamado_id: id, nome: a.nome, url: caminhoDoAnexo(a.url) ?? a.url })));
      } catch { /* chamado criado vale mais que o registro auxiliar */ }
      return buscar(id);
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
      const { data: linhas, error } = await cliente
        .from('chamados')
        .update({
          titulo: novo.titulo,
          descricao: novo.descricao,
          departamento: novo.departamento,
          status: novo.status,
          prioridade: novo.prioridade,
          categoria: novo.categoria,
          ...((await temRecursosEstendidos())
            ? {
                ativo_id: novo.ativoId ?? null, triagem: novo.triagem ?? null,
                origem: novo.origem ?? 'portal', email_remetente: novo.emailRemetente ?? null,
                servico_id: novo.servicoId ?? null, servico_nome: novo.servicoNome ?? null,
                campos_servico: novo.camposServico ?? [], sla_horas: novo.slaHoras ?? null,
              }
            : {}),
          ...((await temMultiEmpresa()) ? { empresa_id: novo.empresaId ?? null } : {}),
          tecnico_id: tecnicoId,
          atualizado_em: novo.atualizadoEm,
          resolvido_em: novo.resolvidoEm,
          reaberturas: novo.reaberturas,
          resolucoes: novo.resolucoes,
        })
        .eq('id', novo.id)
        .select('id');
      falhou(error, 'Não foi possível atualizar o chamado');
      // RLS pode filtrar o UPDATE sem erro: 0 linhas = nada gravado, e o
      // histórico NÃO pode afirmar uma mudança que não aconteceu.
      if (!linhas || linhas.length === 0)
        throw new Error('Sem permissão para alterar este chamado (nenhuma linha foi gravada).');
      const conhecidos = new Set(anterior.historico.map((h) => h.id));
      const novos = novo.historico.filter((h) => !conhecidos.has(h.id));
      if (novos.length > 0) {
        const hist = await cliente
          .from('historico')
          .insert(novos.map((h) => ({ chamado_id: novo.id, descricao: h.descricao })));
        falhou(hist.error, 'Não foi possível registrar o histórico');
      }
      return buscar(novo.id);
    },

    comentar: async (chamado, dados, usuario) => {
      if (!usuario.id) throw new Error('Sessão inválida. Entre novamente.');
      const { data, error } = await cliente
        .from('comentarios')
        .insert({
          chamado_id: chamado.id,
          autor_id: usuario.id,
          texto: dados.texto,
          ...((await temRecursosEstendidos())
            ? { canal: dados.canal ?? 'portal', automatico: Boolean(dados.automatico) }
            : {}),
        })
        .select('id')
        .single();
      falhou(error, 'Não foi possível enviar o comentário');
      if (dados.anexos.length > 0) {
        const anexos = await cliente.from('anexos').insert(
          dados.anexos.map((a) => ({
            chamado_id: chamado.id,
            comentario_id: (data as { id: string }).id,
            nome: a.nome,
            url: caminhoDoAnexo(a.url) ?? a.url,
          })),
        );
        falhou(anexos.error, 'Não foi possível salvar os anexos');
      }
      return buscar(chamado.id);
    },

    avaliar: async (chamado, nota) => {
      const { error } = await cliente.rpc('avaliar_chamado', { p_chamado: chamado.id, p_nota: nota });
      falhou(error, 'Não foi possível registrar a avaliação');
      return buscar(chamado.id);
    },

    enviarAnexo: async (arquivo, usuario) => {
      // Reencoda para JPEG como na demo: EXIF/GPS do original não sobe.
      const dataUrl = await comprimirImagem(arquivo);
      const blob = await (await fetch(dataUrl)).blob();
      const seguro = arquivo.name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_').slice(-60) || 'imagem';
      const uuid = typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      const caminho = `${usuario.id ?? 'anonimo'}/${uuid}-${seguro}.jpg`;
      const { error } = await comTimeout(
        cliente.storage.from('anexos').upload(caminho, blob, { contentType: 'image/jpeg', upsert: false }),
        60_000, 'Não foi possível enviar a imagem',
      );
      falhou(error, 'Não foi possível enviar a imagem');
      const { data } = await cliente.storage.from('anexos').createSignedUrl(caminho, 3600);
      return { id: `an-${Date.now()}`, nome: `${seguro}.jpg`, url: data?.signedUrl ?? caminho };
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
        .subscribe();
      return () => {
        pendentes.forEach((t) => clearTimeout(t));
        void cliente.removeChannel(canal);
      };
    },
  };
}
