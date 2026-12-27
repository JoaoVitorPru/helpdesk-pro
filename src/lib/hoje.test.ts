import { describe, expect, it } from 'vitest';
import { FILTROS_VAZIOS } from './domain';
import { LIMIAR_SEM_TECNICO_HORAS, ORDEM_MOTIVO, filtrarFila, precisaDeVoce, rotuloMotivo } from './hoje';
import { chamadoTeste, comentarioTeste } from './fabricaTeste';

const AGORA = new Date('2026-12-22T12:00:00.000Z');
const H = 3_600_000;
const ha = (horas: number) => new Date(AGORA.getTime() - horas * H).toISOString();

describe('precisaDeVoce (tela Hoje)', () => {
  it('ordena vencidos, depois em risco, depois a minha fila; em cada grupo, prioridade e depois o mais atrasado', () => {
    // SLA: crítica 4h, alta 8h, média 24h, baixa 48h (corrido).
    // Todos já tiveram 1ª resposta e técnico (os grupos novos têm teste próprio abaixo).
    const resp = (h: number) => [comentarioTeste({ criadoEm: ha(h) })];
    const vencidoPouco = chamadoTeste({ prioridade: 'critica', criadoEm: ha(5), tecnico: 'Bia', comentarios: resp(4.9) });
    const vencidoMuito = chamadoTeste({ prioridade: 'media', criadoEm: ha(40), tecnico: 'Bia', comentarios: resp(39) });
    const vencidoMedioAntes = chamadoTeste({ prioridade: 'media', criadoEm: ha(30), tecnico: 'Bia', comentarios: resp(29) });
    const risco = chamadoTeste({ prioridade: 'alta', criadoEm: ha(7), tecnico: 'Bia', comentarios: resp(6.9) });
    const meuBaixa = chamadoTeste({ prioridade: 'baixa', criadoEm: ha(1), tecnico: 'Alex', comentarios: resp(0.9) });
    const meuAlta = chamadoTeste({ prioridade: 'alta', criadoEm: ha(1), tecnico: 'Alex', status: 'em_atendimento', comentarios: resp(0.9) });
    const deOutro = chamadoTeste({ prioridade: 'alta', criadoEm: ha(1), tecnico: 'Bia', comentarios: resp(0.9) });
    const r = precisaDeVoce([meuBaixa, vencidoMedioAntes, deOutro, risco, vencidoPouco, meuAlta, vencidoMuito], AGORA, 'Alex');
    expect(r.map((x) => x.chamado.id)).toEqual([
      vencidoPouco.id, // crítica vence antes de média, mesmo atrasada há menos tempo
      vencidoMuito.id,
      vencidoMedioAntes.id,
      risco.id,
      meuAlta.id,
      meuBaixa.id,
    ]);
    expect(r.map((x) => x.motivo)).toEqual(['vencido', 'vencido', 'vencido', 'risco', 'meu', 'meu']);
  });

  it('deixa de fora encerrados e, sem usuário, não monta "minha fila"', () => {
    const resolvido = chamadoTeste({ status: 'resolvido', criadoEm: ha(100), resolvidoEm: ha(1) });
    const meu = chamadoTeste({ criadoEm: ha(1), tecnico: 'Alex' });
    expect(precisaDeVoce([resolvido, meu], AGORA)).toEqual([]);
    expect(precisaDeVoce([resolvido, meu], AGORA, 'Alex')).toHaveLength(1);
  });
});

