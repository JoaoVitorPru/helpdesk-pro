import { describe, expect, it } from 'vitest';
import {
  LIMIAR_ESCALONAMENTO,
  aplicarEscalonamento,
  avaliarEscalonamento,
  jaEscalonado,
  montarRascunhoResposta,
} from './completude';
import { SLA_HORAS, type Artigo, type Chamado, type Prioridade } from './domain';

const CRIADO = new Date('2026-12-01T08:00:00.000Z');

function chamado(over: Partial<Chamado> = {}): Chamado {
  return {
    id: 'c1',
    codigo: 'CH-1042',
    titulo: 'Outlook não sincroniza',
    descricao: 'Desde cedo os e-mails não chegam.',
    categoria: 'Microsoft 365',
    prioridade: 'alta',
    status: 'aberto',
    solicitante: 'Mariana Souza',
    departamento: 'Financeiro',
    tecnico: null,
    criadoEm: CRIADO.toISOString(),
    atualizadoEm: CRIADO.toISOString(),
    resolvidoEm: null,
    reaberturas: 0,
    resolucoes: 0,
    comentarios: [],
    historico: [{ id: 'ev-0', descricao: 'Chamado aberto', criadoEm: CRIADO.toISOString() }],
    ...over,
  };
}

/** Instante em que `fracao` do SLA da prioridade foi consumida. */
function apos(prioridade: Prioridade, fracao: number): Date {
  return new Date(CRIADO.getTime() + SLA_HORAS[prioridade] * fracao * 3_600_000);
}

describe('avaliarEscalonamento', () => {
  it('alta aberta com 30% do prazo escala para crítica', () => {
    const esc = avaliarEscalonamento(chamado(), apos('alta', 0.3));
    expect(esc).not.toBeNull();
    expect(esc).toMatchObject({ de: 'alta', para: 'critica', notificarGestor: true });
    expect(esc!.motivo).toContain('30%');
    expect(esc!.motivo).toContain('sem início de atendimento');
  });

  it('alta com 10% do prazo não escala', () => {
    expect(0.1).toBeLessThan(LIMIAR_ESCALONAMENTO);
    expect(avaliarEscalonamento(chamado(), apos('alta', 0.1))).toBeNull();
  });

  it('crítica aberta com 30% escala mantendo crítica', () => {
    const esc = avaliarEscalonamento(chamado({ prioridade: 'critica' }), apos('critica', 0.3));
    expect(esc).toMatchObject({ de: 'critica', para: 'critica', notificarGestor: true });
  });

  it('em atendimento não escala', () => {
    const c = chamado({ status: 'em_atendimento', tecnico: 'Carlos Lima' });
    expect(avaliarEscalonamento(c, apos('alta', 0.9))).toBeNull();
  });

  it('prioridades média e baixa não escalam', () => {
    expect(avaliarEscalonamento(chamado({ prioridade: 'media' }), apos('media', 0.9))).toBeNull();
    expect(avaliarEscalonamento(chamado({ prioridade: 'baixa' }), apos('baixa', 0.9))).toBeNull();
  });

  it('já escalonado não escala de novo', () => {
    const agora = apos('alta', 0.3);
    const escalonado = aplicarEscalonamento(chamado(), agora);
    expect(jaEscalonado(escalonado)).toBe(true);
    expect(avaliarEscalonamento(escalonado, apos('critica', 0.9))).toBeNull();
    expect(aplicarEscalonamento(escalonado, apos('critica', 0.9))).toBe(escalonado);
  });
});

describe('aplicarEscalonamento', () => {
  it('é imutável e registra histórico', () => {
    const original = chamado();
    const copia = structuredClone(original);
    const agora = apos('alta', 0.3);
    const novo = aplicarEscalonamento(original, agora);

    expect(original).toEqual(copia);
    expect(novo).not.toBe(original);
    expect(novo.prioridade).toBe('critica');
    expect(novo.atualizadoEm).toBe(agora.toISOString());
    expect(novo.historico).toHaveLength(original.historico.length + 1);
    const ev = novo.historico.at(-1)!;
    expect(ev.descricao.startsWith('Escalonamento automático: ')).toBe(true);
    expect(ev.descricao).toContain('Alta');
    expect(ev.descricao).toContain('Crítica');
    expect(ev.criadoEm).toBe(agora.toISOString());
    expect(original.historico.map((e) => e.id)).not.toContain(ev.id);
  });

  it('crítica registra gestão notificada', () => {
    const novo = aplicarEscalonamento(chamado({ prioridade: 'critica' }), apos('critica', 0.3));
    expect(novo.prioridade).toBe('critica');
    expect(novo.historico.at(-1)!.descricao).toContain('gestão notificada');
  });

  it('sem escalonamento aplicável retorna o próprio chamado', () => {
    const c = chamado();
    expect(aplicarEscalonamento(c, apos('alta', 0.1))).toBe(c);
  });
});

describe('montarRascunhoResposta', () => {
  const artigoPassos: Artigo = {
    id: 'a1',
    titulo: 'Outlook não sincroniza e-mails',
    categoria: 'Microsoft 365',
    palavrasChave: ['outlook'],
    conteudo: [
      'Sintomas: e-mails não chegam.',
      '1. Feche o Outlook.',
      '2. Abra em modo offline e desative-o.',
      '3. Reinicie o computador.',
    ].join('\n'),
  };

  it('contém saudação, passos numerados e assinatura', () => {
    const r = montarRascunhoResposta(chamado(), artigoPassos, 'Carlos Lima');
    expect(r.startsWith('Olá, Mariana')).toBe(true);
    expect(r).not.toContain('Souza');
    expect(r).toContain('CH-1042');
    expect(r).toContain(artigoPassos.titulo);
    expect(r).toContain('1. Feche o Outlook.');
    expect(r).toContain('2. Abra em modo offline e desative-o.');
    expect(r).toContain('3. Reinicie o computador.');
    expect(r).not.toContain('Sintomas');
    expect(r).toMatch(/avise se deu certo/);
    expect(r.trimEnd().endsWith('Carlos Lima')).toBe(true);
  });

  it('artigo sem passos usa parágrafos', () => {
    const artigo: Artigo = {
      ...artigoPassos,
      conteudo: 'Verifique se o cabo de rede está conectado.\nSe a luz estiver apagada, troque de porta.',
    };
    const r = montarRascunhoResposta(chamado(), artigo, 'Carlos Lima');
    expect(r).toContain('Verifique se o cabo de rede está conectado.');
    expect(r).toContain('Se a luz estiver apagada, troque de porta.');
    expect(r).not.toMatch(/^1\. /m);
    expect(r.trimEnd().endsWith('Carlos Lima')).toBe(true);
  });
});
