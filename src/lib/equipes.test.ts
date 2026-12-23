import { describe, expect, it } from 'vitest';
import { chamadoTeste } from './fabricaTeste';
import {
  EQUIPES_PADRAO,
  cargaPorEquipe,
  equipeDoChamado,
  equipePorCategoria,
  filaDaEquipe,
  transferirChamado,
  validarEquipe,
  type AtribuicaoEquipe,
} from './equipes';

const agora = new Date('2026-03-10T12:00:00.000Z');
const eqs = EQUIPES_PADRAO;

describe('fila padrão por categoria', () => {
  it('Rede cai em Infraestrutura, Sistemas em Sistemas, Windows no N1', () => {
    expect(equipePorCategoria(eqs, 'Rede')?.nome).toBe('Infraestrutura');
    expect(equipePorCategoria(eqs, 'Sistemas')?.nome).toBe('Sistemas');
    expect(equipePorCategoria(eqs, 'Windows')?.nome).toBe('Suporte N1');
  });

  it('categoria sem dono cai no N1; sem equipes, null', () => {
    const semOutro = eqs.map((e) => ({ ...e, categorias: e.categorias.filter((c) => c !== 'Outro') }));
    expect(equipePorCategoria(semOutro, 'Outro')?.id).toBe('eq-n1');
    expect(equipePorCategoria([], 'Rede')).toBeNull();
  });

  it('atribuição explícita vence a categoria; atribuição para equipe excluída volta ao padrão', () => {
    const c = chamadoTeste({ categoria: 'Rede' });
    const at: AtribuicaoEquipe[] = [{ chamadoId: c.id, equipeId: 'eq-sistemas', historico: [] }];
    expect(equipeDoChamado(c, eqs, at)?.nome).toBe('Sistemas');
    const orfa: AtribuicaoEquipe[] = [{ chamadoId: c.id, equipeId: 'eq-apagada', historico: [] }];
    expect(equipeDoChamado(c, eqs, orfa)?.nome).toBe('Infraestrutura');
  });

  it('filaDaEquipe filtra; null mostra todas', () => {
    const lista = [chamadoTeste({ categoria: 'Rede' }), chamadoTeste({ categoria: 'Windows' })];
    expect(filaDaEquipe(lista, 'eq-infra', eqs, [])).toHaveLength(1);
    expect(filaDaEquipe(lista, null, eqs, [])).toHaveLength(2);
  });
});

describe('transferência entre equipes', () => {
  const c = chamadoTeste({ categoria: 'Windows', codigo: 'CH-2000' });

  it('transfere com motivo e acumula histórico', () => {
    const r1 = transferirChamado(c, 'eq-infra', 'João', 'Parece problema de rede', eqs, [], agora);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.descricao).toBe('Transferido de Suporte N1 para Infraestrutura por João — Parece problema de rede');
    expect(equipeDoChamado(c, eqs, r1.atribuicoes)?.id).toBe('eq-infra');
    const r2 = transferirChamado(c, 'eq-sistemas', 'Rafael', 'É do ERP', eqs, r1.atribuicoes, agora);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.atribuicoes).toHaveLength(1);
    expect(r2.atribuicoes[0]!.historico.map((h) => [h.de, h.para])).toEqual([
      ['eq-n1', 'eq-infra'],
      ['eq-infra', 'eq-sistemas'],
    ]);
  });

  it('exige motivo, recusa destino igual ou inexistente', () => {
    expect(transferirChamado(c, 'eq-infra', 'João', ' ', eqs, [], agora)).toEqual({ ok: false, erro: expect.stringMatching(/motivo/) });
    expect(transferirChamado(c, 'eq-n1', 'João', 'mesma', eqs, [], agora)).toEqual({ ok: false, erro: expect.stringMatching(/já está/) });
    expect(transferirChamado(c, 'eq-x', 'João', 'x', eqs, [], agora).ok).toBe(false);
  });
});

describe('carga por equipe', () => {
  it('conta ativos, sem técnico, vencidos e distribui por técnico (membros sempre listados)', () => {
    const lista = [
      chamadoTeste({ categoria: 'Windows', tecnico: 'João Prudencio', criadoEm: '2026-03-10T11:00:00.000Z' }),
      // crítica aberta há 2 dias: vencida
      chamadoTeste({ categoria: 'Windows', prioridade: 'critica', tecnico: null, criadoEm: '2026-03-08T11:00:00.000Z' }),
      chamadoTeste({ categoria: 'Windows', status: 'fechado', tecnico: 'João Prudencio' }),
      chamadoTeste({ categoria: 'Rede', tecnico: 'Rafael Almeida', criadoEm: '2026-03-10T11:00:00.000Z' }),
    ];
    const [n1, infra, sist] = cargaPorEquipe(lista, eqs, [], agora);
    expect(n1).toMatchObject({ abertos: 2, semTecnico: 1, vencidos: 1 });
    expect(n1!.porTecnico).toEqual([
      { tecnico: 'João Prudencio', abertos: 1, vencidos: 0 },
      { tecnico: 'Beatriz Santos', abertos: 0, vencidos: 0 },
    ]);
    expect(infra).toMatchObject({ abertos: 1, vencidos: 0 });
    expect(sist).toMatchObject({ abertos: 0 });
    expect(sist!.porTecnico).toEqual([{ tecnico: 'Marina Costa', abertos: 0, vencidos: 0 }]);
  });
});

describe('validarEquipe', () => {
  it('nome obrigatório e único', () => {
    expect(validarEquipe({ id: 'n', nome: ' ' }, eqs)).toMatch(/nome/);
    expect(validarEquipe({ id: 'n', nome: 'sistemas' }, eqs)).toMatch(/Já existe/);
    expect(validarEquipe({ id: 'eq-sistemas', nome: 'Sistemas' }, eqs)).toBeNull();
  });
});
