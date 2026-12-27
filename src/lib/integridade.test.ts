// Integridade da gravação na conta real (v8.16, bloco C nº 6, 7 e 8).
import { describe, expect, it } from 'vitest';
import {
  ConflitoEdicaoError,
  MENSAGEM_CONFLITO,
  avisoDaGravacao,
  chaveOperacao,
  comAviso,
  criarReservaIds,
  decidirUpdateSemLinha,
  ehConflitoEdicao,
  ehPkDuplicada,
  instanteMicros,
  mesmoInstante,
  montarAviso,
  paginarComTeto,
  passoAuxiliar,
  textoListagemLimitada,
  uuidDeterministico,
} from './integridade';
import type { Chamado } from './domain';

/** Banco falso de N linhas ordenadas; registra os ranges pedidos. */
function bancoDe(n: number) {
  const pedidos: [number, number][] = [];
  let contagens = 0;
  return {
    pedidos,
    get contagens() { return contagens; },
    buscarPagina: async (de: number, ate: number) => {
      pedidos.push([de, ate]);
      return Array.from({ length: Math.max(0, Math.min(ate, n - 1) - de + 1) }, (_, i) => de + i);
    },
    contarTotal: async () => { contagens++; return n; },
  };
}

describe('paginarComTeto (nº 6)', () => {
  it('base menor que o teto: traz tudo, sem aviso e sem pagar a contagem', async () => {
    const b = bancoDe(1_234);
    const r = await paginarComTeto({ ...b, pagina: 500, teto: 5_000 });
    expect(r.linhas).toHaveLength(1_234);
    expect(r.linhas.at(-1)).toBe(1_233);
    expect(r.limitada).toBeNull();
    expect(b.pedidos).toEqual([[0, 499], [500, 999], [1000, 1499]]);
    expect(b.contagens).toBe(0);
  });

  it('base maior que o teto: para no teto e AVISA com o total (nunca corta calado)', async () => {
    const b = bancoDe(7_342);
    const r = await paginarComTeto({ ...b, pagina: 500, teto: 5_000 });
    expect(r.linhas).toHaveLength(5_000);
    expect(r.limitada).toEqual({ mostrados: 5_000, total: 7_342 });
    expect(b.pedidos).toHaveLength(10);
    expect(b.contagens).toBe(1);
    expect(textoListagemLimitada(r.limitada!)).toBe(
      'Mostrando os 5.000 chamados mais recentes de 7.342. Os mais antigos não foram carregados: busca, filtros, contagens e relatórios desta tela consideram só estes.',
    );
  });

  it('exatamente no teto: a contagem confirma que nada faltou', async () => {
    const r = await paginarComTeto({ ...bancoDe(5_000), pagina: 500, teto: 5_000 });
    expect(r.linhas).toHaveLength(5_000);
    expect(r.limitada).toBeNull();
  });

  it('contagem falhou: ainda avisa, sem inventar total', async () => {
    const b = bancoDe(6_000);
    const r = await paginarComTeto({ ...b, contarTotal: async () => { throw new Error('rede'); }, pagina: 500, teto: 5_000 });
    expect(r.limitada).toEqual({ mostrados: 5_000, total: null });
    expect(textoListagemLimitada(r.limitada!)).toMatch(/^Mostrando os 5\.000 chamados mais recentes\. /);
  });

  it('teto que não é múltiplo da página: última página pede só o que falta', async () => {
    const b = bancoDe(100);
    const r = await paginarComTeto({ ...b, pagina: 30, teto: 70 });
    expect(b.pedidos).toEqual([[0, 29], [30, 59], [60, 69]]);
    expect(r.limitada).toEqual({ mostrados: 70, total: 100 });
  });

  it('erro de página propaga (não vira lista parcial calada)', async () => {
    await expect(paginarComTeto({
      buscarPagina: async (de) => { if (de > 0) throw new Error('falhou'); return Array(500).fill(0); },
      contarTotal: async () => 1_000,
    })).rejects.toThrow('falhou');
  });
});

describe('trava otimista (nº 7)', () => {
  it('instante em microssegundos: mesmo instante em formatos diferentes', () => {
    expect(mesmoInstante('2026-12-27T10:00:00.123456+00:00', '2026-12-27T07:00:00.123456-03:00')).toBe(true);
    expect(mesmoInstante('2026-12-27T10:00:00.1+00:00', '2026-12-27T10:00:00.100000Z')).toBe(true);
    // Mesmo milissegundo, microssegundos diferentes: versões diferentes.
    expect(mesmoInstante('2026-12-27T10:00:00.123456+00:00', '2026-12-27T10:00:00.123457+00:00')).toBe(false);
    expect(mesmoInstante('2026-12-27T10:00:00+00:00', null)).toBe(false);
    expect(instanteMicros('não é data')).toBeNull();
  });

  it('0 linhas + releitura com versão nova = conflito', () => {
    expect(decidirUpdateSemLinha({ atualizado_em: '2026-12-27T10:05:00.000001+00:00' }, '2026-12-27T10:00:00+00:00')).toBe('conflito');
  });

  it('0 linhas + mesma versão = o RLS barrou: sem permissão', () => {
    expect(decidirUpdateSemLinha({ atualizado_em: '2026-12-27T10:00:00.5+00:00' }, '2026-12-27T10:00:00.500000+00:00')).toBe('sem_permissao');
  });

  it('0 linhas + releitura vazia = não existe ou não enxerga: sem permissão', () => {
    expect(decidirUpdateSemLinha(null, '2026-12-27T10:00:00+00:00')).toBe('sem_permissao');
  });

  it('erro de conflito é tipado e traz a mensagem simples', () => {
    const e = new ConflitoEdicaoError('c1');
    expect(ehConflitoEdicao(e)).toBe(true);
    expect(ehConflitoEdicao(new Error(MENSAGEM_CONFLITO))).toBe(false);
    expect(e.message).toBe('Este chamado mudou enquanto você editava. Recarregue para ver a versão nova — o que você escreveu continua aqui.');
    expect(e.chamadoId).toBe('c1');
  });
});

