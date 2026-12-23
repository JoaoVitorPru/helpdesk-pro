import { describe, expect, it } from 'vitest';
import { precisaDeVoce } from './hoje';
import { chamadoTeste } from './fabricaTeste';

const AGORA = new Date('2026-12-22T12:00:00.000Z');
const H = 3_600_000;
const ha = (horas: number) => new Date(AGORA.getTime() - horas * H).toISOString();

describe('precisaDeVoce (tela Hoje)', () => {
  it('ordena vencidos, depois em risco, depois a minha fila; em cada grupo, prioridade e depois o mais atrasado', () => {
    // SLA: crítica 4h, alta 8h, média 24h, baixa 48h (corrido).
    const vencidoPouco = chamadoTeste({ prioridade: 'critica', criadoEm: ha(5) });
    const vencidoMuito = chamadoTeste({ prioridade: 'media', criadoEm: ha(40) });
    const vencidoMedioAntes = chamadoTeste({ prioridade: 'media', criadoEm: ha(30) });
    const risco = chamadoTeste({ prioridade: 'alta', criadoEm: ha(7) });
    const meuBaixa = chamadoTeste({ prioridade: 'baixa', criadoEm: ha(1), tecnico: 'Alex' });
    const meuAlta = chamadoTeste({ prioridade: 'alta', criadoEm: ha(1), tecnico: 'Alex', status: 'em_atendimento' });
    const deOutro = chamadoTeste({ prioridade: 'alta', criadoEm: ha(1), tecnico: 'Bia' });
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
