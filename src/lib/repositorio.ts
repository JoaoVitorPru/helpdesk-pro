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
import { estimarBytes, MAX_BYTES_PARTE } from './operacao';
import { textoDeCampo } from './texto';
import { quarentenar } from './armazenamento';
import { TECNICOS, chamadosSeed } from './seed';
import { supabase } from './supabase';
import { aplicarRetencaoEm } from './onda5';
import { criarRepositorioSupabase } from './repositorioSupabase';
import { avisoDaGravacao, type ListagemLimitada } from './integridade';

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
  /** Chamado pai, quando nasce de um split/vínculo (onda 1). */
  paiId?: string | null;
  seguidores?: string[];
}

export interface NovoComentarioDados {
  texto: string;
  anexos: Anexo[];
  canal?: 'portal' | 'email';
  automatico?: boolean;
  /** Nota interna da equipe (solicitante nunca vê). */
  interna?: boolean;
  mencoes?: string[];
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
  /** A última listagem parou no teto (conta real)? null = veio tudo. A tela avisa enquanto durar. */
  listagemLimitada?(): ListagemLimitada | null;
  listarTecnicos(): Promise<Tecnico[]>;
  listarArtigos(): Promise<Artigo[]>;
  criarChamado(dados: NovoChamadoDados, usuario: Usuario): Promise<Chamado>;
  /** Persiste status/técnico/histórico de `novo` (comparando com `anterior`). */
  atualizarChamado(novo: Chamado, anterior: Chamado): Promise<Chamado>;
  comentar(chamado: Chamado, dados: NovoComentarioDados, usuario: Usuario): Promise<Chamado>;
  avaliar(chamado: Chamado, nota: number): Promise<Chamado>;
  /** Retenção LGPD: anonimiza de verdade (comentários, histórico, anexos).
   *  Na conta real exige supabase/v18 (RPC); sem ela, erro honesto. */
  anonimizarChamado(chamado: Chamado): Promise<Chamado>;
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

/**
 * Repassa à tela o aviso "salvo, mas X falhou" que o repositório anexou ao
 * chamado devolvido (integridade.ts → comAviso). Vale para todas as
 * chamadas — telas, automações, macros — sem cada uma lembrar de conferir.
 */
export function avisarGravacoesParciais(repo: Repositorio, aoAvisar: (aviso: string) => void): Repositorio {
  const repassar = (c: Chamado): Chamado => {
    const aviso = avisoDaGravacao(c);
    if (aviso) aoAvisar(aviso);
    return c;
  };
  return {
    ...repo,
    criarChamado: (dados, usuario) => repo.criarChamado(dados, usuario).then(repassar),
    atualizarChamado: (novo, anterior) => repo.atualizarChamado(novo, anterior).then(repassar),
    comentar: (chamado, dados, usuario) => repo.comentar(chamado, dados, usuario).then(repassar),
  };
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
export function mesclarChamadoConcorrente(atual: Chamado, novo: Chamado, anterior?: Chamado): Chamado {
  const unir = <T extends { id: string }>(a: T[], b: T[]): T[] => {
    const ids = new Set(b.map((x) => x.id));
    return [...b, ...a.filter((x) => !ids.has(x.id))];
  };
  // Sem snapshot anterior ou sem mudança concorrente: comportamento clássico.
  if (!anterior || atual.atualizadoEm === anterior.atualizadoEm) {
    return {
      ...novo,
      comentarios: unir(atual.comentarios, novo.comentarios),
      historico: unir(atual.historico, novo.historico),
      anexos: unir(atual.anexos ?? [], novo.anexos ?? []),
    };
  }
  // Outra aba mexeu depois do nosso snapshot (atualizadoEm diferente):
  // merge campo a campo — só aplica o que ESTA edição mudou em relação ao
  // snapshot; o resto fica como a outra aba deixou. Snapshot velho editando
  // o título não reverte mais resolução/atribuição/prioridade alheias
  // (rodada 3 nº 29).
  const mesclado: Record<string, unknown> = { ...(atual as unknown as Record<string, unknown>) };
  const novoR = novo as unknown as Record<string, unknown>;
  const anteriorR = anterior as unknown as Record<string, unknown>;
  for (const campo of Object.keys(novoR)) {
    if (campo === 'comentarios' || campo === 'historico' || campo === 'anexos') continue;
    if (JSON.stringify(novoR[campo]) !== JSON.stringify(anteriorR[campo])) mesclado[campo] = novoR[campo];
  }
  // Anexos respeitam remoção: some o que esta edição removeu, entra o que
  // ela adicionou, fica o que a outra aba tinha (sem ressuscitar removido).
  const idsAnterior = new Set((anterior.anexos ?? []).map((a) => a.id));
  const idsNovo = new Set((novo.anexos ?? []).map((a) => a.id));
  const removidos = new Set([...idsAnterior].filter((id) => !idsNovo.has(id)));
  const adicionados = (novo.anexos ?? []).filter((a) => !idsAnterior.has(a.id));
  const anexos = [...(atual.anexos ?? []).filter((a) => !removidos.has(a.id)), ...adicionados.filter((a) => !(atual.anexos ?? []).some((x) => x.id === a.id))];
  return {
    ...(mesclado as unknown as Chamado),
    comentarios: unir(atual.comentarios, novo.comentarios),
    historico: unir(atual.historico, novo.historico),
    anexos,
    atualizadoEm: novo.atualizadoEm > atual.atualizadoEm ? novo.atualizadoEm : atual.atualizadoEm,
  };
}

function criarRepositorioLocal(): Repositorio {
  // id -> atualizadoEm conhecido, para detectar o que mudou em outra aba.
  let conhecido = new Map<string, string>();
  const lembrar = (lista: Chamado[]) => {
    conhecido = new Map(lista.map((c) => [c.id, c.atualizadoEm]));
  };

  function gravar(lista: Chamado[]): void {
    // Teto antes de serializar: lista gigante não congela a aba nem
    // estoura a quota no meio da gravação.
    if (lista.length > 5_000 || estimarBytes(lista) > MAX_BYTES_PARTE) {
      throw new Error(
        'Não foi possível salvar: dados demais neste navegador. Exporte um backup e apague chamados antigos.',
      );
    }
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
      if (lista.length >= 5_000)
        throw new Error('Limite de 5.000 chamados neste navegador. Exporte um backup e apague os antigos antes de abrir outro.');
      // BigInt: código restaurado gigante não colide por precisão de float.
      const maior = lista.reduce((m, c) => {
        const digitos = c.codigo.replace(/\D/g, '').slice(0, 25);
        const n = digitos ? BigInt(digitos) : 0n;
        return n > m ? n : m;
      }, 1048n);
      const iso = new Date().toISOString();
      const solicitante = textoDeCampo(dados.solicitante?.trim() || usuario.nome, 120);
      const novo: Chamado = {
        id: `ch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        codigo: `CH-${maior + 1n}`,
        titulo: textoDeCampo(dados.titulo, 200),
        descricao: textoDeCampo(dados.descricao, 20_000),
        categoria: dados.categoria,
        prioridade: dados.prioridade,
        departamento: textoDeCampo(dados.departamento, 200),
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
        paiId: dados.paiId ?? null,
        mescladoEmId: null,
        seguidores: dados.seguidores ?? [],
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

    atualizarChamado: async (novo, anterior) => alterar(novo.id, (atual) => mesclarChamadoConcorrente(atual, novo, anterior)),

    comentar: async (chamado, dados, usuario) =>
      alterar(chamado.id, (atual) => {
        if (atual.comentarios.length >= 1_000)
          throw new Error('Este chamado já tem 1.000 comentários. Abra um chamado novo para continuar.');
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
              texto: textoDeCampo(dados.texto, 20_000),
              criadoEm: iso,
              anexos: dados.anexos,
              ...(dados.canal ? { canal: dados.canal } : {}),
              ...(dados.automatico ? { automatico: true } : {}),
              ...(dados.interna ? { interna: true } : {}),
              ...(dados.mencoes?.length ? { mencoes: dados.mencoes } : {}),
            },
          ],
        };
      }),

    avaliar: async (chamado, nota) => alterar(chamado.id, (atual) => avaliarChamado(atual, nota)),

    anonimizarChamado: async (chamado) =>
      alterar(chamado.id, (atual) => aplicarRetencaoEm(atual, 'anonimizar')),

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
      // Valida antes de gravar: rollback/restauração verifica cada escrita.
      const limpo = limparChamados(lista);
      if (!limpo.ok) throw new Error(`Dados inválidos para gravar (${limpo.erro}). Nada foi alterado.`);
      const normalizada = (limpo.valor as unknown as Chamado[]).map(normalizarChamado);
      gravar(normalizada);
      return normalizada;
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
