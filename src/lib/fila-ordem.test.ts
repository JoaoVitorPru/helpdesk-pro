import { describe, expect, it } from 'vitest';
import { FILTROS_VAZIOS, estadoSla, filtrarChamados, ordenarChamados, slaRestanteMs } from './domain';
import { agruparPorStatus } from './fluxo';
import { chamadoTeste } from './fabricaTeste';

// SLA corrido padrão: crítica 4 h, alta 8 h, média 24 h, baixa 72 h.
const AGORA = new Date('2026-12-22T12:00:00.000Z');
const H = 3_600_000;
const ha = (horas: number) => new Date(AGORA.getTime() - horas * H).toISOString();
const ids = (l: { id: string }[]) => l.map((c) => c.id);

describe('ordem padrão da fila (SLA mais perto)', () => {
  it('vencido antes de em risco antes de folgado', () => {
    const folgado = chamadoTeste({ id: 'folgado', criadoEm: ha(2) }); // média: resta 22 h
    const risco = chamadoTeste({ id: 'risco', criadoEm: ha(20) }); // resta 4 h (83% consumido)
    const vencido = chamadoTeste({ id: 'vencido', criadoEm: ha(30) }); // venceu há 6 h
    expect(estadoSla(risco, AGORA)).toBe('risco');
    expect(estadoSla(vencido, AGORA)).toBe('vencido');
    expect(estadoSla(folgado, AGORA)).toBe('dentro');
    expect(ids(ordenarChamados([folgado, risco, vencido], 'sla', AGORA))).toEqual(['vencido', 'risco', 'folgado']);
  });

  it('prioridade não fura o prazo: vencido de prioridade baixa vem antes de crítico novo', () => {
    const folgadoCritico = chamadoTeste({ id: 'folgado', prioridade: 'critica', criadoEm: ha(0.5) }); // resta 3,5 h
    const emRisco = chamadoTeste({ id: 'risco', prioridade: 'media', criadoEm: ha(20) }); // resta 4 h... risco (≥75%)
    const vencido = chamadoTeste({ id: 'vencido', prioridade: 'baixa', criadoEm: ha(80) }); // venceu há 8 h
    const r = ordenarChamados([folgadoCritico, emRisco, vencido], 'sla', AGORA);
    expect(ids(r)).toEqual(['vencido', 'folgado', 'risco']);
    // Pelo prazo restante: o crítico novo (3,5 h) vence antes do médio em risco (4 h).
    expect(slaRestanteMs(folgadoCritico, AGORA)! / H).toBeCloseTo(3.5);
    expect(slaRestanteMs(emRisco, AGORA)! / H).toBeCloseTo(4);
  });

  it('vencido há mais tempo vem primeiro; dentro da mesma prioridade, o mais antigo antes do mais novo', () => {
    const novo = chamadoTeste({ id: 'novo', criadoEm: ha(1) });
    const antigo = chamadoTeste({ id: 'antigo', criadoEm: ha(10) });
    const vencidoHaPouco = chamadoTeste({ id: 'v1', criadoEm: ha(25) });
    const vencidoHaMuito = chamadoTeste({ id: 'v2', criadoEm: ha(50) });
    expect(ids(ordenarChamados([novo, vencidoHaPouco, antigo, vencidoHaMuito], 'sla', AGORA))).toEqual(['v2', 'v1', 'antigo', 'novo']);
  });

  it('mesmo prazo restante: desempata pelo mais antigo', () => {
    // Crítico de 3 h atrás e médio de 23 h atrás: os dois têm 1 h de prazo.
    const critico = chamadoTeste({ id: 'critico', prioridade: 'critica', criadoEm: ha(3) });
    const medio = chamadoTeste({ id: 'medio', prioridade: 'media', criadoEm: ha(23) });
    expect(ids(ordenarChamados([critico, medio], 'sla', AGORA))).toEqual(['medio', 'critico']);
  });

  it('resolvidos/fechados nunca furam os ativos, em nenhuma ordem', () => {
    const resolvidoAgora = chamadoTeste({ id: 'res', status: 'resolvido', criadoEm: ha(200), resolvidoEm: ha(0.1), atualizadoEm: ha(0.1) });
    const fechado = chamadoTeste({ id: 'fec', status: 'fechado', prioridade: 'critica', criadoEm: ha(300), resolvidoEm: ha(1), atualizadoEm: ha(1) });
    const ativoFolgado = chamadoTeste({ id: 'ativo', prioridade: 'baixa', criadoEm: ha(0.1), atualizadoEm: ha(5) });
    for (const ordem of ['sla', 'antigos', 'novos', 'prioridade', 'atualizados'] as const) {
      expect(ordenarChamados([resolvidoAgora, fechado, ativoFolgado], ordem, AGORA)[0].id, ordem).toBe('ativo');
    }
    // Entre os encerrados (ordem padrão): o resolvido mais recentemente primeiro.
    expect(ids(ordenarChamados([fechado, resolvidoAgora, ativoFolgado], 'sla', AGORA))).toEqual(['ativo', 'res', 'fec']);
  });

  it('sem prazo calculável (abertura inválida) não some e não sobe para o topo', () => {
    const invalido = chamadoTeste({ id: 'invalido', criadoEm: 'lixo' });
    const folgado = chamadoTeste({ id: 'folgado', prioridade: 'baixa', criadoEm: ha(1) });
    const encerrado = chamadoTeste({ id: 'enc', status: 'resolvido', criadoEm: ha(5), resolvidoEm: ha(1) });
    expect(slaRestanteMs(invalido, AGORA)).toBeNull();
    expect(ids(ordenarChamados([invalido, encerrado, folgado], 'sla', AGORA))).toEqual(['folgado', 'invalido', 'enc']);
  });

  it('aguardando o solicitante usa o prazo pausado (o que resta quando a pausa começou)', () => {
    // Média de 30 h atrás, pausado há 10 h: consumiu 20 h, restam 4 h (congeladas).
    const pausado = chamadoTeste({
      id: 'pausado', status: 'aguardando_solicitante', criadoEm: ha(30), pausasSla: [{ inicio: ha(10), fim: null }],
    });
    const restam5 = chamadoTeste({ id: 'r5', criadoEm: ha(19) });
    expect(slaRestanteMs(pausado, AGORA)! / H).toBeCloseTo(4);
    expect(ids(ordenarChamados([restam5, pausado], 'sla', AGORA))).toEqual(['pausado', 'r5']);
  });

  it('filtrarChamados usa a ordem padrão (antes: prioridade e o mais NOVO primeiro)', () => {
    const novoAlta = chamadoTeste({ id: 'novoAlta', prioridade: 'alta', criadoEm: ha(0.5) });
    const antigoAlta = chamadoTeste({ id: 'antigoAlta', prioridade: 'alta', criadoEm: ha(6) });
    expect(ids(filtrarChamados([novoAlta, antigoAlta], FILTROS_VAZIOS, undefined, AGORA))).toEqual(['antigoAlta', 'novoAlta']);
  });
});

