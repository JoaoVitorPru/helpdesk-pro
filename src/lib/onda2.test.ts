import { describe, expect, it } from 'vitest';
import {
  aplicarTransicao,
  estadoSla,
  horasSla,
  situacaoPrimeiraResposta,
  slaPausado,
  tempoRestanteSla,
  type PoliticaSla,
} from './domain';
import { EXPEDIENTE_PADRAO, ehHorarioUtil, instanteDeParedeSp, minutosUteisEntre, partesSaoPaulo } from './expediente';
import {
  CONFIG_ONDA2_PADRAO,
  acaoAguardando,
  adicionarTag,
  aplicarAutoFechamento,
  aplicarLembrete,
  aplicarLote,
  normalizarTag,
  situacaoOla,
  tagsEmUso,
  timelineSolicitante,
  validarConfigOnda2,
  valorCampoValido,
} from './onda2';
import { EQUIPES_PADRAO } from './equipes';
import { chamadoTeste, comentarioTeste, local } from './fabricaTeste';

const iso = (d: Date) => d.toISOString();
const COMERCIAL: PoliticaSla = { modo: 'comercial', expediente: EXPEDIENTE_PADRAO };

describe('aguardando solicitante: pausa e retoma do SLA', () => {
  it('o relógio para ao aguardar e volta ao retomar (24×7)', () => {
    // Alta = 8h. Aberto seg 9h, aguarda às 11h (2h consumidas), retoma qua 11h.
    let c = chamadoTeste({ prioridade: 'alta', criadoEm: iso(local(2026, 3, 9, 9)) });
    c = aplicarTransicao(c, 'em_atendimento', local(2026, 3, 9, 10));
    c = aplicarTransicao(c, 'aguardando_solicitante', local(2026, 3, 9, 11));
    expect(slaPausado(c, local(2026, 3, 10, 11))).toBe(true);
    // Dois dias depois, continua com 6h restantes: não venceu esperando.
    expect(estadoSla(c, local(2026, 3, 11, 11))).toBe('dentro');
    expect(tempoRestanteSla(c, local(2026, 3, 11, 11))).toMatch(/Vence em 6,0 h · relógio pausado/);
    c = aplicarTransicao(c, 'em_atendimento', local(2026, 3, 11, 11));
    expect(c.pausasSla).toEqual([{ inicio: iso(local(2026, 3, 9, 11)), fim: iso(local(2026, 3, 11, 11)) }]);
    // Retomou: 6h depois vence.
    expect(estadoSla(c, local(2026, 3, 11, 16))).toBe('risco');
    expect(estadoSla(c, local(2026, 3, 11, 17, 1))).toBe('vencido');
  });

  it('no modo comercial a pausa desconta só minutos de expediente', () => {
    // Média = 24h úteis. Aberto seg 9h; aguarda seg 17h (8h úteis); retoma qua 9h.
    let c = chamadoTeste({ prioridade: 'media', criadoEm: iso(local(2026, 3, 9, 9)) });
    c = aplicarTransicao(c, 'aguardando_solicitante', local(2026, 3, 9, 17));
    // Terça inteira aguardando: consumo congelado em 8h de 24h.
    expect(estadoSla(c, local(2026, 3, 10, 17), COMERCIAL)).toBe('dentro');
    c = aplicarTransicao(c, 'em_atendimento', local(2026, 3, 11, 9));
    // Seg 8h + qua 9h (9h–18h) = 17h; qui 14h = 23h (risco), qui 15h = 24h (vence).
    expect(estadoSla(c, local(2026, 3, 12, 14), COMERCIAL)).toBe('risco');
    expect(estadoSla(c, local(2026, 3, 12, 15, 1), COMERCIAL)).toBe('vencido');
  });

  it('resolver depois de aguardar julga sem o tempo de espera', () => {
    let c = chamadoTeste({ prioridade: 'alta', criadoEm: iso(local(2026, 3, 9, 9)) });
    c = aplicarTransicao(c, 'aguardando_solicitante', local(2026, 3, 9, 10));
    c = aplicarTransicao(c, 'resolvido', local(2026, 3, 13, 10)); // 4 dias depois
    expect(estadoSla(c, local(2026, 3, 14))).toBe('cumprido');
  });

  it('a primeira resposta não é afetada pela pausa', () => {
    let c = chamadoTeste({
      prioridade: 'alta',
      criadoEm: iso(local(2026, 3, 9, 9)),
      comentarios: [comentarioTeste({ criadoEm: iso(local(2026, 3, 9, 9, 30)) })],
    });
    c = aplicarTransicao(c, 'aguardando_solicitante', local(2026, 3, 9, 10));
    const s = situacaoPrimeiraResposta(c, local(2026, 3, 12, 10), EXPEDIENTE_PADRAO);
    expect(s.estado).toBe('cumprida');
    expect(s.horasUteis).toBe(0.5);
  });

  it('lembrete sai uma vez e o auto-fechamento fecha explicando', () => {
    let c = chamadoTeste({ criadoEm: iso(local(2026, 3, 9, 9)), solicitante: 'Ana Souza' });
    c = aplicarTransicao(c, 'aguardando_solicitante', local(2026, 3, 9, 10));
    expect(acaoAguardando(c, CONFIG_ONDA2_PADRAO, local(2026, 3, 10, 10)).acao).toBeNull();
    expect(acaoAguardando(c, CONFIG_ONDA2_PADRAO, local(2026, 3, 11, 10))).toEqual({ acao: 'lembrar', diasParado: 2 });
    const lembrado = aplicarLembrete(c, CONFIG_ONDA2_PADRAO, local(2026, 3, 11, 10));
    expect(lembrado.comentarios.at(-1)?.texto).toMatch(/precisamos da sua resposta/);
    expect(acaoAguardando(lembrado, CONFIG_ONDA2_PADRAO, local(2026, 3, 12, 10)).acao).toBeNull();
    expect(acaoAguardando(lembrado, CONFIG_ONDA2_PADRAO, local(2026, 3, 16, 10))).toEqual({ acao: 'fechar', diasParado: 7 });
    const fechado = aplicarAutoFechamento(lembrado, 7, local(2026, 3, 16, 10));
    expect(fechado.status).toBe('fechado');
    expect(fechado.pausasSla?.[0].fim).toBe(iso(local(2026, 3, 16, 10)));
    expect(fechado.historico.at(-1)?.descricao).toMatch(/Fechado automaticamente após 7 dias/);
    // Desligado nunca fecha sozinho.
    expect(acaoAguardando(c, { lembreteDias: 0, autoFecharDias: 0 }, local(2026, 4, 9, 10)).acao).toBeNull();
  });
});

