import { describe, expect, it } from 'vitest';
import { local } from './fabricaTeste';
import {
  alertaAoApontar,
  apontamentosExemplo,
  chaveMes,
  contratoDoCliente,
  formatarMinutos,
  minutosDoChamado,
  nivelConsumo,
  novoApontamento,
  situacaoContrato,
  validarApontamento,
  validarContrato,
  type Apontamento,
  type Contrato,
} from './contratos';

const agora = local(2026, 3, 20, 15);
const contrato: Contrato = { id: 'ct', cliente: 'Financeiro', horasMes: 10 };
const ap = (minutos: number, em: Date, departamento = 'Financeiro', codigo = 'CH-1'): Apontamento => ({
  id: `a${Math.random()}`,
  chamadoCodigo: codigo,
  departamento,
  minutos,
  tecnico: 'João',
  em: em.toISOString(),
  descricao: 'x',
});

describe('apontamento', () => {
  it('valida minutos inteiros, limite de 12 h e descrição', () => {
    expect(validarApontamento(0, 'ok ok')).toMatch(/minutos/);
    expect(validarApontamento(1.5, 'ok ok')).toMatch(/inteiro/);
    expect(validarApontamento(721, 'ok ok')).toMatch(/12 horas/);
    expect(validarApontamento(30, ' ')).toMatch(/Descreva/);
    expect(validarApontamento(30, 'Troca do toner')).toBeNull();
  });

  it('novoApontamento grava quem, quando, quanto e o departamento do chamado', () => {
    const a = novoApontamento({ codigo: 'CH-9', departamento: 'Comercial' }, 45, '  Ajuste  ', 'Marina', agora);
    expect(a).toMatchObject({ chamadoCodigo: 'CH-9', departamento: 'Comercial', minutos: 45, tecnico: 'Marina', em: agora.toISOString(), descricao: 'Ajuste' });
  });

  it('minutosDoChamado soma só os do chamado', () => {
    expect(minutosDoChamado([ap(30, agora, 'F', 'CH-1'), ap(15, agora, 'F', 'CH-1'), ap(99, agora, 'F', 'CH-2')], 'CH-1')).toBe(45);
  });
});

describe('saldo do contrato no mês', () => {
  it('soma só o mês corrente e o cliente certo (sem diferenciar maiúsculas)', () => {
    const lista = [ap(300, local(2026, 3, 2, 10)), ap(60, local(2026, 2, 27, 10)), ap(120, local(2026, 3, 5), 'financeiro'), ap(500, agora, 'Comercial')];
    const s = situacaoContrato(contrato, lista, agora);
    expect(s).toMatchObject({ mes: '2026-03', usadoMin: 420, contratadoMin: 600, saldoMin: 180, nivel: 'ok' });
    expect(s.pct).toBeCloseTo(0.7);
  });

  it('níveis: 80% atenção, 100% esgotado; excedente deixa saldo negativo', () => {
    expect(nivelConsumo(479, 600)).toBe('ok');
    expect(nivelConsumo(480, 600)).toBe('atencao');
    expect(nivelConsumo(600, 600)).toBe('esgotado');
    expect(situacaoContrato(contrato, [ap(660, agora)], agora).saldoMin).toBe(-60);
    expect(nivelConsumo(0, 0)).toBe('ok');
    expect(nivelConsumo(5, 0)).toBe('esgotado');
  });

  it('chaveMes usa o relógio de São Paulo', () => {
    expect(chaveMes(local(2026, 1, 31, 23, 30))).toBe('2026-01');
  });
});

describe('alerta ao apontar', () => {
  it('avisa ao cruzar 80% e ao cruzar 100%, uma vez cada', () => {
    const antes = [ap(420, agora)];
    const a1 = alertaAoApontar(contrato, antes, ap(60, agora), agora);
    expect(a1?.nivel).toBe('atencao');
    expect(a1?.mensagem).toBe('Contrato de Financeiro chegou a 80% das horas do mês (saldo 2 h).');
    expect(alertaAoApontar(contrato, [...antes, ap(60, agora)], ap(30, agora), agora)).toBeNull();
    const a2 = alertaAoApontar(contrato, [ap(570, agora)], ap(60, agora), agora);
    expect(a2?.nivel).toBe('esgotado');
    expect(a2?.mensagem).toMatch(/esgotado: 10 h 30 min de 10 h \(105%\)/);
  });

  it('pular direto de ok para esgotado avisa esgotado', () => {
    expect(alertaAoApontar(contrato, [], ap(700, agora), agora)?.nivel).toBe('esgotado');
  });
});

describe('cadastro e formatação', () => {
  it('contratoDoCliente ignora caixa e espaços', () => {
    expect(contratoDoCliente([contrato], ' financeiro ')).toBe(contrato);
    expect(contratoDoCliente([contrato], 'RH')).toBeNull();
  });

  it('validarContrato', () => {
    expect(validarContrato({ id: 'n', cliente: '', horasMes: 5 }, [contrato])).toMatch(/cliente/);
    expect(validarContrato({ id: 'n', cliente: 'RH', horasMes: 0 }, [contrato])).toMatch(/Horas/);
    expect(validarContrato({ id: 'n', cliente: 'FINANCEIRO', horasMes: 5 }, [contrato])).toMatch(/Já existe/);
    expect(validarContrato({ id: 'ct', cliente: 'Financeiro', horasMes: 12 }, [contrato])).toBeNull();
  });

  it('formatarMinutos', () => {
    expect(formatarMinutos(45)).toBe('45 min');
    expect(formatarMinutos(120)).toBe('2 h');
    expect(formatarMinutos(90)).toBe('1 h 30 min');
    expect(formatarMinutos(-60)).toBe('−1 h');
  });

  it('exemplos da demo ficam no mês corrente e nunca no futuro', () => {
    const lista = apontamentosExemplo(local(2026, 3, 1, 10));
    expect(lista.length).toBeGreaterThan(3);
    for (const a of lista) {
      expect(chaveMes(new Date(a.em))).toBe('2026-03');
      expect(new Date(a.em).getTime()).toBeLessThanOrEqual(local(2026, 3, 1, 10).getTime());
    }
  });
});
