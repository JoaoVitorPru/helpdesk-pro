// Camada de dados: uma interface única com duas implementações —
// local (localStorage + seed, modo demonstração) e Supabase (ver repositorioSupabase.ts).
//
// Bundle (v8.17): seed, artigos embutidos e o repositório Supabase (com o
// cliente) NÃO entram no chunk principal — vêm por import() dinâmico na
// primeira vez que a demo/conta real precisa deles. A API percebida pelas
// telas é a mesma: todos os métodos já eram assíncronos.
import {
  LIMITE_ANEXO_DEMO_BYTES,
  avaliarChamado,
  classificarAnexo,
  formatarTamanho,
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
import { bytesParaDataUrl, lerPdfOuLogValidado, nomeSeguroAnexo } from './arquivo';
import { limparChamados } from './validacao';
import { estimarBytes, MAX_BYTES_PARTE } from './operacao';
import { textoDeCampo } from './texto';
import { quarentenar } from './armazenamento';
import { aplicarRetencaoEm } from './onda5';
import { avisoDaGravacao, type ListagemLimitada } from './integridade';
import { supabaseConfigurado } from './supabaseConfig';
import { ERRO_CARREGAR_CONTA_REAL } from './contaReal';

/** Dados de exemplo da demo (chunk lazy). Falha de download vira erro honesto e a próxima chamada tenta de novo. */
let promessaSeed: Promise<typeof import('./seed')> | null = null;
function carregarSeed(): Promise<typeof import('./seed')> {
  if (!promessaSeed)
    promessaSeed = import('./seed').catch(() => {
      promessaSeed = null;
      throw new Error('Não foi possível carregar os dados de exemplo. Confira a conexão e tente de novo.');
    });
  return promessaSeed;
}
/** Artigos embutidos (chunk lazy), também usados pela conta real quando a tabela está vazia. */
let promessaArtigos: Promise<Artigo[]> | null = null;
export function carregarArtigosEmbutidos(): Promise<Artigo[]> {
  if (!promessaArtigos)
    promessaArtigos = import('./artigos').then(
      (m) => m.ARTIGOS,
      () => {
        promessaArtigos = null;
        throw new Error('Não foi possível carregar a base de ajuda. Confira a conexão e tente de novo.');
      },
    );
  return promessaArtigos;
}

export interface NovoChamadoDados {
  titulo: string;
  descricao: string;
  categoria: Categoria;
  prioridade: Prioridade;
  departamento: string;
  anexos: Anexo[];
  /** Quem pediu, quando um técnico registra em nome de outra pessoa (ex.: e-mail). Na demo vira o solicitante; na conta real, quem manda é a RPC de conversão (v23) pelo e-mail de quem pediu. */
  solicitante?: string;
  /** Conversão de e-mail/chat: na conta real usa a RPC criar_chamado_convertido (v23), que nasce o chamado na conta de quem pediu se ela existir; sem a v23, cai no caminho antigo (nome de quem converteu, com aviso). */
  converterDe?: 'email' | 'chat';
  /** Conversa de origem (chat): o servidor usa o visitante_id dela, não o e-mail digitado. */
  conversaId?: string;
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

/** Lista gravada neste navegador; `null` = nada válido gravado (quarentena se ilegível). */
function lerSalvo(): Chamado[] | null {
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
  return null;
}

/** Lista gravada, ou os dados de exemplo (primeira visita / quarentena). */
async function lerSeed(): Promise<Chamado[]> {
  const { chamadosSeed } = await carregarSeed();
  return chamadosSeed().map(normalizarChamado);
}
async function lerLocal(): Promise<Chamado[]> {
  return lerSalvo() ?? lerSeed();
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
  // Anexos aceitos e ainda não salvos num chamado (formulário aberto):
  // contam no espaço da demo para a recusa vir na hora de anexar, não só
  // no "Abrir chamado" (lente 8.23). Expiram em 15 min se o formulário
  // for abandonado; gravar limpa (o espaço já está na lista salva).
  let anexosPendentes: { bytes: number; em: number }[] = [];
  function conferirEspacoDemo(url: string, nome: string): void {
    const agora = Date.now();
    anexosPendentes = anexosPendentes.filter((a) => agora - a.em < 15 * 60_000);
    const usado = estimarBytes(lerSalvo() ?? []) + anexosPendentes.reduce((t, a) => t + a.bytes, 0);
    if (usado + url.length > MAX_BYTES_PARTE) {
      throw new Error(
        `“${nome}” não cabe nesta demonstração: o espaço deste navegador está quase cheio (${formatarTamanho(usado)} de ${formatarTamanho(MAX_BYTES_PARTE)}). Apague chamados antigos ou restaure os dados de exemplo. Na conta real, até 5 MB por arquivo.`,
      );
    }
    anexosPendentes.push({ bytes: url.length, em: agora });
  }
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
        'Não foi possível salvar: o armazenamento do navegador está cheio. Use arquivos menores ou restaure os dados de exemplo.',
      );
    }
    anexosPendentes = [];
    lembrar(lista);
  }

  /** Aplica uma alteração sobre a lista mais recente do storage (evita sobrescrever outra aba). */
  async function alterar(id: string, fn: (c: Chamado) => Chamado): Promise<Chamado> {
    // Caminho comum (lista já gravada) sem await: ler-alterar-gravar segue
    // atômico dentro da aba — duas alterações seguidas não se sobrescrevem.
    const lista = lerSalvo() ?? (await lerSeed());
    const atual = lista.find((c) => c.id === id);
    if (!atual) throw new Error('Chamado não encontrado.');
    const novo = fn(atual);
    gravar(lista.map((c) => (c.id === id ? novo : c)));
    return novo;
  }

  lembrar(lerSalvo() ?? []);

  return {
    modo: 'local',
    listarChamados: async () => {
      const lista = await lerLocal();
      // Primeira visita: persiste o seed para que as outras abas partam do mesmo estado.
      if (!localStorage.getItem(CHAVE_STORAGE)) gravar(lista);
      lembrar(lista);
      return lista;
    },
    listarTecnicos: async () => (await carregarSeed()).TECNICOS.map((nome) => ({ id: nome, nome })),
    listarArtigos: () => carregarArtigosEmbutidos(),

    criarChamado: async (dados, usuario) => {
      const lista = lerSalvo() ?? (await lerSeed());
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

    enviarAnexo: async (arquivo) => {
      const classe = classificarAnexo(arquivo);
      if ('erro' in classe) throw new Error(classe.erro);
      const id = `an-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const nomeLimpo = textoDeCampo(arquivo.name, 255) || 'arquivo';
      if (classe.tipo === 'imagem') {
        const url = await comprimirImagem(arquivo);
        // Nome seguro com extensão certa (o conteúdo é JPEG), como na
        // conta real: "x.html" declarado imagem não vira download .html.
        const nome = nomeSeguroAnexo(nomeLimpo, 'imagem');
        conferirEspacoDemo(url, nome);
        // Tamanho do JPEG gerado (o que fica guardado), não o do original.
        const base64 = url.slice(url.indexOf(',') + 1);
        const tamanho = Math.max(0, Math.floor((base64.length * 3) / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0));
        return { id, nome, url, tipo: 'imagem' as const, tamanho };
      }
      // PDF/log na demo ficam neste navegador (localStorage): teto menor
      // e dito na hora, sem fingir os 5 MB da conta real.
      if (arquivo.size > LIMITE_ANEXO_DEMO_BYTES) {
        throw new Error(
          `“${nomeLimpo}” tem ${formatarTamanho(arquivo.size)}. Na demonstração, PDF e log vão até ${formatarTamanho(LIMITE_ANEXO_DEMO_BYTES)} cada, porque ficam guardados neste navegador. Na conta real, até 5 MB.`,
        );
      }
      const { tipo, mime, bytes } = await lerPdfOuLogValidado(arquivo);
      // Nome seguro com a extensão do tipo (lente 8.23): PDF chamado
      // "x.html" não pode baixar como .html e rodar ao abrir.
      const nome = nomeSeguroAnexo(nomeLimpo, tipo);
      const url = bytesParaDataUrl(bytes, mime);
      conferirEspacoDemo(url, nome);
      return { id, nome, url, tipo, tamanho: bytes.length };
    },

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
      const lista = await lerSeed();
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

/**
 * Repositório da conta real como proxy: o módulo real (e o cliente Supabase)
 * só é baixado na primeira chamada. `assinar` devolve o cancelamento na hora
 * e assina o Realtime quando o chunk chega; `listagemLimitada` lê o estado do
 * real (null antes da primeira listagem, como antes).
 */
function criarRepositorioSupabasePreguicoso(): Repositorio {
  let real: Repositorio | null = null;
  let promessa: Promise<Repositorio> | null = null;
  const carregar = (): Promise<Repositorio> => {
    if (real) return Promise.resolve(real);
    if (!promessa)
      promessa = import('./repositorioSupabase').then(
        (m) => (real = m.criarRepositorioSupabase()),
        () => {
          promessa = null;
          throw new Error(ERRO_CARREGAR_CONTA_REAL);
        },
      );
    return promessa;
  };
  return {
    modo: 'supabase',
    listarChamados: () => carregar().then((r) => r.listarChamados()),
    listagemLimitada: () => real?.listagemLimitada?.() ?? null,
    listarTecnicos: () => carregar().then((r) => r.listarTecnicos()),
    listarArtigos: () => carregar().then((r) => r.listarArtigos()),
    criarChamado: (dados, usuario) => carregar().then((r) => r.criarChamado(dados, usuario)),
    atualizarChamado: (novo, anterior) => carregar().then((r) => r.atualizarChamado(novo, anterior)),
    comentar: (chamado, dados, usuario) => carregar().then((r) => r.comentar(chamado, dados, usuario)),
    avaliar: (chamado, nota) => carregar().then((r) => r.avaliar(chamado, nota)),
    anonimizarChamado: (chamado) => carregar().then((r) => r.anonimizarChamado(chamado)),
    enviarAnexo: (arquivo, usuario) => carregar().then((r) => r.enviarAnexo(arquivo, usuario)),
    recursosEstendidos: () => carregar().then((r) => (r.recursosEstendidos ? r.recursosEstendidos() : false)),
    assinar: (aoMudar) => {
      let cancelado = false;
      let cancelar: (() => void) | null = null;
      void carregar()
        .then((r) => {
          if (!cancelado) cancelar = r.assinar(aoMudar);
        })
        .catch(() => undefined);
      return () => {
        cancelado = true;
        cancelar?.();
      };
    },
  };
}

export const repositorioSupabase: Repositorio | null = supabaseConfigurado
  ? criarRepositorioSupabasePreguicoso()
  : null;
