// Sincronização v16 (v8.8): mescla de 3 vias sem descartar edição não
// enviada, sem ressuscitar apagado remoto, matriz de cargos espelhando a
// RLS e paginação real acima de 1.000 linhas sem truncamento silencioso.
import { describe, expect, it } from 'vitest';
import { paginarBanco, podeEnviarParte, type UsuarioSync } from './sincronizacao';
import { baseDaParte, chaveItemV16, hashItemV16, mesclarParteV16 } from './sincronizacaoV16';

const ativo = (id: string, modelo: string) => ({ id, patrimonio: id.toUpperCase(), modelo });

describe('mescla de 3 vias', () => {
  it('primeira sincronização: banco manda no comum, só-local sobe', () => {
    const local = [ativo('a1', 'local'), ativo('a2', 'novo')];
    const remoto = [ativo('a1', 'banco')];
    const m = mesclarParteV16('ativos', local, remoto, undefined);
    expect(m.valor).toEqual([ativo('a1', 'banco'), ativo('a2', 'novo')]);
    expect(m.enviar).toBe(true);
    expect(m.conflitos).toBe(0);
  });

  it('edição local não enviada não é descartada pela carga', () => {
    const base = baseDaParte('ativos', [ativo('a1', 'original')]);
    const m = mesclarParteV16('ativos', [ativo('a1', 'editado local')], [ativo('a1', 'original')], base);
    expect(m.valor).toEqual([ativo('a1', 'editado local')]);
    expect(m.enviar).toBe(true);
    expect(m.conflitos).toBe(0);
  });

  it('mudança só no banco desce; dos dois lados, local vence com conflito', () => {
    const base = baseDaParte('ativos', [ativo('a1', 'original'), ativo('a2', 'original')]);
    const m = mesclarParteV16(
      'ativos',
      [ativo('a1', 'original'), ativo('a2', 'local')],
      [ativo('a1', 'banco'), ativo('a2', 'banco')],
      base,
    );
    expect(m.valor).toEqual([ativo('a1', 'banco'), ativo('a2', 'local')]);
    expect(m.enviar).toBe(true);
    expect(m.conflitos).toBe(1);
  });

  it('apagado no banco não ressuscita; novo local sobe; remoção pendente some da carga', () => {
    const base = baseDaParte('ativos', [ativo('a1', 'x'), ativo('a2', 'y')]);
    const m = mesclarParteV16(
      'ativos',
      [ativo('a1', 'x'), ativo('a2', 'y'), ativo('a3', 'novo')],
      [ativo('a1', 'x')],
      base,
    );
    expect(m.valor).toEqual([ativo('a1', 'x'), ativo('a3', 'novo')]);
    expect(m.enviar).toBe(true);

    const m2 = mesclarParteV16('ativos', [ativo('a1', 'x')], [ativo('a1', 'x'), ativo('a2', 'y')], base, {
      idsApagando: new Set(['a2']),
    });
    expect(m2.valor).toEqual([ativo('a1', 'x')]);
  });

  it('configuração: padrão de fábrica perde para o banco; edição real vence com aviso', () => {
    const local = { modo: 'corrido', expediente: { dias: [1], inicio: 480, fim: 1080, feriados: [] } };
    const remoto = { modo: 'comercial', expediente: { dias: [1], inicio: 480, fim: 1080, feriados: [] } };
    const padrao = mesclarParteV16('politica', local, remoto, undefined, { configLocalPadrao: true });
    expect(padrao.valor).toEqual(remoto);
    expect(padrao.enviar).toBe(false);
    const editada = mesclarParteV16('politica', local, remoto, undefined, { configLocalPadrao: false });
    expect(editada.valor).toEqual(local);
    expect(editada.enviar).toBe(true);
    expect(editada.conflitos).toBe(1);
  });

  it('chave natural de log ignora o id volátil no hash', () => {
    const a = { id: 'ex-local', regraNome: 'R', chamadoCodigo: 'CH-1', em: '2026-12-24T10:00:00Z', efeitos: [] };
    const b = { ...a, id: '11111111-2222-3333-4444-555555555555' };
    expect(chaveItemV16('execucoes', a)).toBe(chaveItemV16('execucoes', b));
    expect(hashItemV16('execucoes', a)).toBe(hashItemV16('execucoes', b));
  });
});

