// Camada de dados: uma interface única com duas implementações —
// local (localStorage + seed, modo demonstração) e Supabase (ver repositorioSupabase.ts).
import { ARTIGOS } from './artigos';
import {
  avaliarChamado,
  normalizarChamado,
  type Anexo,
  type Artigo,
  type CampoPreenchido,
  type Categoria,
  type Chamado,
  type OrigemChamado,
  type Prioridade,
  type RegistroTriagem,
  type Usuario,
} from './domain';
import { comprimirImagem } from './imagem';
import { limparChamados } from './validacao';
import { quarentenar } from './armazenamento';
import { TECNICOS, chamadosSeed } from './seed';
import { supabase } from './supabase';
import { criarRepositorioSupabase } from './repositorioSupabase';

export interface NovoChamadoDados {
  titulo: string;
  descricao: string;
  categoria: Categoria;
  prioridade: Prioridade;
  departamento: string;
  anexos: Anexo[];
  /** Quem pediu, quando um técnico registra em nome de outra pessoa (ex.: e-mail). Só na demo; no Supabase o RLS exige o próprio usuário. */
  solicitante?: string;
  origem?: OrigemChamado;
  emailRemetente?: string | null;
  servicoId?: string | null;
  servicoNome?: string | null;
  camposServico?: CampoPreenchido[];
  slaHoras?: number | null;
  ativoId?: string | null;
  triagem?: RegistroTriagem | null;
  /** Empresa dona do chamado (multi-empresa). */
  empresaId?: string | null;
}

export interface NovoComentarioDados {
  texto: string;
  anexos: Anexo[];
  canal?: 'portal' | 'email';
  automatico?: boolean;
}

/** Primeira linha do histórico conforme a origem do chamado. */
export function eventoAbertura(dados: Pick<NovoChamadoDados, 'origem' | 'emailRemetente' | 'servicoNome'>, quem: string): string {
  if (dados.origem === 'email') return `Chamado criado a partir de e-mail de ${quem}${dados.emailRemetente ? ` <${dados.emailRemetente}>` : ''}`;
  if (dados.origem === 'catalogo' && dados.servicoNome) return `Chamado aberto por ${quem} pelo catálogo (${dados.servicoNome})`;
  return `Chamado aberto por ${quem}`;
}

export interface Tecnico {
  id: string;
  nome: string;
}

/** Mudança vinda de outra aba (modo demo) ou de outro usuário (Supabase Realtime). */
export type EventoRepositorio =
  | { tipo: 'criado' | 'atualizado'; chamado: Chamado }
  | { tipo: 'recarregar' };

export interface Repositorio {
  modo: 'local' | 'supabase';
  listarChamados(): Promise<Chamado[]>;
  listarTecnicos(): Promise<Tecnico[]>;
  listarArtigos(): Promise<Artigo[]>;
  criarChamado(dados: NovoChamadoDados, usuario: Usuario): Promise<Chamado>;
  /** Persiste status/técnico/histórico de `novo` (comparando com `anterior`). */
  atualizarChamado(novo: Chamado, anterior: Chamado): Promise<Chamado>;
  comentar(chamado: Chamado, dados: NovoComentarioDados, usuario: Usuario): Promise<Chamado>;
  avaliar(chamado: Chamado, nota: number): Promise<Chamado>;
  enviarAnexo(arquivo: File, usuario: Usuario): Promise<Anexo>;
  /** Assina mudanças externas; retorna a função que cancela a assinatura. */
  assinar(aoMudar: (evento: EventoRepositorio) => void): () => void;
  /** Só no modo demo: volta aos dados de exemplo. */
  restaurarDemo?(): Promise<Chamado[]>;
  /** Só no modo demo: grava a lista inteira (usado pela exclusão de dados — LGPD). */
  substituirTodos?(lista: Chamado[]): Promise<Chamado[]>;
  /** O banco guarda os campos novos (serviço, ativo, origem, triagem)? Na demo, sempre. */
  recursosEstendidos?(): Promise<boolean>;
}