describe('outras ordens do seletor', () => {
  const a = chamadoTeste({ id: 'a', prioridade: 'baixa', criadoEm: ha(30), atualizadoEm: ha(1) });
  const b = chamadoTeste({ id: 'b', prioridade: 'critica', criadoEm: ha(1), atualizadoEm: ha(0.5) });
  const c = chamadoTeste({ id: 'c', prioridade: 'critica', criadoEm: ha(2), atualizadoEm: ha(2) });
  it('Mais antigos / Mais novos / Atualizados há pouco', () => {
    expect(ids(ordenarChamados([b, a, c], 'antigos', AGORA))).toEqual(['a', 'c', 'b']);
    expect(ids(ordenarChamados([a, c, b], 'novos', AGORA))).toEqual(['b', 'c', 'a']);
    expect(ids(ordenarChamados([a, c, b], 'atualizados', AGORA))).toEqual(['b', 'a', 'c']);
  });
  it('Prioridade: crítica primeiro; empate pelo prazo restante (o mais antigo vence antes)', () => {
    expect(ids(ordenarChamados([a, b, c], 'prioridade', AGORA))).toEqual(['c', 'b', 'a']);
  });
});

describe('quadro (kanban)', () => {
  it('cada coluna mantém a mesma ordem da lista', () => {
    const novo = chamadoTeste({ id: 'novo', criadoEm: ha(1) });
    const vencido = chamadoTeste({ id: 'vencido', criadoEm: ha(40) });
    const outroStatus = chamadoTeste({ id: 'em', status: 'em_atendimento', criadoEm: ha(3) });
    const colunas = agruparPorStatus(ordenarChamados([novo, outroStatus, vencido], 'sla', AGORA));
    expect(ids(colunas.aberto)).toEqual(['vencido', 'novo']);
    expect(ids(colunas.em_atendimento)).toEqual(['em']);
  });
});