describe('matriz de cargos (espelho da RLS v15/v16)', () => {
  const u = (cargo: string, papel: UsuarioSync['papel'] = 'tecnico'): UsuarioSync =>
    ({ id: 'u1', nome: 'Teste', papel, cargo });

  it('auditor nunca escreve cadastro, mas o pessoal é dele', () => {
    for (const parte of ['equipes', 'ativos', 'macros', 'onda3', 'onda4', 'auditoria', 'cargos'])
      expect(podeEnviarParte(u('auditor'), parte)).toBe(false);
    expect(podeEnviarParte(u('auditor'), 'filtros')).toBe(true);
    expect(podeEnviarParte(u('auditor'), 'voto')).toBe(true);
  });

  it('gestão escreve configuração; técnico e atendente têm o recorte deles', () => {
    expect(podeEnviarParte(u('admin'), 'cargos')).toBe(true);
    expect(podeEnviarParte(u('tecnico_senior'), 'cargos')).toBe(false);
    expect(podeEnviarParte(u('tecnico_senior'), 'equipes')).toBe(true);
    expect(podeEnviarParte(u('tecnico'), 'equipes')).toBe(false);
    expect(podeEnviarParte(u('tecnico'), 'ativos')).toBe(true);
    expect(podeEnviarParte(u('atendente'), 'ativos')).toBe(false);
    expect(podeEnviarParte(u('atendente'), 'caixa')).toBe(false); // caixa é email.gerenciar (onda 3)
    expect(podeEnviarParte(u('atendente'), 'atribuicoes')).toBe(true);
    expect(podeEnviarParte(u('tecnico'), 'macros')).toBe(true);
    expect(podeEnviarParte(u('tecnico'), 'webhooks')).toBe(false);
    expect(podeEnviarParte(u('tecnico'), 'backups')).toBe(false);
  });

  it('solicitante só o próprio: onda3, conversas, auditoria e pessoal', () => {
    const s = u('solicitante', 'solicitante');
    expect(podeEnviarParte(s, 'onda3')).toBe(true);
    expect(podeEnviarParte(s, 'conversas')).toBe(true);
    expect(podeEnviarParte(s, 'filtros')).toBe(true);
    expect(podeEnviarParte(s, 'equipes')).toBe(false);
    expect(podeEnviarParte(s, 'servicos')).toBe(false);
    expect(podeEnviarParte(s, 'politica')).toBe(false);
  });
});

describe('paginação real', () => {
  it('busca todas as páginas acima de 1.000 linhas', async () => {
    const total = 2_350;
    const paginas: [number, number][] = [];
    const linhas = await paginarBanco(async (de, ate) => {
      paginas.push([de, ate]);
      return Array.from({ length: Math.max(0, Math.min(ate + 1, total) - de) }, (_, i) => de + i);
    });
    expect(linhas).toHaveLength(total);
    expect(paginas).toEqual([[0, 499], [500, 999], [1000, 1499], [1500, 1999], [2000, 2499]]);
  });

  it('teto atingido com página cheia é erro honesto, não corte silencioso', async () => {
    await expect(
      paginarBanco(async (de, ate) => Array.from({ length: ate - de + 1 }, (_, i) => de + i), { teto: 1000 }),
    ).rejects.toThrow(/truncar/);
  });

  it('limite explícito é janela por desenho (logs recentes)', async () => {
    const linhas = await paginarBanco(
      async (de, ate) => Array.from({ length: ate - de + 1 }, (_, i) => de + i),
      { limite: 300 },
    );
    expect(linhas).toHaveLength(300);
  });
});