export const CHAVE_STORAGE = 'helpdesk-pro-chamados-v1';

function lerLocal(): Chamado[] {
  try {
    const salvo = localStorage.getItem(CHAVE_STORAGE);
    if (salvo) {
      const limpo = limparChamados(JSON.parse(salvo) as unknown);
      if (limpo.ok) return (limpo.valor as unknown as Chamado[]).map(normalizarChamado);
      quarentenar(CHAVE_STORAGE, salvo);
    }
  } catch {
    try { const s = localStorage.getItem(CHAVE_STORAGE); if (s) quarentenar(CHAVE_STORAGE, s); } catch { /* ignora */ }
  }
  return chamadosSeed().map(normalizarChamado);
}

/**
 * Snapshot local: gravar uma versão antiga não apaga comentários/histórico
 * que outra aba acrescentou no meio (mescla por id, mais recente vence no resto).
 */
export function mesclarChamadoConcorrente(atual: Chamado, novo: Chamado): Chamado {
  const unir = <T extends { id: string }>(a: T[], b: T[]): T[] => {
    const ids = new Set(b.map((x) => x.id));
    return [...b, ...a.filter((x) => !ids.has(x.id))];
  };
  return {
    ...novo,
    comentarios: unir(atual.comentarios, novo.comentarios),
    historico: unir(atual.historico, novo.historico),
    anexos: unir(atual.anexos ?? [], novo.anexos ?? []),
  };
}

