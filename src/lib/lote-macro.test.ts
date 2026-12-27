import { describe, expect, it } from 'vitest';
import { chamadoTeste } from './fabricaTeste';
import type { Chamado } from './domain';
import { MIN_SOLUCAO, aplicarLote, executarLote, loteExigeSolucao, previaLote, textoSolucaoLote, validarSolucaoLote } from './onda2';
import { MACROS_PADRAO, aplicarMacro, executarMacro } from './macros';

const agora = new Date('2026-03-09T13:00:00.000Z');
const eu = { nome: 'Marina Costa', id: 'u-marina' };

/** Repositório de mentira que registra a ORDEM das chamadas. */
function repo(chamados: Chamado[], falhaComentario: Set<string> = new Set()) {
  const banco = new Map(chamados.map((c) => [c.id, c]));
  const passos: string[] = [];
  return {
    banco,
    passos,
    atual: (id: string) => banco.get(id) ?? null,
    comentar: async (c: Chamado, texto: string) => {
      passos.push(`comentar:${c.codigo}`);
      if (falhaComentario.has(c.codigo)) throw new Error('sem conexão');
      const novo = { ...c, comentarios: [...c.comentarios, { id: `cm-${c.id}`, autor: eu.nome, papel: 'tecnico' as const, texto, criadoEm: agora.toISOString() }] };
      banco.set(c.id, novo);
      return novo;
    },
    salvar: async (novo: Chamado, anterior: Chamado) => {
      passos.push(`salvar:${novo.codigo}:${novo.status}`);
      expect(anterior.id).toBe(novo.id);
      banco.set(novo.id, novo);
      return novo;
    },
  };
}

describe('lote: resolver/fechar pede a solução, como o individual', () => {
  const emAt = (codigo: string) => chamadoTeste({ id: codigo, codigo, status: 'em_atendimento', tecnico: 'Marina Costa' });

  it('regra pura: só resolver/fechar exigem; mínimo de 5 caracteres', () => {
    expect(loteExigeSolucao({ status: 'resolvido' })).toBe(true);
    expect(loteExigeSolucao({ status: 'fechado' })).toBe(true);
    expect(loteExigeSolucao({ status: 'em_atendimento' })).toBe(false);
    expect(loteExigeSolucao({})).toBe(false);
    expect(MIN_SOLUCAO).toBe(5);
    expect(validarSolucaoLote({ status: 'resolvido' })).toMatch(/pelo menos 5/);
    expect(validarSolucaoLote({ status: 'resolvido', solucao: '  abc  ' })).toMatch(/pelo menos 5/);
    expect(validarSolucaoLote({ status: 'resolvido', solucao: 'troca' })).toBeNull();
    expect(textoSolucaoLote('  troquei o cabo ')).toBe('Solução: troquei o cabo');
  });

  it('sem solução, aplicarLote não muda NADA (nem prioridade do mesmo lote)', () => {
    const r = aplicarLote([emAt('CH-1'), emAt('CH-2')], { status: 'resolvido', prioridade: 'alta' });
    expect(r.alterados).toEqual([]);
    expect(r.ignorados.map((i) => i.codigo)).toEqual(['CH-1', 'CH-2']);
  });

  it('prévia mostra quantos e quais vão mudar e quem fica de fora', () => {
    const aberto = chamadoTeste({ codigo: 'CH-9', status: 'aberto' }); // aberto não vai direto para resolvido
    const p = previaLote([emAt('CH-1'), aberto, emAt('CH-2')], { status: 'resolvido' });
    expect(p.vaoMudar).toEqual(['CH-1', 'CH-2']);
    expect(p.ficamDeFora).toEqual([{ codigo: 'CH-9', motivo: 'não pode ir de Aberto para Resolvido' }]);
  });

  it('com solução: comenta ANTES de resolver, em cada chamado; solução vira comentário público', async () => {
    const r = repo([emAt('CH-1'), emAt('CH-2')]);
    const exec = await executarLote([r.banco.get('CH-1')!, r.banco.get('CH-2')!], { status: 'resolvido', solucao: 'troquei o cabo' }, r);
    expect(r.passos).toEqual(['comentar:CH-1', 'salvar:CH-1:resolvido', 'comentar:CH-2', 'salvar:CH-2:resolvido']);
    expect(exec.salvos).toHaveLength(2);
    expect(exec.solucoes).toBe(2);
    const salvo = r.banco.get('CH-1')!;
    expect(salvo.status).toBe('resolvido');
    expect(salvo.comentarios.at(-1)).toMatchObject({ texto: 'Solução: troquei o cabo', papel: 'tecnico' });
    expect(salvo.comentarios.at(-1)!.interna).toBeFalsy();
  });

  it('comentário falhou num chamado: ele NÃO é resolvido; os outros seguem', async () => {
    const r = repo([emAt('CH-1'), emAt('CH-2')], new Set(['CH-1']));
    const exec = await executarLote([r.banco.get('CH-1')!, r.banco.get('CH-2')!], { status: 'resolvido', solucao: 'troquei o cabo' }, r);
    expect(r.passos).toEqual(['comentar:CH-1', 'comentar:CH-2', 'salvar:CH-2:resolvido']);
    expect(r.banco.get('CH-1')!.status).toBe('em_atendimento');
    expect(exec.ignorados).toEqual([{ codigo: 'CH-1', motivo: 'a solução não foi registrada (sem conexão); o status não mudou' }]);
  });

  it('sem solução, executarLote não comenta nem salva', async () => {
    const r = repo([emAt('CH-1')]);
    const exec = await executarLote([r.banco.get('CH-1')!], { status: 'fechado' }, r);
    expect(r.passos).toEqual([]);
    expect(exec.salvos).toEqual([]);
  });

  it('outros status em lote continuam sem pedir solução (nem comentar)', async () => {
    const r = repo([emAt('CH-1')]);
    await executarLote([r.banco.get('CH-1')!], { status: 'aguardando_solicitante' }, r);
    expect(r.passos).toEqual(['salvar:CH-1:aguardando_solicitante']);
  });
});

