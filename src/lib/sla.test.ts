import { afterEach, describe, expect, it } from 'vitest';
import {
  POLITICA_SLA_PADRAO,
  definirPoliticaSla,
  estadoSla,
  horasSla,
  normalizarChamado,
  politicaSlaAtual,
  prazoEfetivoServico,
  prazoSla,
  primeiraResposta,
  resumoPrimeiraResposta,
  rodapeSlaVencido,
  situacaoPrimeiraResposta,
  slaPausado,
  tempoRestanteSla,
  type PoliticaSla,
} from './domain';
import { EXPEDIENTE_PADRAO } from './expediente';
import { chamadoTeste, comentarioTeste, local } from './fabricaTeste';

const COMERCIAL: PoliticaSla = { modo: 'comercial', expediente: EXPEDIENTE_PADRAO };
const iso = (d: Date) => d.toISOString();

afterEach(() => definirPoliticaSla(POLITICA_SLA_PADRAO));

describe('política de SLA', () => {
  it('o padrão é 24×7 (corrido), preservando o comportamento anterior', () => {
    expect(politicaSlaAtual().modo).toBe('corrido');
    const c = chamadoTeste({ prioridade: 'alta', criadoEm: iso(local(2026, 3, 6, 17)) }); // sexta 17h, 8h de SLA
    expect(prazoSla(c)).toEqual(local(2026, 3, 7, 1));
  });

  it('no modo comercial, o prazo pula noite e fim de semana', () => {
    const c = chamadoTeste({ prioridade: 'alta', criadoEm: iso(local(2026, 3, 6, 17)) });
    // 8h úteis: 1h na sexta + 7h na segunda → segunda 15h
    expect(prazoSla(c, COMERCIAL)).toEqual(local(2026, 3, 9, 15));
  });

  it('definirPoliticaSla muda o padrão das funções', () => {
    definirPoliticaSla(COMERCIAL);
    const c = chamadoTeste({ prioridade: 'alta', criadoEm: iso(local(2026, 3, 6, 17)) });
    expect(prazoSla(c)).toEqual(local(2026, 3, 9, 15));
  });

  it('SLA do serviço vale quando é mais exigente que o da prioridade', () => {
    expect(horasSla({ prioridade: 'media', criadoEm: '', slaHoras: 2 })).toBe(2);
    expect(horasSla({ prioridade: 'critica', criadoEm: '', slaHoras: 40 })).toBe(4);
    expect(horasSla({ prioridade: 'baixa', criadoEm: '', slaHoras: null })).toBe(72);
  });

  it('prazo efetivo do serviço é o menor entre prioridade e serviço (o que a vitrine mostra)', () => {
    // Serviço promete 40h, mas prioridade crítica nasce com 4h.
    expect(prazoEfetivoServico('critica', 40)).toBe(4);
    // Serviço mais exigente que a prioridade: vale o do serviço.
    expect(prazoEfetivoServico('baixa', 24)).toBe(24);
    expect(prazoEfetivoServico('media', 24)).toBe(24);
    // SLA próprio da empresa entra na conta.
    const politica: PoliticaSla = {
      ...POLITICA_SLA_PADRAO,
      slaPorEmpresa: [{ empresaId: 'emp-1', horas: { media: 6 } }],
    };
    expect(prazoEfetivoServico('media', 24, 'emp-1', politica)).toBe(6);
    expect(prazoEfetivoServico('media', 24, 'outra', politica)).toBe(24);
  });
});

describe('estado e pausa no modo comercial', () => {
  const c = chamadoTeste({ prioridade: 'alta', criadoEm: iso(local(2026, 3, 6, 17)) });

  it('no sábado o relógio está pausado e o consumo não avança', () => {
    const sabado = local(2026, 3, 7, 15);
    expect(slaPausado(c, sabado, COMERCIAL)).toBe(true);
    expect(estadoSla(c, sabado, COMERCIAL)).toBe('dentro');
    expect(tempoRestanteSla(c, sabado, COMERCIAL)).toBe('Vence em 7,0 h úteis · relógio pausado');
    // No 24×7 o mesmo chamado já teria vencido
    expect(estadoSla(c, sabado, POLITICA_SLA_PADRAO)).toBe('vencido');
  });

  it('em risco e vencido contam só horas úteis', () => {
    expect(estadoSla(c, local(2026, 3, 9, 14), COMERCIAL)).toBe('risco'); // 7h de 8h
    expect(estadoSla(c, local(2026, 3, 9, 16), COMERCIAL)).toBe('vencido');
    expect(tempoRestanteSla(c, local(2026, 3, 9, 16), COMERCIAL)).toBe('Vencido há 1,0 h úteis');
  });

  it('encerrado não pausa e é julgado pelo prazo comercial', () => {
    const r = { ...c, status: 'resolvido' as const, resolvidoEm: iso(local(2026, 3, 9, 14)) };
    expect(slaPausado(r, local(2026, 3, 7, 15), COMERCIAL)).toBe(false);
    expect(estadoSla(r, local(2026, 3, 10), COMERCIAL)).toBe('cumprido');
    expect(estadoSla(r, local(2026, 3, 10), POLITICA_SLA_PADRAO)).toBe('estourado');
  });
});

