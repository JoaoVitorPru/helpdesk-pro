import type { RealtimeChannel } from '@supabase/supabase-js';
import { ARTIGOS } from './artigos';
import {
  CATEGORIAS,
  normalizarChamado,
  type Anexo,
  type Artigo,
  type Categoria,
  type Chamado,
  type Prioridade,
  type Status,
} from './domain';
import type { Repositorio, Tecnico } from './repositorio';
import { supabase } from './supabase';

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
  solicitante: { nome: string } | null;
  tecnico: { nome: string } | null;
  comentarios: {
    id: string;
    texto: string;
    criado_em: string;
    autor: { nome: string; papel: 'tecnico' | 'solicitante' } | null;
    anexos: LinhaAnexo[] | null;
  }[];
  historico: { id: string; descricao: string; criado_em: string }[];
  anexos: LinhaAnexo[];
}

const SELECT_CHAMADO = `
  *,
  solicitante:perfis!chamados_solicitante_id_fkey(nome),
  tecnico:perfis!chamados_tecnico_id_fkey(nome),
  comentarios(id, texto, criado_em, autor:perfis!comentarios_autor_id_fkey(nome, papel), anexos(id, nome, url, comentario_id)),
  historico(id, descricao, criado_em),
  anexos(id, nome, url, comentario_id)
`;

const paraAnexo = (a: LinhaAnexo): Anexo => ({ id: a.id, nome: a.nome, url: a.url });

function mapear(l: LinhaChamado): Chamado {
  return normalizarChamado({
    id: l.id,
    codigo: l.codigo,
    titulo: l.titulo,
    descricao: l.descricao,
    categoria: l.categoria,
    prioridade: l.prioridade,
    status: l.status,
    solicitante: l.solicitante?.nome ?? 'Usuário removido',
    departamento: l.departamento,
    tecnico: l.tecnico?.nome ?? null,
    criadoEm: l.criado_em,
    atualizadoEm: l.atualizado_em,
    resolvidoEm: l.resolvido_em,
    reaberturas: l.reaberturas,
    resolucoes: l.resolucoes,
    satisfacao: l.satisfacao,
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

  async function buscar(id: string): Promise<Chamado> {
    const { data, error } = await cliente!.from('chamados').select(SELECT_CHAMADO).eq('id', id).single();
    falhou(error, 'Não foi possível carregar o chamado');
    return mapear(data as unknown as LinhaChamado);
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
      const { data, error } = await cliente.from('chamados').select(SELECT_CHAMADO).order('criado_em', { ascending: false });
      falhou(error, 'Não foi possível carregar os chamados');
      return ((data ?? []) as unknown as LinhaChamado[]).map(mapear);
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
      const { data, error } = await cliente
        .from('chamados')
        .insert({
          titulo: dados.titulo,
          descricao: dados.descricao,
          categoria: dados.categoria,
          prioridade: dados.prioridade,
          departamento: dados.departamento,
          solicitante_id: usuario.id,
        })
        .select('id')
        .single();
      falhou(error, 'Não foi possível criar o chamado');
      const id = (data as { id: string }).id;
      const eventos = await cliente
        .from('historico')
        .insert({ chamado_id: id, descricao: `Chamado aberto por ${usuario.nome}` });
      falhou(eventos.error, 'Não foi possível registrar o histórico');
      if (dados.anexos.length > 0) {
        const anexos = await cliente
          .from('anexos')
          .insert(dados.anexos.map((a) => ({ chamado_id: id, nome: a.nome, url: a.url })));
        falhou(anexos.error, 'Não foi possível salvar os anexos');
      }
      return buscar(id);
    },

    atualizarChamado: async (novo, anterior) => {
      if (tecnicos.length === 0) await carregarTecnicos();
      const tecnicoId = novo.tecnico ? (tecnicos.find((t) => t.nome === novo.tecnico)?.id ?? null) : null;
      const { error } = await cliente
        .from('chamados')
        .update({
          status: novo.status,
          prioridade: novo.prioridade,
          tecnico_id: tecnicoId,
          atualizado_em: novo.atualizadoEm,
          resolvido_em: novo.resolvidoEm,
          reaberturas: novo.reaberturas,
          resolucoes: novo.resolucoes,
        })
        .eq('id', novo.id);
      falhou(error, 'Não foi possível atualizar o chamado');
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
        .insert({ chamado_id: chamado.id, autor_id: usuario.id, texto: dados.texto })
        .select('id')
        .single();
      falhou(error, 'Não foi possível enviar o comentário');
      if (dados.anexos.length > 0) {
        const anexos = await cliente.from('anexos').insert(
          dados.anexos.map((a) => ({
            chamado_id: chamado.id,
            comentario_id: (data as { id: string }).id,
            nome: a.nome,
            url: a.url,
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
      const seguro = arquivo.name.replace(/[^\w.-]+/g, '_').slice(-80);
      const caminho = `${usuario.id ?? 'anonimo'}/${Date.now()}-${seguro}`;
      const { error } = await cliente.storage.from('anexos').upload(caminho, arquivo, {
        contentType: arquivo.type,
        upsert: false,
      });
      falhou(error, 'Não foi possível enviar a imagem');
      const { data } = cliente.storage.from('anexos').getPublicUrl(caminho);
      return { id: `an-${Date.now()}`, nome: arquivo.name, url: data.publicUrl };
    },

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