describe('macro: comentário ANTES do status', () => {
  const resolvida = MACROS_PADRAO.find((m) => m.id === 'mc-resolvido-confirmar')!; // texto + status Resolvido
  const base = () => chamadoTeste({ id: 'm1', codigo: 'CH-50', status: 'em_atendimento', tecnico: eu.nome, solicitante: 'Fernanda Rocha' });

  function deps(falhar = false) {
    const passos: string[] = [];
    return {
      passos,
      comentar: async (c: Chamado, texto: string) => {
        passos.push('comentar');
        if (falhar) return null;
        return { ...c, comentarios: [...c.comentarios, { id: 'cm', autor: eu.nome, papel: 'tecnico' as const, texto, criadoEm: agora.toISOString() }] };
      },
      salvar: async (novo: Chamado, anterior: Chamado) => {
        passos.push(`salvar:${novo.status}`);
        // A base já é a versão comentada: a gravação não reenvia o comentário.
        expect(anterior.comentarios).toHaveLength(1);
        return novo;
      },
    };
  }

  it('enviar em 1 clique: comenta, depois resolve sobre a versão comentada', async () => {
    const d = deps();
    const exec = await executarMacro(base(), resolvida, eu, true, d, agora);
    expect(d.passos).toEqual(['comentar', 'salvar:resolvido']);
    expect(exec.etapa).toBe('ok');
    expect(exec.resultado.chamado.comentarios).toHaveLength(1);
  });

  it('comentário falhou: status não muda e a etapa diz isso', async () => {
    const d = deps(true);
    const exec = await executarMacro(base(), resolvida, eu, true, d, agora);
    expect(d.passos).toEqual(['comentar']);
    expect(exec.etapa).toBe('comentario_falhou');
    expect(exec.textoParaRevisar).toMatch(/apliquei a correção no CH-50/);
  });

  it('texto para revisar (sem enviar): não resolve agora — resolver sem explicação não sai pela macro', async () => {
    const passos: string[] = [];
    const exec = await executarMacro(base(), resolvida, eu, false, {
      comentar: async () => { passos.push('comentar'); return null; },
      salvar: async (n) => { passos.push(`salvar:${n.status}`); return n; },
    }, agora);
    expect(passos).toEqual([]); // nada a gravar: a única ação era resolver
    expect(exec.resultado.ignoradas[0]).toMatch(/status Resolvido \(envie o texto primeiro/);
    expect(exec.textoParaRevisar).toMatch(/CH-50/);
  });

  it('macro só de ações com status Resolvido e sem texto não resolve', () => {
    const r = aplicarMacro(base(), { id: 'x', nome: 'Só resolve', texto: '', acoes: { status: 'resolvido' } }, eu, agora, { adiarEncerramento: true });
    expect(r.chamado.status).toBe('em_atendimento');
    expect(r.ignoradas[0]).toMatch(/não tem texto/);
  });

  it('ações que não encerram seguem valendo na revisão (ex.: "Recebido": atribuir + em atendimento)', async () => {
    const recebido = MACROS_PADRAO.find((m) => m.id === 'mc-recebido')!;
    const aberto = chamadoTeste({ status: 'aberto', solicitante: 'Fernanda Rocha' });
    const salvos: string[] = [];
    await executarMacro(aberto, recebido, eu, false, {
      comentar: async () => null,
      salvar: async (n) => { salvos.push(`${n.status}:${n.tecnico}`); return n; },
    }, agora);
    expect(salvos).toEqual(['em_atendimento:Marina Costa']);
  });
});