describe('SLA por empresa e OLA interno', () => {
  it('empresa com meta própria muda o prazo só dela', () => {
    const politica: PoliticaSla = {
      modo: 'corrido',
      expediente: EXPEDIENTE_PADRAO,
      slaPorEmpresa: [{ empresaId: 'emp-vitta', horas: { alta: 2 } }],
    };
    const vitta = chamadoTeste({ prioridade: 'alta', empresaId: 'emp-vitta', solicitante: 'Patrícia Lima' });
    const vetor = chamadoTeste({ prioridade: 'alta', empresaId: 'emp-vetor', solicitante: 'Fernanda Rocha' });
    expect(horasSla(vitta, politica)).toBe(2);
    expect(horasSla(vetor, politica)).toBe(8);
    // Serviço mais exigente continua valendo por cima.
    expect(horasSla({ ...vitta, slaHoras: 1 }, politica)).toBe(1);
  });

  it('OLA conta o tempo na equipe atual, separado do SLA do cliente', () => {
    const c = chamadoTeste({ categoria: 'Rede', criadoEm: iso(local(2026, 3, 9, 9)) });
    // Rede cai em Infraestrutura (meta interna 24h no padrão).
    const dentro = situacaoOla(c, EQUIPES_PADRAO, [], CONFIG_ONDA2_PADRAO, local(2026, 3, 9, 20));
    expect(dentro.equipe?.nome).toBe('Infraestrutura');
    expect(dentro).toMatchObject({ estado: 'dentro', metaHoras: 24, horasNaEquipe: 11 });
    expect(situacaoOla(c, EQUIPES_PADRAO, [], CONFIG_ONDA2_PADRAO, local(2026, 3, 10, 10)).estado).toBe('vencido');
    // Transferiu para Sistemas ontem: o relógio interno recomeça lá.
    const atribuicoes = [{
      chamadoId: c.id,
      equipeId: 'eq-sistemas',
      historico: [{ de: 'eq-infra', para: 'eq-sistemas', por: 'Rafael', em: iso(local(2026, 3, 10, 9)), motivo: 'é sistema' }],
    }];
    const transferido = situacaoOla(c, EQUIPES_PADRAO, atribuicoes, CONFIG_ONDA2_PADRAO, local(2026, 3, 10, 20));
    expect(transferido).toMatchObject({ estado: 'dentro', horasNaEquipe: 11 });
    expect(transferido.equipe?.nome).toBe('Sistemas');
  });
});

