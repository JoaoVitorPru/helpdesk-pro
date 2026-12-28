// Repositório da conta real com cliente Supabase FALSO (v8.16, bloco C):
// prova, sem banco, o teto avisado da listagem (nº 6), a trava otimista e a
// separação conflito × sem permissão (nº 7) e o retry que não duplica /
// falha auxiliar que vira aviso depois do ponto de não-retorno (nº 8).
// Nada aqui fala com rede nem com a conta real.
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Op {
  tabela: string;
  acao: 'select' | 'insert' | 'update';
  selecao?: string;
  opcoesSelect?: { count?: string; head?: boolean };
  payload?: unknown;
  filtros: [string, unknown][];
  ordem: string[];
  range?: [number, number];
}
type Resposta = { data?: unknown; error?: unknown; count?: number | null };

const estado = vi.hoisted(() => ({
  ops: [] as unknown[],
  responder: (() => ({})) as (op: never) => unknown,
}));

vi.mock('./supabase', async () => {
  const construtor = (tabela: string) => {
    const op: Op = { tabela, acao: 'select', filtros: [], ordem: [] };
    const b: Record<string, unknown> = {};
    Object.assign(b, {
      select: (sel: string, opcoes?: Op['opcoesSelect']) => {
        if (op.acao === 'select') { op.selecao = sel; op.opcoesSelect = opcoes; }
        return b;
      },
      insert: (p: unknown) => { op.acao = 'insert'; op.payload = p; return b; },
      update: (p: unknown) => { op.acao = 'update'; op.payload = p; return b; },
      eq: (c: string, v: unknown) => { op.filtros.push([c, v]); return b; },
      order: (c: string) => { op.ordem.push(c); return b; },
      range: (de: number, ate: number) => { op.range = [de, ate]; return b; },
      limit: () => b,
      abortSignal: () => b,
      single: () => b,
      maybeSingle: () => b,
      then: (ok: (r: unknown) => unknown, falha: (e: unknown) => unknown) => {
        estado.ops.push(op);
        return Promise.resolve()
          .then(() => (estado.responder as (op: Op) => Resposta | Promise<Resposta>)(op))
          .then((r) => ({ data: null, error: null, ...r }))
          .then(ok, falha);
      },
    });
    return b;
  };
  return {
    supabase: {
      from: construtor,
      rpc: (nome: string, args: unknown) => ({
        abortSignal: async () => {
          const op = { tabela: `rpc:${nome}`, acao: 'insert', payload: args, filtros: [], ordem: [] } as unknown as Op;
          estado.ops.push(op);
          const r = await (estado.responder as (op: Op) => Resposta)(op);
          return { data: null, error: null, ...r };
        },
      }),
      auth: { getUser: async () => ({ data: { user: { id: 'u-tecnico' } } }) },
      storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }) }) },
    },
    // comTimeout REAL (timeout + tradução de erro de rede), como em produção.
    comTimeout: (await vi.importActual<typeof import('./supabaseConfig')>('./supabaseConfig')).comTimeout,
  };
});

// repositorio.ts instancia o repositório Supabase ao carregar (ciclo de
// import); aqui só o texto de abertura é usado.
vi.mock('./repositorio', () => ({ eventoAbertura: (_d: unknown, quem: string) => `Chamado aberto por ${quem}` }));

import { criarRepositorioSupabase } from './repositorioSupabase';
import { ConflitoEdicaoError, MENSAGEM_SEM_PERMISSAO_UPDATE, avisoDaGravacao, uuidDeterministico } from './integridade';
import { chamadoTeste } from './fabricaTeste';
import type { Usuario } from './domain';

const ops = () => estado.ops as Op[];
const responder = (fn: (op: Op) => Resposta | Promise<Resposta>) => { estado.responder = fn as never; };

const V1 = '2026-12-27T10:00:00.123456+00:00';
const V2 = '2026-12-27T10:05:00.654321+00:00';

function linha(id: string, extra: Record<string, unknown> = {}) {
  return {
    id, codigo: `CH-${id}`, titulo: 'Impressora não imprime', descricao: 'A impressora do 2º andar não imprime nada.',
    categoria: 'Impressora', prioridade: 'media', status: 'aberto', departamento: 'Financeiro',
    criado_em: '2026-12-27T09:00:00+00:00', atualizado_em: V2, resolvido_em: null,
    reaberturas: 0, resolucoes: 0, satisfacao: null, solicitante: { nome: 'Fernanda' }, tecnico: null,
    comentarios: [], historico: [], anexos: [], ...extra,
  };
}