describe('primeira resposta (sempre em horário comercial)', () => {
  it('resposta automática não conta como primeira resposta', () => {
    const c = chamadoTeste({
      comentarios: [
        comentarioTeste({ automatico: true, criadoEm: '2026-03-09T12:00:00.000Z' }),
        comentarioTeste({ papel: 'solicitante', criadoEm: '2026-03-09T12:30:00.000Z' }),
      ],
    });
    expect(primeiraResposta(c)).toBeNull();
    const humano = comentarioTeste({ criadoEm: '2026-03-09T13:00:00.000Z' });
    expect(primeiraResposta({ ...c, comentarios: [...c.comentarios, humano] })?.id).toBe(humano.id);
  });

  it('aberto na sexta à noite: a meta só começa a correr na segunda', () => {
    const c = chamadoTeste({ prioridade: 'critica', criadoEm: iso(local(2026, 3, 6, 21)) });
    const sabado = local(2026, 3, 7, 11);
    const s = situacaoPrimeiraResposta(c, sabado, EXPEDIENTE_PADRAO);
    expect(s.estado).toBe('aguardando');
    expect(s.horasUteis).toBe(0);
    expect(s.pausado).toBe(true);
    expect(s.retomaEm).toEqual(local(2026, 3, 9, 8));
    expect(s.prazo).toEqual(local(2026, 3, 9, 8, 30));
  });

  it('em risco, atrasada, cumprida e violada', () => {
    const c = chamadoTeste({ prioridade: 'alta', criadoEm: iso(local(2026, 3, 9, 9)) }); // meta 1h
    expect(situacaoPrimeiraResposta(c, local(2026, 3, 9, 9, 50), EXPEDIENTE_PADRAO).estado).toBe('risco');
    expect(situacaoPrimeiraResposta(c, local(2026, 3, 9, 10, 5), EXPEDIENTE_PADRAO).estado).toBe('vencida');
    const cumprida = { ...c, comentarios: [comentarioTeste({ criadoEm: iso(local(2026, 3, 9, 9, 40)) })] };
    expect(situacaoPrimeiraResposta(cumprida, local(2026, 3, 10), EXPEDIENTE_PADRAO).estado).toBe('cumprida');
    const violada = { ...c, comentarios: [comentarioTeste({ criadoEm: iso(local(2026, 3, 9, 11)) })] };
    const sv = situacaoPrimeiraResposta(violada, local(2026, 3, 10), EXPEDIENTE_PADRAO);
    expect(sv.estado).toBe('violada');
    expect(sv.horasUteis).toBe(2);
  });

  it('resumo agrega no prazo, média, aguardando e atrasados', () => {
    const base = { prioridade: 'alta' as const, criadoEm: iso(local(2026, 3, 9, 9)) };
    const lista = [
      chamadoTeste({ ...base, comentarios: [comentarioTeste({ criadoEm: iso(local(2026, 3, 9, 9, 30)) })] }),
      chamadoTeste({ ...base, comentarios: [comentarioTeste({ criadoEm: iso(local(2026, 3, 9, 11, 30)) })] }),
      chamadoTeste({ ...base }),
      chamadoTeste({ ...base, criadoEm: iso(local(2026, 3, 9, 13, 45)) }),
    ];
    const r = resumoPrimeiraResposta(lista, local(2026, 3, 9, 14), EXPEDIENTE_PADRAO);
    expect(r.respondidos).toBe(2);
    expect(r.noPrazo).toBe(1);
    expect(r.percentualNoPrazo).toBe(50);
    expect(r.mediaHorasUteis).toBe(1.5);
    expect(r.atrasados).toBe(1);
    expect(r.aguardando).toBe(1);
  });
});

describe('normalizarChamado (dados antigos)', () => {
  it('preenche os campos novos com padrões seguros', () => {
    const antigo = chamadoTeste();
    const n = normalizarChamado(antigo);
    expect(n.origem ?? 'portal').toBe('portal');
    expect(n.ativoId ?? null).toBeNull();
    expect(n.camposServico ?? []).toEqual([]);
  });
});

describe('rodapé do cartão SLA vencido', () => {
  it('com vencidos e nenhum em risco diz "nenhum outro"', () => {
    expect(rodapeSlaVencido(3, 0)).toBe('Nenhum outro em risco de vencer');
  });
  it('com vencidos e alguns em risco diz que são outros', () => {
    expect(rodapeSlaVencido(3, 1)).toBe('+ 1 outro em risco de vencer');
    expect(rodapeSlaVencido(3, 2)).toBe('+ 2 outros em risco de vencer');
  });
  it('sem vencidos', () => {
    expect(rodapeSlaVencido(0, 0)).toBe('Nenhum em risco de vencer');
    expect(rodapeSlaVencido(0, 4)).toBe('4 em risco de vencer');
  });
});