describe('fuso fixo America/Sao_Paulo', () => {
  it('8h em São Paulo é 11h UTC, independente do navegador', () => {
    expect(instanteDeParedeSp(2026, 3, 9, 8).toISOString()).toBe('2026-03-09T11:00:00.000Z');
    expect(partesSaoPaulo(new Date('2026-03-09T11:00:00Z'))).toMatchObject({ hora: 8, diaSemana: 1 });
  });

  it('virada de dia: 02:30 UTC ainda é 23:30 do dia anterior em SP', () => {
    const p = partesSaoPaulo(new Date('2026-03-10T02:30:00Z'));
    expect(p).toMatchObject({ ano: 2026, mes: 3, dia: 9, hora: 23, minuto: 30 });
    expect(ehHorarioUtil(new Date('2026-03-10T02:30:00Z'), EXPEDIENTE_PADRAO)).toBe(false);
    // Segunda 17h SP (20h UTC) → terça 9h SP (12h UTC) = 2h úteis.
    expect(minutosUteisEntre(new Date('2026-03-09T20:00:00Z'), new Date('2026-03-10T12:00:00Z'), EXPEDIENTE_PADRAO)).toBe(120);
  });

  it('virada de ano no relógio de SP', () => {
    // 2027-01-01 02:00 UTC = 2026-12-31 23:00 em SP (quinta).
    expect(partesSaoPaulo(new Date('2027-01-01T02:00:00Z'))).toMatchObject({ ano: 2026, mes: 12, dia: 31, hora: 23 });
    expect(instanteDeParedeSp(2027, 1, 1, 0).toISOString()).toBe('2027-01-01T03:00:00.000Z');
  });
});

describe('timeline 360º, lote, tags e campos', () => {
  it('timeline junta anteriores, avaliações, equipamentos e contrato existentes', () => {
    const atual = chamadoTeste({ solicitante: 'Fernanda Rocha', departamento: 'Financeiro', empresaId: 'emp-vetor' });
    const anteriores = [
      chamadoTeste({ solicitante: 'Fernanda Rocha', status: 'resolvido', satisfacao: 5, criadoEm: '2026-03-01T12:00:00Z' }),
      chamadoTeste({ solicitante: 'Fernanda Rocha', status: 'aberto', criadoEm: '2026-03-05T12:00:00Z' }),
      chamadoTeste({ solicitante: 'Outra Pessoa', status: 'aberto' }),
    ];
    const t = timelineSolicitante(atual, [atual, ...anteriores], [
      {
        id: 'at-1', patrimonio: 'PAT-00001', tipo: 'Notebook', modelo: 'Dell', numeroSerie: 'X',
        responsavel: 'Fernanda Rocha', departamento: 'Financeiro', garantiaAte: '', situacao: 'em_uso', observacao: '',
      },
    ], [{ id: 'ct-1', cliente: 'Financeiro', horasMes: 10, empresaId: 'emp-vetor' }]);
    expect(t.totalAnteriores).toBe(2);
    expect(t.abertosAgora).toBe(1);
    expect(t.satisfacaoMedia).toBe(5);
    expect(t.equipamentos).toHaveLength(1);
    expect(t.contrato?.horasMes).toBe(10);
    expect(t.empresaId).toBe('emp-vetor');
  });

  it('lote respeita máquina de estados e o filtro de empresa', () => {
    const a = chamadoTeste({ status: 'aberto', empresaId: 'emp-vetor', solicitante: 'Fernanda Rocha' });
    const b = chamadoTeste({ status: 'fechado', empresaId: 'emp-vetor', solicitante: 'Carlos Mendes' });
    const outra = chamadoTeste({ status: 'aberto', empresaId: 'emp-vitta', solicitante: 'Patrícia Lima' });
    const r = aplicarLote([a, b, outra], { status: 'em_atendimento', prioridade: 'critica', tecnico: 'Alex Ribeiro' }, { empresaFiltro: 'emp-vetor' });
    expect(r.alterados).toHaveLength(1);
    expect(r.alterados[0]).toMatchObject({ status: 'em_atendimento', prioridade: 'critica', tecnico: 'Alex Ribeiro' });
    expect(r.ignorados.map((i) => i.codigo)).toEqual([b.codigo, outra.codigo]);
    expect(r.ignorados[0].motivo).toMatch(/não pode ir/);
    expect(r.ignorados[1].motivo).toMatch(/outra empresa/);
  });

  it('tags normalizam, não duplicam e alimentam o filtro', () => {
    const c = chamadoTeste({});
    expect(normalizarTag(' #VIP Recorrente ')).toBe('vip-recorrente');
    const um = adicionarTag(c, 'VIP');
    expect(um.erro).toBeNull();
    expect(um.chamado.tags).toEqual(['vip']);
    expect(adicionarTag(um.chamado, 'vip').erro).toMatch(/já está/);
    expect(tagsEmUso([um.chamado, chamadoTeste({ tags: ['vip', 'rede'] })])).toEqual([
      { tag: 'vip', quantidade: 2 },
      { tag: 'rede', quantidade: 1 },
    ]);
  });

  it('campo de seleção só aceita opção da lista; config inválida é barrada', () => {
    const campo = CONFIG_ONDA2_PADRAO.camposPersonalizados[0];
    expect(valorCampoValido(campo, 'Minha equipe')).toBe(true);
    expect(valorCampoValido(campo, 'Inventado')).toBe(false);
    expect(valorCampoValido(campo, '')).toBe(true);
    expect(validarConfigOnda2(CONFIG_ONDA2_PADRAO)).toBeNull();
    expect(validarConfigOnda2({ ...CONFIG_ONDA2_PADRAO, lembreteDias: 7, autoFecharDias: 7 })).toMatch(/antes do fechamento/);
  });
});
