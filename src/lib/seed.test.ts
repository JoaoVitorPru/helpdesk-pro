import { describe, expect, it } from 'vitest';
import { STATUS_LIST, estadoSla, slaPausado } from './domain';
import { ativosExemplo } from './ativos';
import { comentariosVisiveis } from './fila';
import { TECNICOS, chamadosSeed } from './seed';

/**
 * A demo conta uma história coerente para a apresentação (onda 4):
 * todos os status aparecem, há SLA em risco e vencido, pausa aguardando
 * solicitante, nota interna que o solicitante não vê e datas relativas
 * sem contradição (comentário/histórico dentro da vida do chamado).
 */
describe('seed da demonstração (história coerente)', () => {
  const seed = chamadosSeed();
  const agora = new Date();
  const porCodigo = (codigo: string) => seed.find((c) => c.codigo === codigo)!;

  it('mantém 20 chamados e mostra todos os status', () => {
    expect(seed).toHaveLength(20);
    expect(new Set(seed.map((c) => c.status))).toEqual(new Set(STATUS_LIST));
  });

  it('datas relativas coerentes: nada antes da abertura nem depois da última atualização', () => {
    for (const c of seed) {
      const criado = new Date(c.criadoEm).getTime();
      const atualizado = new Date(c.atualizadoEm).getTime();
      expect(atualizado).toBeGreaterThanOrEqual(criado);
      if (c.resolvidoEm) {
        expect(new Date(c.resolvidoEm).getTime()).toBeGreaterThanOrEqual(criado);
        expect(new Date(c.resolvidoEm).getTime()).toBeLessThanOrEqual(atualizado);
      }
      for (const item of [...c.comentarios, ...c.historico]) {
        const t = new Date(item.criadoEm).getTime();
        expect(t).toBeGreaterThanOrEqual(criado);
        expect(t).toBeLessThanOrEqual(atualizado);
      }
      // Demo nasce viva: tudo com menos de ~30 dias, exceto o fechado
      // antigo (CH-1033) que exemplifica a retenção LGPD de 12 meses.
      if (c.codigo === 'CH-1033') {
        expect(c.status).toBe('fechado');
        expect(agora.getTime() - atualizado).toBeGreaterThan(365 * 24 * 60 * 60 * 1000);
      } else {
        expect(agora.getTime() - criado).toBeLessThan(30 * 24 * 60 * 60 * 1000);
      }
    }
  });

  it('SLA variado: há chamado em risco, vencido e dentro do prazo', () => {
    const estados = seed
      .filter((c) => c.status === 'aberto' || c.status === 'em_atendimento')
      .map((c) => estadoSla(c, agora));
    expect(estados).toContain('risco');
    expect(estados).toContain('vencido');
    expect(estados).toContain('dentro');
  });

  it('pausa aguardando solicitante com relógio de SLA parado (CH-1046)', () => {
    const c = porCodigo('CH-1046');
    expect(c.status).toBe('aguardando_solicitante');
    expect(c.pausasSla).toHaveLength(1);
    expect(c.pausasSla![0].fim).toBeNull();
    expect(slaPausado(c, agora)).toBe(true);
  });

  it('nota interna existe e o solicitante não a vê (CH-1045)', () => {
    const c = porCodigo('CH-1045');
    expect(c.comentarios.some((m) => m.interna)).toBe(true);
    const doSolicitante = comentariosVisiveis(c.comentarios, 'solicitante');
    expect(doSolicitante.some((m) => m.interna)).toBe(false);
    expect(comentariosVisiveis(c.comentarios, 'tecnico').some((m) => m.interna)).toBe(true);
  });

  it('Fernanda (solicitante da demo): mesmo departamento, um em atendimento e um aguardando avaliação', () => {
    const dela = seed.filter((c) => c.solicitante === 'Fernanda Rocha');
    expect(new Set(dela.map((c) => c.departamento))).toEqual(new Set(['Financeiro']));
    expect(dela.some((c) => c.status === 'em_atendimento')).toBe(true);
    expect(dela.some((c) => c.status === 'resolvido' && !c.satisfacao)).toBe(true);
  });

  it('cada pessoa tem um departamento só e técnico é da equipe (Onda 5)', () => {
    const departamentoPorPessoa = new Map<string, string>();
    for (const c of seed) {
      const conhecido = departamentoPorPessoa.get(c.solicitante);
      if (conhecido) expect(c.departamento, c.codigo).toBe(conhecido);
      else departamentoPorPessoa.set(c.solicitante, c.departamento);
      if (c.tecnico) expect(TECNICOS, c.codigo).toContain(c.tecnico);
    }
  });

  it('ativo vinculado conta a mesma história do chamado (Onda 5)', () => {
    const ativos = new Map(ativosExemplo().map((a) => [a.id, a]));
    for (const c of seed) {
      if (!c.ativoId) continue;
      const ativo = ativos.get(c.ativoId);
      expect(ativo, c.codigo).toBeDefined();
      // Ativo de uma pessoa: é o solicitante, no mesmo departamento.
      // Ativo compartilhado de setor (impressora do andar, switch) pode
      // pertencer a outro departamento — quem relata não é o dono.
      if (ativo!.responsavel === c.solicitante) {
        expect(ativo!.departamento, c.codigo).toBe(c.departamento);
      }
    }
    // Nenhum ativo de pessoa aponta para departamento diferente do dela.
    const departamentoPorPessoa = new Map(seed.map((c) => [c.solicitante, c.departamento]));
    for (const ativo of ativos.values()) {
      const departamento = departamentoPorPessoa.get(ativo.responsavel);
      if (departamento) expect(ativo.departamento, ativo.id).toBe(departamento);
    }
  });
});