/** Sondas de versão do esquema (select … limit 1 sem filtro): respondem "sem coluna" → caminho básico. */
const ehSonda = (op: Op) => op.acao === 'select' && op.filtros.length === 0 && !op.range && !op.opcoesSelect && op.tabela !== 'perfis';

const usuario: Usuario = { id: 'u-tecnico', nome: 'Alex Ribeiro', papel: 'tecnico' };

beforeEach(() => {
  estado.ops.length = 0;
});

describe('listarChamados (nº 6)', () => {
  it('ordem única (criado_em + id) e teto AVISADO com o total, nunca cortado calado', async () => {
    const TOTAL = 5_200;
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'column does not exist' } };
      if (op.opcoesSelect?.count === 'exact') return { count: TOTAL };
      if (op.range) {
        const [de, ate] = op.range;
        return { data: Array.from({ length: Math.max(0, Math.min(ate, TOTAL - 1) - de + 1) }, (_, i) => linha(`c${de + i}`)) };
      }
      return {};
    });
    const repo = criarRepositorioSupabase();
    const lista = await repo.listarChamados();
    expect(lista).toHaveLength(5_000);
    expect(repo.listagemLimitada?.()).toEqual({ mostrados: 5_000, total: TOTAL });
    const paginas = ops().filter((o) => o.range);
    expect(paginas).toHaveLength(10);
    expect(paginas.every((o) => o.ordem.join(',') === 'criado_em,id')).toBe(true);
  });

  it('base pequena: tudo, sem aviso e sem contagem extra', async () => {
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.range) return { data: op.range[0] === 0 ? [linha('a'), linha('b')] : [] };
      return {};
    });
    const repo = criarRepositorioSupabase();
    expect(await repo.listarChamados()).toHaveLength(2);
    expect(repo.listagemLimitada?.()).toBeNull();
    expect(ops().some((o) => o.opcoesSelect?.count)).toBe(false);
  });
});

describe('atualizarChamado: trava otimista (nº 7)', () => {
  const anterior = chamadoTeste({ id: 'c1', atualizadoEm: V1, tecnico: null, tecnicoId: null });
  const novo = { ...anterior, prioridade: 'alta' as const, atualizadoEm: '2026-12-27T10:10:00.000Z' };

  function cenario(releitura: Resposta) {
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.tabela === 'perfis') return { data: [] };
      if (op.acao === 'update') return { data: [] }; // 0 linhas
      if (op.acao === 'select' && op.selecao === 'atualizado_em') return releitura;
      return {};
    });
  }

  it('UPDATE só grava na versão esperada (where id AND atualizado_em)', async () => {
    cenario({ data: { atualizado_em: V2 } });
    await expect(criarRepositorioSupabase().atualizarChamado(novo, anterior)).rejects.toBeInstanceOf(ConflitoEdicaoError);
    const update = ops().find((o) => o.acao === 'update')!;
    expect(update.filtros).toEqual([['id', 'c1'], ['atualizado_em', V1]]);
  });

  it('0 linhas + versão nova no banco = conflito com a mensagem simples; nada de histórico gravado', async () => {
    cenario({ data: { atualizado_em: V2 } });
    const erro = await criarRepositorioSupabase().atualizarChamado(novo, anterior).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ConflitoEdicaoError);
    expect((erro as Error).message).toBe('Este chamado mudou enquanto você editava. Recarregue para ver a versão nova — o que você escreveu continua aqui.');
    expect(ops().some((o) => o.acao === 'insert')).toBe(false);
  });

  it('0 linhas + mesma versão = sem permissão (RLS), não conflito', async () => {
    cenario({ data: { atualizado_em: '2026-12-27T07:00:00.123456-03:00' } }); // mesmo instante, outro fuso
    const erro = await criarRepositorioSupabase().atualizarChamado(novo, anterior).catch((e: unknown) => e);
    expect(erro).not.toBeInstanceOf(ConflitoEdicaoError);
    expect((erro as Error).message).toBe(MENSAGEM_SEM_PERMISSAO_UPDATE);
  });

  it('0 linhas + linha invisível/inexistente = sem permissão', async () => {
    cenario({ data: null });
    await expect(criarRepositorioSupabase().atualizarChamado(novo, anterior)).rejects.toThrow(MENSAGEM_SEM_PERMISSAO_UPDATE);
  });
});