describe('precisaDeVoce — urgências que antes ficavam de fora', () => {
  // AGORA = terça 22/12/2026 09:00 em São Paulo (expediente 8h–18h).
  const resp = (h: number) => [comentarioTeste({ criadoEm: ha(h) })];

  it('aguardando solicitante com SLA vencido entra com rótulo próprio', () => {
    // Média (24 h), consumiu 30 h antes de pausar há 5 h.
    const c = chamadoTeste({
      status: 'aguardando_solicitante', criadoEm: ha(35), tecnico: 'Bia', comentarios: resp(34),
      pausasSla: [{ inicio: ha(5), fim: null }],
    });
    const r = precisaDeVoce([c], AGORA, 'Alex');
    expect(r.map((x) => x.motivo)).toEqual(['aguardando_vencido']);
    expect(rotuloMotivo(r[0], AGORA)).toBe('esperando resposta há 5,0 h · prazo vencido');
  });

  it('aguardando dentro do prazo não entra (a bola está com o solicitante)', () => {
    const c = chamadoTeste({ status: 'aguardando_solicitante', criadoEm: ha(6), tecnico: 'Bia', comentarios: resp(5.9), pausasSla: [{ inicio: ha(5), fim: null }] });
    expect(precisaDeVoce([c], AGORA, 'Alex')).toEqual([]);
  });

  it(`sem técnico parado: só acima de ${LIMIAR_SEM_TECNICO_HORAS} h`, () => {
    // Baixa (72 h de SLA, 8 h úteis de 1ª resposta): nem vence nem atrasa a resposta.
    const tres = chamadoTeste({ prioridade: 'baixa', criadoEm: ha(3), comentarios: resp(2.9) });
    const cinco = chamadoTeste({ prioridade: 'baixa', criadoEm: ha(5), comentarios: resp(4.9) });
    const r = precisaDeVoce([tres, cinco], AGORA, 'Alex');
    expect(r.map((x) => [x.chamado.id, x.motivo])).toEqual([[cinco.id, 'sem_tecnico']]);
    expect(rotuloMotivo(r[0], AGORA)).toBe('sem técnico há 5,0 h');
  });

  it('primeira resposta vencida entra mesmo com técnico e SLA de resolução folgado', () => {
    // Alta: 1ª resposta em 1 h útil. Aberto 07:30 SP, agora 09:00 → 1 h útil sem resposta.
    const c = chamadoTeste({ prioridade: 'alta', criadoEm: ha(1.5), tecnico: 'Bia' });
    expect(precisaDeVoce([c], AGORA, 'Alex').map((x) => x.motivo)).toEqual(['resposta_vencida']);
  });

  it('um chamado aparece em UM grupo só, pela prioridade dos grupos', () => {
    // Vencido + sem técnico + sem 1ª resposta: fica só em "vencido".
    const tudo = chamadoTeste({ criadoEm: ha(30) });
    // Sem 1ª resposta (alta: 1 h útil) + sem técnico há 5 h (SLA 8 h ok): fica em "resposta_vencida".
    const respostaESemTecnico = chamadoTeste({ prioridade: 'alta', criadoEm: ha(5) });
    // Sem técnico há 6 h e em risco (alta 8 h), já respondido: fica em "sem_tecnico".
    const semTecnicoERisco = chamadoTeste({ prioridade: 'alta', criadoEm: ha(6.5), comentarios: resp(6.4) });
    // Meu e em risco: fica em "risco".
    const meuERisco = chamadoTeste({ prioridade: 'alta', criadoEm: ha(6.5), tecnico: 'Alex', comentarios: resp(6.4) });
    const r = precisaDeVoce([meuERisco, semTecnicoERisco, respostaESemTecnico, tudo], AGORA, 'Alex');
    expect(r.map((x) => [x.chamado.id, x.motivo])).toEqual([
      [tudo.id, 'vencido'],
      [respostaESemTecnico.id, 'resposta_vencida'],
      [semTecnicoERisco.id, 'sem_tecnico'],
      [meuERisco.id, 'risco'],
    ]);
    expect(new Set(r.map((x) => x.chamado.id)).size).toBe(r.length);
    expect(ORDEM_MOTIVO).toEqual(['vencido', 'resposta_vencida', 'sem_tecnico', 'aguardando_vencido', 'risco', 'meu']);
  });

  it('"Ver os outros N na fila": o recorte precisaDeVoce na fila mostra exatamente esses chamados', () => {
    const vencido = chamadoTeste({ criadoEm: ha(30), tecnico: 'Bia', comentarios: resp(29) });
    const tranquilo = chamadoTeste({ prioridade: 'baixa', criadoEm: ha(1), tecnico: 'Bia', comentarios: resp(0.5) });
    const resolvido = chamadoTeste({ status: 'resolvido', criadoEm: ha(50), resolvidoEm: ha(1) });
    const todos = [tranquilo, resolvido, vencido];
    const esperado = precisaDeVoce(todos, AGORA, 'Alex').map((x) => x.chamado.id);
    const naFila = filtrarFila(todos, { ...FILTROS_VAZIOS, precisaDeVoce: true }, 'sla', AGORA, 'Alex').map((c) => c.id);
    expect(naFila).toEqual(esperado);
    expect(naFila).toEqual([vencido.id]);
    // Sem o recorte, a fila mostra tudo.
    expect(filtrarFila(todos, FILTROS_VAZIOS, 'sla', AGORA, 'Alex')).toHaveLength(3);
  });
});