describe('idempotência e aviso pós-gravação (nº 8)', () => {
  it('PK duplicada só da própria tabela conta como "já gravado"', () => {
    expect(ehPkDuplicada({ code: '23505', message: 'duplicate key value violates unique constraint "comentarios_pkey"' }, 'comentarios')).toBe(true);
    expect(ehPkDuplicada({ code: '23505', message: 'x', details: 'Key (id)=(abc) already exists.' }, 'comentarios')).toBe(true);
    // Outra unique (ex.: código do chamado) é erro de verdade.
    expect(ehPkDuplicada({ code: '23505', message: 'duplicate key value violates unique constraint "chamados_codigo_key"', details: 'Key (codigo)=(CH-1) already exists.' }, 'chamados')).toBe(false);
    expect(ehPkDuplicada({ code: '42501', message: 'comentarios_pkey' }, 'comentarios')).toBe(false);
    expect(ehPkDuplicada(null, 'comentarios')).toBe(false);
  });

  it('reserva: nova tentativa da mesma operação reusa o id; concluída, libera', () => {
    let n = 0;
    const r = criarReservaIds({ gerar: () => `id-${++n}` });
    const chave = chaveOperacao('comentario', 'c1', 'u1', 'Olá');
    expect(r.reservar(chave)).toBe('id-1');
    expect(r.reservar(chave)).toBe('id-1'); // retry depois de timeout: mesmo id → PK acusa, não duplica
    expect(r.reservar(chaveOperacao('comentario', 'c1', 'u1', 'Outro texto'))).toBe('id-2');
    r.concluir(chave);
    expect(r.reservar(chave)).toBe('id-3'); // repetir de propósito depois de dar certo = outro registro
  });

  it('reserva expira (não guarda tentativa velha para sempre)', () => {
    let t = 0;
    let n = 0;
    const r = criarReservaIds({ validadeMs: 1_000, agora: () => t, gerar: () => `id-${++n}` });
    r.reservar('a');
    t = 2_000;
    expect(r.reservar('b')).toBe('id-2');
    expect(r.tamanho).toBe(1);
    expect(r.reservar('a')).toBe('id-3');
  });

  it('chave não colide por separador', () => {
    expect(chaveOperacao('a|b', 'c')).not.toBe(chaveOperacao('a', 'b|c'));
  });

  it('uuid determinístico: mesma entrada, mesmo id; formato uuid válido', async () => {
    const a = await uuidDeterministico('nota:c1:cm1');
    expect(a).toBe(await uuidDeterministico('nota:c1:cm1'));
    expect(a).not.toBe(await uuidDeterministico('nota:c2:cm1'));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('passo auxiliar: erro, exceção e timeout viram falha registrada; PK duplicada conta como gravado', async () => {
    const falhas: string[] = [];
    expect(await passoAuxiliar(falhas, 'ok', 'anexos', async () => ({ error: null }))).toBe(true);
    expect(await passoAuxiliar(falhas, 'dup', 'anexos', async () => ({ error: { code: '23505', message: '"anexos_pkey"' } }))).toBe(true);
    expect(await passoAuxiliar(falhas, 'as imagens não foram salvas', 'anexos', async () => ({ error: { code: '42501', message: 'rls' } }))).toBe(false);
    expect(await passoAuxiliar(falhas, 'o histórico não foi registrado', 'historico', async () => { throw new Error('timeout'); })).toBe(false);
    expect(falhas).toEqual(['as imagens não foram salvas', 'o histórico não foi registrado']);
    expect(montarAviso('Comentário publicado', falhas)).toBe('Comentário publicado, mas as imagens não foram salvas e o histórico não foi registrado.');
    expect(montarAviso('Comentário publicado', [])).toBeNull();
  });

  it('aviso anexado ao chamado devolvido, sem mexer no dado', () => {
    const c = { id: 'c1' } as Chamado;
    expect(avisoDaGravacao(c)).toBeNull();
    expect(comAviso(c, 'Alteração salva, mas X.')).toBe(c);
    expect(avisoDaGravacao(c)).toBe('Alteração salva, mas X.');
    expect(Object.keys(c)).toEqual(['id']);
    expect(avisoDaGravacao(comAviso({ id: 'c2' } as Chamado, null))).toBeNull();
  });
});