describe('depois do ponto de não-retorno (nº 8)', () => {
  it('atualizar: histórico falhou depois do UPDATE → devolve o chamado salvo COM aviso, não erro; id do histórico é determinístico', async () => {
    const anterior = chamadoTeste({ id: 'c1', atualizadoEm: V1, tecnico: null, tecnicoId: null, historico: [] });
    const novo = {
      ...anterior, status: 'em_atendimento' as const,
      historico: [{ id: 'ev-1', descricao: 'Status alterado', criadoEm: '2026-12-27T10:10:00.000Z' }],
    };
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.tabela === 'perfis') return { data: [] };
      if (op.acao === 'update') return { data: [{ id: 'c1', atualizado_em: V2 }] };
      if (op.acao === 'insert' && op.tabela === 'historico') throw new Error('timeout');
      if (op.acao === 'select' && op.filtros[0]?.[0] === 'id') return { data: linha('c1', { status: 'em_atendimento' }) };
      return {};
    });
    const salvo = await criarRepositorioSupabase().atualizarChamado(novo, anterior);
    expect(salvo.status).toBe('em_atendimento');
    expect(avisoDaGravacao(salvo)).toBe('Alteração salva, mas o histórico desta alteração não foi registrado.');
    const hist = ops().find((o) => o.tabela === 'historico')!.payload as { id: string }[];
    expect(hist[0].id).toBe(await uuidDeterministico('historico:c1:ev-1'));
  });

  it('comentar: timeout depois do commit + reenvio usa o MESMO id; PK repetida = enviado, sem duplicar', async () => {
    const chamado = chamadoTeste({ id: 'c1', atualizadoEm: V1 });
    let tentativas = 0;
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.acao === 'insert' && op.tabela === 'comentarios') {
        tentativas++;
        if (tentativas === 1) throw new Error('O servidor demorou demais'); // gravou, mas a resposta não voltou
        return { error: { code: '23505', message: 'duplicate key value violates unique constraint "comentarios_pkey"' } };
      }
      if (op.acao === 'select' && op.filtros[0]?.[0] === 'id') return { data: linha('c1') };
      return {};
    });
    const repo = criarRepositorioSupabase();
    const dados = { texto: 'Já reiniciei o spooler.', anexos: [] };
    await expect(repo.comentar(chamado, dados, usuario)).rejects.toThrow(/demorou/);
    const salvo = await repo.comentar(chamado, dados, usuario);
    expect(avisoDaGravacao(salvo)).toBeNull();
    const inserts = ops().filter((o) => o.acao === 'insert' && o.tabela === 'comentarios').map((o) => (o.payload as { id: string }).id);
    expect(inserts).toHaveLength(2);
    expect(inserts[0]).toBe(inserts[1]);
    // Depois de dar certo, a mesma frase de novo é outro comentário (de propósito).
    responder((op) => (ehSonda(op) ? { error: { message: 'x' } } : op.acao === 'select' ? { data: linha('c1') } : {}));
    await repo.comentar(chamado, dados, usuario);
    const terceiro = (ops().filter((o) => o.acao === 'insert' && o.tabela === 'comentarios').at(-1)!.payload as { id: string }).id;
    expect(terceiro).not.toBe(inserts[0]);
  });

  it('comentar: anexos falharam depois do comentário gravado → aviso "publicado, mas…", nunca erro que convide a reenviar', async () => {
    const chamado = chamadoTeste({ id: 'c1', atualizadoEm: V1 });
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.acao === 'insert' && op.tabela === 'anexos') return { error: { code: '42501', message: 'row-level security' } };
      if (op.acao === 'select' && op.filtros[0]?.[0] === 'id') return { data: linha('c1') };
      return {};
    });
    const salvo = await criarRepositorioSupabase().comentar(
      chamado, { texto: 'Segue o print', anexos: [{ id: 'a1', nome: 'print.jpg', url: 'u-tecnico/x-print.jpg' }] }, usuario,
    );
    expect(avisoDaGravacao(salvo)).toBe('Comentário publicado, mas os arquivos não foram salvos (envie de novo numa nova mensagem).');
  });

  it('comentar: releitura falhou depois do insert → mostra o comentário gravado com aviso', async () => {
    const chamado = chamadoTeste({ id: 'c1', atualizadoEm: V1, comentarios: [] });
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.acao === 'select' && op.filtros[0]?.[0] === 'id') throw new Error('rede caiu');
      return {};
    });
    const salvo = await criarRepositorioSupabase().comentar(chamado, { texto: 'Obrigado!', anexos: [] }, usuario);
    expect(salvo.comentarios.map((c) => c.texto)).toEqual(['Obrigado!']);
    expect(avisoDaGravacao(salvo)).toMatch(/^Comentário publicado, mas a tela pode mostrar dados antigos/);
  });

  it('criarChamado: timeout pós-commit + nova tentativa = mesmo id, PK repetida vira sucesso (um chamado só)', async () => {
    let tentativas = 0;
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.acao === 'insert' && op.tabela === 'chamados') {
        tentativas++;
        if (tentativas === 1) throw new Error('O servidor demorou demais');
        return { error: { code: '23505', message: 'duplicate key value violates unique constraint "chamados_pkey"' } };
      }
      if (op.acao === 'select' && op.filtros[0]?.[0] === 'id') return { data: linha(String(op.filtros[0][1])) };
      return {};
    });
    const repo = criarRepositorioSupabase();
    const dados = {
      titulo: 'Impressora não imprime', descricao: 'A impressora do 2º andar não imprime nada desde ontem.',
      categoria: 'Impressora' as const, prioridade: 'media' as const, departamento: 'Financeiro', anexos: [],
    };
    await expect(repo.criarChamado(dados, usuario)).rejects.toThrow(/demorou/);
    const criado = await repo.criarChamado(dados, usuario);
    const ids = ops().filter((o) => o.acao === 'insert' && o.tabela === 'chamados').map((o) => (o.payload as { id: string }).id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(criado.id).toBe(ids[0]);
    // Abertura registrada uma vez, com id determinístico (regravar bate na PK).
    const hist = ops().filter((o) => o.tabela === 'historico' && o.acao === 'insert');
    expect(hist).toHaveLength(1);
    expect((hist[0].payload as { id: string }).id).toBe(await uuidDeterministico(`abertura:${ids[0]}`));
  });

  it('criarChamado: unique que não é a PK (ex.: código) continua erro', async () => {
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.acao === 'insert' && op.tabela === 'chamados')
        return { error: { code: '23505', message: 'duplicate key value violates unique constraint "chamados_codigo_key"' } };
      return {};
    });
    await expect(criarRepositorioSupabase().criarChamado({
      titulo: 'Rede caiu no setor', descricao: 'Ninguém do setor financeiro tem rede desde cedo.',
      categoria: 'Rede', prioridade: 'alta', departamento: 'Financeiro', anexos: [],
    }, usuario)).rejects.toThrow('já existe um registro igual');
  });

  it('criarChamado: rede caiu no insert ("Load failed") → repete sozinho uma vez, mesmo id, e cria', async () => {
    // Print do dono (28/12/2026): anexo e chamado falharam com o TypeError
    // cru do Safari. A nova tentativa automática usa o id reservado.
    let tentativas = 0;
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.acao === 'insert' && op.tabela === 'chamados') {
        tentativas++;
        if (tentativas === 1) throw new TypeError('Load failed');
        return {};
      }
      if (op.acao === 'select' && op.filtros[0]?.[0] === 'id') return { data: linha(String(op.filtros[0][1])) };
      return {};
    });
    const criado = await criarRepositorioSupabase().criarChamado({
      titulo: 'Rede caiu no setor', descricao: 'Ninguém do setor financeiro tem rede desde cedo.',
      categoria: 'Rede', prioridade: 'critica', departamento: 'Administrativo', anexos: [],
    }, usuario);
    const ids = ops().filter((o) => o.acao === 'insert' && o.tabela === 'chamados').map((o) => (o.payload as { id: string }).id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(criado.id).toBe(ids[0]);
  });

  it('criarChamado: rede fora nas duas tentativas → erro em português, nunca "Load failed"', async () => {
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.acao === 'insert' && op.tabela === 'chamados') throw new TypeError('Load failed');
      return {};
    });
    await expect(criarRepositorioSupabase().criarChamado({
      titulo: 'Rede caiu no setor', descricao: 'Ninguém do setor financeiro tem rede desde cedo.',
      categoria: 'Rede', prioridade: 'critica', departamento: 'Administrativo', anexos: [],
    }, usuario)).rejects.toThrow(/sem conexão com o servidor agora/);
  });

  // Print do dono (28/12/2026 10:42): conta real, toast genérico. Causa
  // provada no harness local: empresa fictícia da demo ('emp-vetor') no
  // insert viola a FK chamados_empresa_id_fkey (23503) quando a tabela
  // empresas real está vazia — e o genérico escondia a causa.
  it('criarChamado: empresa fictícia da demo não vai ao banco real (FK) — vira null e cria', async () => {
    responder((op) => {
      if (op.tabela === 'empresas') return { data: [] }; // tabela real vazia
      if (ehSonda(op)) return {}; // esquema completo (v4/v6/v10)
      if (op.acao === 'select' && op.filtros[0]?.[0] === 'id') return { data: linha(String(op.filtros[0][1])) };
      return {};
    });
    const criado = await criarRepositorioSupabase().criarChamado({
      titulo: 'Internet caindo toda hora', descricao: 'A internet cai toda hora desde ontem de manhã.',
      categoria: 'Rede', prioridade: 'media', departamento: 'Administrativo', anexos: [],
      empresaId: 'emp-vetor',
    }, usuario);
    const insert = ops().find((o) => o.acao === 'insert' && o.tabela === 'chamados')!;
    expect((insert.payload as { empresa_id: unknown }).empresa_id).toBeNull();
    expect(criado.id).toBe((insert.payload as { id: string }).id);
  });

  it('criarChamado: empresa que existe no banco real é mantida', async () => {
    responder((op) => {
      if (op.tabela === 'empresas') return { data: [{ id: 'emp-real-1' }] };
      if (ehSonda(op)) return {};
      if (op.acao === 'select' && op.filtros[0]?.[0] === 'id') return { data: linha(String(op.filtros[0][1])) };
      return {};
    });
    await criarRepositorioSupabase().criarChamado({
      titulo: 'Internet caindo toda hora', descricao: 'A internet cai toda hora desde ontem de manhã.',
      categoria: 'Rede', prioridade: 'media', departamento: 'Administrativo', anexos: [],
      empresaId: 'emp-real-1',
    }, usuario);
    const insert = ops().find((o) => o.acao === 'insert' && o.tabela === 'chamados')!;
    expect((insert.payload as { empresa_id: unknown }).empresa_id).toBe('emp-real-1');
  });

  it('criarChamado: FK recusada pelo servidor (23503) nomeia a causa, sem genérico', async () => {
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.acao === 'insert' && op.tabela === 'chamados')
        return { error: { code: '23503', message: 'insert or update on table "chamados" violates foreign key constraint "chamados_empresa_id_fkey"' } };
      return {};
    });
    await expect(criarRepositorioSupabase().criarChamado({
      titulo: 'Internet caindo toda hora', descricao: 'A internet cai toda hora desde ontem de manhã.',
      categoria: 'Rede', prioridade: 'media', departamento: 'Administrativo', anexos: [],
    }, usuario)).rejects.toThrow(/referência que não existe no servidor/);
  });
});


