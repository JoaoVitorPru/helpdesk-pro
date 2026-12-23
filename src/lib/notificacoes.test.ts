import { describe, expect, it } from 'vitest';
import { agruparPorTipo, rotuloContador, rotuloContadorCurto, type Notificacao, type TipoNotificacao } from './notificacoes';

let seq = 0;
function n(tipo: TipoNotificacao, chamado: string, texto: string, minutosAtras = 0): Notificacao {
  seq += 1;
  return {
    id: `${tipo}:${chamado}:${seq}`,
    tipo,
    chamadoId: chamado,
    codigo: `CH-${chamado}`,
    titulo: `Chamado ${chamado}`,
    texto,
    criadoEm: new Date(Date.UTC(2026, 11, 23, 12, 0) - minutosAtras * 60_000).toISOString(),
  };
}

const AVISO = 'Automação “Sem resposta há 4 horas”: Chamado sem nenhuma resposta da equipe há mais de 4 horas.';

describe('contador do sininho', () => {
  it('tem teto visual de 9+, sem mudar o número real', () => {
    expect(rotuloContadorCurto(0)).toBe('');
    expect(rotuloContadorCurto(1)).toBe('1');
    expect(rotuloContadorCurto(9)).toBe('9');
    expect(rotuloContadorCurto(10)).toBe('9+');
    expect(rotuloContadorCurto(130)).toBe('9+');
    // O rótulo completo (leitor de tela) continua o número real.
    expect(rotuloContador(130)).toBe('130');
  });
});

describe('agruparPorTipo', () => {
  it('junta o mesmo aviso de automação em vários chamados numa linha', () => {
    const lista = [n('automacao', '1', AVISO, 1), n('automacao', '2', AVISO, 2), n('automacao', '3', AVISO, 3), n('automacao', '4', AVISO, 4)];
    const itens = agruparPorTipo(lista);
    expect(itens).toHaveLength(1);
    const g = itens[0];
    expect(g.tipo).toBe('grupo');
    if (g.tipo !== 'grupo') return;
    expect(g.texto).toBe('4 chamados: automação “Sem resposta há 4 horas”');
    expect(g.itens.map((x) => x.chamadoId)).toEqual(['1', '2', '3', '4']);
    // Fica na posição (e com a data) do mais recente.
    expect(g.criadoEm).toBe(lista[0].criadoEm);
  });

  it('não mistura regras diferentes nem tipos diferentes', () => {
    const outra = 'Automação “VIP”: cliente VIP abriu chamado.';
    const itens = agruparPorTipo([n('automacao', '1', AVISO), n('automacao', '2', AVISO), n('automacao', '3', outra), n('sla_vencido', '4', 'SLA vencido · 2h atrasado')]);
    expect(itens.map((i) => i.tipo)).toEqual(['grupo', 'unica', 'unica']);
  });

  it('aviso que não se repete fica solto e a ordem se mantém', () => {
    const a = n('atribuido', '1', 'Chamado atribuído a você', 1);
    const b = n('sla_vencido', '2', 'SLA vencido · 1h', 2);
    const c = n('sla_vencido', '3', 'SLA vencido · 3h', 3);
    const d = n('comentario', '4', 'Novo comentário de Ana', 4);
    const itens = agruparPorTipo([a, b, c, d]);
    expect(itens.map((i) => (i.tipo === 'grupo' ? i.texto : i.notificacao.id))).toEqual([a.id, '2 chamados com SLA vencido', d.id]);
  });

  it('conta comentários e chamados separadamente', () => {
    const itens = agruparPorTipo([n('comentario', '1', 'Novo comentário de Ana'), n('comentario', '1', 'Novo comentário de Bia'), n('comentario', '2', 'Novo comentário de Ana')]);
    expect(itens).toHaveLength(1);
    expect(itens[0].tipo === 'grupo' && itens[0].texto).toBe('3 comentários novos em 2 chamados');
  });

  it('lista vazia continua vazia; mínimo configurável', () => {
    expect(agruparPorTipo([])).toEqual([]);
    const dois = [n('status', '1', 'Status alterado para Resolvido'), n('status', '2', 'Status alterado para Fechado')];
    expect(agruparPorTipo(dois, 3).every((i) => i.tipo === 'unica')).toBe(true);
    expect(agruparPorTipo(dois)[0].tipo === 'grupo' && (agruparPorTipo(dois)[0] as { texto: string }).texto).toBe('2 mudanças de status em 2 chamados');
  });
});
