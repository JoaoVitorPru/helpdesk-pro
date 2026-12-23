import { describe, expect, it } from 'vitest';
import {
  aprovacaoDoChamado,
  bloqueioPorAprovacao,
  criarAprovacao,
  decidirEtapa,
  estadoAprovacao,
  etapaAtual,
  pendentesDeAprovacao,
  resumoAprovacao,
  statusBloqueados,
  tipoAprovacaoDoServico,
  type Aprovacao,
} from './aprovacoes';

const agora = new Date('2026-03-10T12:00:00.000Z');

function aprovar(a: Aprovacao, por = 'Gestora'): Aprovacao {
  const r = decidirEtapa(a, 'aprovada', por, '', agora);
  if (!r.ok) throw new Error(r.erro);
  return r.aprovacao;
}

describe('criação e tipos', () => {
  it('compra tem 2 etapas (gestor → financeiro); acesso tem 1', () => {
    expect(criarAprovacao('CH-1', 'compra', 'catálogo', agora).etapas.map((e) => e.nome)).toEqual(['Gestor do departamento', 'Financeiro']);
    expect(criarAprovacao('CH-1', 'acesso', 'catálogo', agora).etapas).toHaveLength(1);
  });

  it('serviço do catálogo: campo explícito vence o padrão por id; null desliga', () => {
    expect(tipoAprovacaoDoServico({ id: 'sv-equipamento' })).toBe('compra');
    expect(tipoAprovacaoDoServico({ id: 'sv-acesso' })).toBe('acesso');
    expect(tipoAprovacaoDoServico({ id: 'sv-mfa' })).toBeNull();
    expect(tipoAprovacaoDoServico({ id: 'sv-equipamento', aprovacao: null })).toBeNull();
    expect(tipoAprovacaoDoServico({ id: 'sv-mfa', aprovacao: 'acesso' })).toBe('acesso');
  });
});

describe('decisão em etapas', () => {
  it('avança etapa a etapa até aprovada', () => {
    let a = criarAprovacao('CH-1', 'compra', 'catálogo', agora);
    expect(estadoAprovacao(a)).toBe('pendente');
    expect(etapaAtual(a)).toBe(0);
    a = aprovar(a);
    expect(etapaAtual(a)).toBe(1);
    expect(resumoAprovacao(a)).toBe('Aguardando aprovação: etapa 2 de 2 (Financeiro).');
    const r = decidirEtapa(a, 'aprovada', 'Carla', 'Dentro do orçamento', agora);
    expect(r.ok && r.descricao).toBe('Etapa “Financeiro” aprovada por Carla: “Dentro do orçamento” — aprovação concluída, o chamado pode seguir');
    if (!r.ok) return;
    expect(estadoAprovacao(r.aprovacao)).toBe('aprovada');
    expect(etapaAtual(r.aprovacao)).toBe(-1);
    expect(decidirEtapa(r.aprovacao, 'aprovada', 'x', '', agora).ok).toBe(false);
  });

  it('recusa exige comentário e encerra o fluxo', () => {
    const a = criarAprovacao('CH-1', 'acesso', 'catálogo', agora);
    expect(decidirEtapa(a, 'recusada', 'Dono', ' ', agora)).toEqual({ ok: false, erro: expect.stringMatching(/motivo/) });
    const r = decidirEtapa(a, 'recusada', 'Dono', 'Sem justificativa do gestor', agora);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(estadoAprovacao(r.aprovacao)).toBe('recusada');
    expect(r.aprovacao.etapas[0]).toMatchObject({ estado: 'recusada', por: 'Dono', em: agora.toISOString() });
    expect(resumoAprovacao(r.aprovacao)).toBe('Recusado por Dono (Dono do sistema ou da pasta): “Sem justificativa do gestor”.');
  });
});

describe('bloqueio de avanço', () => {
  const pend = criarAprovacao('CH-1', 'compra', 'catálogo', agora);

  it('pendente bloqueia atender e resolver, mas deixa fechar', () => {
    expect(bloqueioPorAprovacao(pend, 'aberto', 'em_atendimento')).toMatch(/Aguardando aprovação \(Gestor do departamento\)/);
    expect(bloqueioPorAprovacao(pend, 'aberto', 'fechado')).toBeNull();
    expect(statusBloqueados(pend, { status: 'aberto' })).toEqual(['em_atendimento', 'resolvido']);
  });

  it('recusada só deixa fechar; aprovada libera; sem aprovação, nada bloqueia', () => {
    const r = decidirEtapa(pend, 'recusada', 'G', 'Não', agora);
    if (!r.ok) throw new Error();
    expect(bloqueioPorAprovacao(r.aprovacao, 'aberto', 'em_atendimento')).toMatch(/recusado/);
    expect(bloqueioPorAprovacao(aprovar(aprovar(pend)), 'aberto', 'em_atendimento')).toBeNull();
    expect(bloqueioPorAprovacao(null, 'aberto', 'em_atendimento')).toBeNull();
    expect(bloqueioPorAprovacao(pend, 'em_atendimento', 'em_atendimento')).toBeNull();
  });
});

describe('consultas', () => {
  it('aprovacaoDoChamado e pendentes ordenadas da mais antiga', () => {
    const a = { ...criarAprovacao('CH-2', 'acesso', 'x', agora), criadaEm: '2026-03-02T00:00:00.000Z' };
    const b = { ...criarAprovacao('CH-1', 'acesso', 'x', agora), criadaEm: '2026-03-01T00:00:00.000Z' };
    const c = aprovar(criarAprovacao('CH-3', 'acesso', 'x', agora));
    expect(aprovacaoDoChamado([a, b], 'CH-1')).toBe(b);
    expect(aprovacaoDoChamado([a], 'CH-9')).toBeNull();
    expect(pendentesDeAprovacao([a, b, c]).map((x) => x.chamadoCodigo)).toEqual(['CH-1', 'CH-2']);
  });
});