describe('avaliar e comentário público via atualização (onda 3)', () => {
  it('avaliar passa pela RPC avaliar_chamado (não por UPDATE direto)', async () => {
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.tabela === 'rpc:avaliar_chamado') return {};
      if (op.tabela === 'chamados' && op.acao === 'select') return { data: linha('c1', { satisfacao: 5, status: 'resolvido' }) };
      return {};
    });
    const repo = criarRepositorioSupabase();
    const salvo = await repo.avaliar(chamadoTeste({ id: 'c1' }), 5);
    expect(salvo.satisfacao).toBe(5);
    const rpc = ops().find((o) => o.tabela === 'rpc:avaliar_chamado');
    expect(rpc!.payload).toEqual({ p_chamado: 'c1', p_nota: 5 });
    expect(ops().some((o) => o.tabela === 'chamados' && o.acao === 'update')).toBe(false);
  });

  it('reflexo de problema ITIL: comentário público novo NÃO vira nota interna', async () => {
    responder((op) => {
      // Sondas v4/v10/v11 respondem que existem (sem erro).
      if (ehSonda(op)) return {};
      if (op.tabela === 'perfis') return { data: [{ id: 'u-tecnico', nome: 'Alex Ribeiro' }] };
      if (op.tabela === 'chamados' && op.acao === 'update') return { data: [{ id: 'c1', atualizado_em: V2 }] };
      if (op.tabela === 'chamados' && op.acao === 'select') return { data: linha('c1', { status: 'resolvido' }) };
      return {};
    });
    const anterior = chamadoTeste({ id: 'c1', status: 'aguardando_solicitante', atualizadoEm: V1 });
    const novo = {
      ...anterior,
      status: 'resolvido' as const,
      atualizadoEm: V2,
      comentarios: [{
        id: 'cm-pb-101-ch-1', autor: 'Alex Ribeiro', papel: 'tecnico' as const,
        texto: 'Resolvemos a causa deste problema (PB-101). Trocamos os roletes.',
        criadoEm: V2, automatico: true,
      }],
    };
    await criarRepositorioSupabase().atualizarChamado(novo, anterior);
    const insert = ops().find((o) => o.tabela === 'comentarios' && o.acao === 'insert');
    expect(insert).toBeTruthy();
    const linhas = insert!.payload as { interna: boolean; automatico: boolean; texto: string }[];
    expect(linhas).toHaveLength(1);
    expect(linhas[0]!.interna).toBe(false);
    expect(linhas[0]!.automatico).toBe(true);
  });
});