function criarRepositorioLocal(): Repositorio {
  // id -> atualizadoEm conhecido, para detectar o que mudou em outra aba.
  let conhecido = new Map<string, string>();
  const lembrar = (lista: Chamado[]) => {
    conhecido = new Map(lista.map((c) => [c.id, c.atualizadoEm]));
  };

  function gravar(lista: Chamado[]): void {
    try {
      localStorage.setItem(CHAVE_STORAGE, JSON.stringify(lista));
    } catch {
      throw new Error(
        'Não foi possível salvar: o armazenamento do navegador está cheio. Use imagens menores ou restaure os dados de exemplo.',
      );
    }
    lembrar(lista);
  }

  /** Aplica uma alteração sobre a lista mais recente do storage (evita sobrescrever outra aba). */
  function alterar(id: string, fn: (c: Chamado) => Chamado): Chamado {
    const lista = lerLocal();
    const atual = lista.find((c) => c.id === id);
    if (!atual) throw new Error('Chamado não encontrado.');
    const novo = fn(atual);
    gravar(lista.map((c) => (c.id === id ? novo : c)));
    return novo;
  }

  lembrar(lerLocal());

  return {
    modo: 'local',
    listarChamados: async () => {
      const lista = lerLocal();
      // Primeira visita: persiste o seed para que as outras abas partam do mesmo estado.
      if (!localStorage.getItem(CHAVE_STORAGE)) gravar(lista);
      lembrar(lista);
      return lista;
    },
    listarTecnicos: async () => TECNICOS.map((nome) => ({ id: nome, nome })),
    listarArtigos: async () => ARTIGOS,

    criarChamado: async (dados, usuario) => {
      const lista = lerLocal();
      const maior = lista.reduce((m, c) => Math.max(m, Number(c.codigo.replace(/\D/g, '')) || 0), 1048);
      const iso = new Date().toISOString();
      const solicitante = dados.solicitante?.trim() || usuario.nome;
      const novo: Chamado = {
        id: `ch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        codigo: `CH-${maior + 1}`,
        titulo: dados.titulo,
        descricao: dados.descricao,
        categoria: dados.categoria,
        prioridade: dados.prioridade,
        departamento: dados.departamento,
        anexos: dados.anexos,
        origem: dados.origem ?? 'portal',
        emailRemetente: dados.emailRemetente ?? null,
        servicoId: dados.servicoId ?? null,
        servicoNome: dados.servicoNome ?? null,
        camposServico: dados.camposServico ?? [],
        slaHoras: dados.slaHoras ?? null,
        ativoId: dados.ativoId ?? null,
        triagem: dados.triagem ?? null,
        empresaId: dados.empresaId ?? usuario.empresaId ?? null,
        status: 'aberto',
        solicitante,
        solicitanteId: solicitante === usuario.nome ? (usuario.id ?? null) : null,
        tecnico: null,
        tecnicoId: null,
        criadoEm: iso,
        atualizadoEm: iso,
        resolvidoEm: null,
        reaberturas: 0,
        resolucoes: 0,
        satisfacao: null,
        comentarios: [],
        historico: [
          { id: `ev-${Date.now()}`, descricao: eventoAbertura(dados, solicitante), criadoEm: iso },
          ...(solicitante !== usuario.nome
            ? [{ id: `ev-${Date.now()}-reg`, descricao: `Registrado por ${usuario.nome}`, criadoEm: iso }]
            : []),
        ],
      };
      gravar([novo, ...lista]);
      return novo;
    },

    atualizarChamado: async (novo) => alterar(novo.id, (atual) => mesclarChamadoConcorrente(atual, novo)),

    comentar: async (chamado, dados, usuario) =>
      alterar(chamado.id, (atual) => {
        const iso = new Date().toISOString();
        return {
          ...atual,
          atualizadoEm: iso,
          comentarios: [
            ...atual.comentarios,
            {
              id: `cm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              autor: usuario.nome,
              papel: usuario.papel,
              texto: dados.texto,
              criadoEm: iso,
              anexos: dados.anexos,
              ...(dados.canal ? { canal: dados.canal } : {}),
              ...(dados.automatico ? { automatico: true } : {}),
            },
          ],
        };
      }),

    avaliar: async (chamado, nota) => alterar(chamado.id, (atual) => avaliarChamado(atual, nota)),

    enviarAnexo: async (arquivo) => ({
      id: `an-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      nome: arquivo.name,
      url: await comprimirImagem(arquivo),
    }),

    assinar: (aoMudar) => {
      const aoReceber = (e: StorageEvent) => {
        if (e.key !== CHAVE_STORAGE && e.key !== null) return;
        let lista: Chamado[];
        try {
          const limpo = limparChamados(JSON.parse(e.newValue ?? '[]') as unknown);
          if (!limpo.ok) return;
          lista = (limpo.valor as unknown as Chamado[]).map(normalizarChamado);
        } catch {
          return;
        }
        const ids = new Set(lista.map((c) => c.id));
        const removido = [...conhecido.keys()].some((id) => !ids.has(id));
        const anterior = conhecido;
        lembrar(lista);
        if (removido) {
          aoMudar({ tipo: 'recarregar' });
          return;
        }
        for (const c of lista) {
          const visto = anterior.get(c.id);
          if (visto === undefined) aoMudar({ tipo: 'criado', chamado: c });
          else if (visto !== c.atualizadoEm) aoMudar({ tipo: 'atualizado', chamado: c });
        }
      };
      window.addEventListener('storage', aoReceber);
      return () => window.removeEventListener('storage', aoReceber);
    },

    restaurarDemo: async () => {
      const lista = chamadosSeed().map(normalizarChamado);
      gravar(lista);
      return lista;
    },

    substituirTodos: async (lista) => {
      gravar(lista);
      return lista;
    },

    recursosEstendidos: async () => true,
  };
}

/**
 * Os dois repositórios podem coexistir na mesma publicação: a demo pública
 * oferece conta real no Supabase e demonstração local sem cadastro. Quem
 * escolhe é a sessão/modo de acesso no App, não apenas a presença do .env.
 */
export const repositorioLocal: Repositorio = criarRepositorioLocal();
export const repositorioSupabase: Repositorio | null = supabase
  ? criarRepositorioSupabase()
  : null;