describe('conversão de e-mail/chat (v23, Onda 3 do sprint)', () => {
  const dadosConversao = {
    titulo: 'Computador não liga', descricao: 'O computador da recepção não liga desde cedo.',
    categoria: 'Hardware' as const, prioridade: 'alta' as const, departamento: 'Administrativo',
    anexos: [], solicitante: 'Fernanda Rocha', origem: 'email' as const,
    converterDe: 'email' as const, emailRemetente: 'fernanda@empresa.example',
  };

  it('com a v23, converte pela RPC e o dono é quem pediu (sem insert comum)', async () => {
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.tabela === 'rpc:criar_chamado_convertido')
        return { data: [{ chamado_id: 'c9', chamado_codigo: 'CH-2001', dono_id: 'u-fernanda', dono_nome: 'Fernanda Rocha', vinculado: true, ja_existia: false }] };
      if (op.tabela === 'chamados' && op.acao === 'select')
        return { data: linha(String(op.filtros[0]?.[1]), { solicitante: { nome: 'Fernanda Rocha' }, solicitante_id: 'u-fernanda' }) };
      return {};
    });
    const criado = await criarRepositorioSupabase().criarChamado(dadosConversao, usuario);
    expect(criado.solicitanteId).toBe('u-fernanda');
    expect(criado.solicitante).toBe('Fernanda Rocha');
    const rpc = ops().find((o) => o.tabela === 'rpc:criar_chamado_convertido');
    expect((rpc!.payload as { p_email: string }).p_email).toBe('fernanda@empresa.example');
    expect(ops().some((o) => o.tabela === 'chamados' && o.acao === 'insert')).toBe(false);
  });

  it('sem a v23 (RPC ausente), cai no insert comum no nome de quem converteu', async () => {
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.tabela === 'rpc:criar_chamado_convertido')
        return { error: { code: 'PGRST202', message: 'Could not find the function public.criar_chamado_convertido in the schema cache' } };
      if (op.tabela === 'chamados' && op.acao === 'select')
        return { data: linha(String(op.filtros[0]?.[1]), { solicitante: { nome: 'Alex Ribeiro' }, solicitante_id: 'u-tecnico' }) };
      return {};
    });
    const criado = await criarRepositorioSupabase().criarChamado(dadosConversao, usuario);
    expect(criado.solicitanteId).toBe('u-tecnico');
    const insert = ops().find((o) => o.tabela === 'chamados' && o.acao === 'insert');
    expect((insert!.payload as { solicitante_id: string }).solicitante_id).toBe('u-tecnico');
  });

  it('RPC recusa pela matriz: erro honesto e NENHUM insert comum furando', async () => {
    responder((op) => {
      if (ehSonda(op)) return { error: { message: 'x' } };
      if (op.tabela === 'rpc:criar_chamado_convertido')
        return { error: { message: 'A permissão email.gerenciar foi retirada do seu cargo na matriz de permissões.' } };
      return {};
    });
    await expect(criarRepositorioSupabase().criarChamado(dadosConversao, usuario))
      .rejects.toThrow(/retirada do seu cargo/);
    expect(ops().some((o) => o.tabela === 'chamados' && o.acao === 'insert')).toBe(false);
  });
});
