import { describe, expect, it } from 'vitest';
import {
  JANELA_NOTIFICACAO_HORAS,
  MAX_NOTIFICACOES,
  RETENCAO_NAO_LIDA_DIAS,
  agruparPorTipo,
  eventoDaPropriaPessoa,
  gerarNotificacoes,
  montarPainel,
  rotuloContador,
  rotuloContadorCurto,
  type Notificacao,
  type TipoNotificacao,
} from './notificacoes';
import { aplicarTransicao } from './domain';
import { atribuirChamado, carimbarAutor } from './fluxo';
import { chamadoTeste } from './fabricaTeste';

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

  it('grupo do solicitante fala simples, sem SLA/status/comentário', () => {
    const vencidos = agruparPorTipo([n('sla_vencido', '1', 'x'), n('sla_vencido', '2', 'y')], 2, 'solicitante');
    expect(vencidos[0].tipo === 'grupo' && vencidos[0].texto).toBe('2 chamados passaram do prazo combinado');
    const msgs = agruparPorTipo([n('comentario', '1', 'x'), n('comentario', '2', 'y')], 2, 'solicitante');
    expect(msgs[0].tipo === 'grupo' && msgs[0].texto).toBe('2 mensagens novas em 2 chamados');
    const status = agruparPorTipo([n('status', '1', 'x'), n('status', '2', 'y')], 2, 'solicitante');
    expect(status[0].tipo === 'grupo' && status[0].texto).toBe('2 chamados mudaram de situação');
  });

  it('lista vazia continua vazia; mínimo configurável', () => {
    expect(agruparPorTipo([])).toEqual([]);
    const dois = [n('status', '1', 'Status alterado para Resolvido'), n('status', '2', 'Status alterado para Fechado')];
    expect(agruparPorTipo(dois, 3).every((i) => i.tipo === 'unica')).toBe(true);
    expect(agruparPorTipo(dois)[0].tipo === 'grupo' && (agruparPorTipo(dois)[0] as { texto: string }).texto).toBe('2 mudanças de status em 2 chamados');
  });
});

const AGORA = new Date('2026-12-22T12:00:00.000Z');
const H = 3_600_000;
const haH = (h: number) => new Date(AGORA.getTime() - h * H);
const alex = { nome: 'Alex Ribeiro', papel: 'tecnico' as const, id: 'u-alex' };
const bia = { nome: 'Bia Lima', papel: 'tecnico' as const, id: 'u-bia' };
const fernanda = { nome: 'Fernanda Rocha', papel: 'solicitante' as const, id: 'u-fer' };

describe('notificações: ação da própria pessoa não vira aviso para ela', () => {
  const base = chamadoTeste({ solicitante: 'Fernanda Rocha', tecnico: 'Alex Ribeiro', criadoEm: haH(1).toISOString() });

  it('status mudado por mim (autor no evento) não me avisa; avisa a solicitante', () => {
    const movido = carimbarAutor(aplicarTransicao(base, 'em_atendimento', haH(0.5)), base, alex);
    expect(gerarNotificacoes([movido], alex, AGORA).filter((x) => x.tipo === 'status')).toHaveLength(0);
    expect(gerarNotificacoes([movido], fernanda, AGORA).filter((x) => x.tipo === 'status')).toHaveLength(1);
  });

  it('assumir sozinho não gera "atribuído a você"; atribuição feita por outra pessoa gera', () => {
    const semTec = { ...base, tecnico: null };
    const assumido = carimbarAutor(atribuirChamado(semTec, 'Alex Ribeiro', haH(0.5), 'u-alex'), semTec, alex);
    expect(gerarNotificacoes([assumido], alex, AGORA).filter((x) => x.tipo === 'atribuido')).toHaveLength(0);
    const daBia = carimbarAutor(atribuirChamado(semTec, 'Alex Ribeiro', haH(0.5), 'u-alex'), semTec, bia);
    expect(gerarNotificacoes([daBia], alex, AGORA).filter((x) => x.tipo === 'atribuido')).toHaveLength(1);
  });

  it('conta real: o id do autor (historico.autor_id) decide, mesmo com nome igual', () => {
    expect(eventoDaPropriaPessoa({ autorId: 'u-alex' }, alex)).toBe(true);
    expect(eventoDaPropriaPessoa({ autorId: 'u-outro', autor: 'Alex Ribeiro' }, alex)).toBe(false);
    expect(eventoDaPropriaPessoa({ autor: 'Alex Ribeiro' }, { nome: 'Alex Ribeiro' })).toBe(true);
  });

  it('sem autor conhecido não se inventa: continua avisando', () => {
    const semAutor = aplicarTransicao(base, 'em_atendimento', haH(0.5)); // dado antigo/automação
    expect(eventoDaPropriaPessoa(semAutor.historico.at(-1)!, alex)).toBe(false);
    expect(gerarNotificacoes([semAutor], alex, AGORA).filter((x) => x.tipo === 'status')).toHaveLength(1);
  });

  it('carimbo só nos eventos novos e não sobrescreve autor já gravado', () => {
    const um = carimbarAutor(aplicarTransicao(base, 'em_atendimento', haH(0.5)), base, bia);
    const dois = carimbarAutor(aplicarTransicao(um, 'aguardando_solicitante', haH(0.2)), um, alex);
    expect(dois.historico.at(-2)!.autor).toBe('Bia Lima');
    expect(dois.historico.at(-1)!.autor).toBe('Alex Ribeiro');
    expect(dois.historico.at(-1)!.autorId).toBe('u-alex');
  });
});

describe('notificações: SLA vencido no topo e nunca some calado', () => {
  it('vencido vem antes dos avisos recentes, o mais atrasado primeiro', () => {
    // Média (24 h): vencidos há 76 h e há 6 h; comentário de 1 min atrás.
    const muitoVencido = chamadoTeste({ id: 'mv', tecnico: 'Alex Ribeiro', criadoEm: haH(100).toISOString() });
    const poucoVencido = chamadoTeste({ id: 'pv', tecnico: 'Alex Ribeiro', criadoEm: haH(30).toISOString() });
    const comComentario = chamadoTeste({
      id: 'cc', tecnico: 'Alex Ribeiro', criadoEm: haH(1).toISOString(),
      comentarios: [{ id: 'k', autor: 'Fernanda Rocha', papel: 'solicitante', texto: 'oi', criadoEm: haH(0.02).toISOString() }],
    });
    const ns = gerarNotificacoes([comComentario, poucoVencido, muitoVencido], alex, AGORA);
    expect(ns.map((x) => `${x.tipo}:${x.chamadoId}`).slice(0, 3)).toEqual(['sla_vencido:mv', 'sla_vencido:pv', 'comentario:cc']);
  });

  it('com mais avisos que o teto, vencido continua visível e o resto é contado', () => {
    const vencido = chamadoTeste({ id: 'venc', tecnico: 'Alex Ribeiro', criadoEm: haH(200).toISOString() });
    const muitos = Array.from({ length: 40 }, (_, i) =>
      carimbarAutor(atribuirChamado(chamadoTeste({ id: `x${i}`, criadoEm: haH(0.5).toISOString() }), 'Alex Ribeiro', new Date(AGORA.getTime() - i * 60_000)), null, bia),
    );
    const ns = gerarNotificacoes([...muitos, vencido], alex, AGORA);
    const painel = montarPainel(ns, new Set());
    expect(painel.visiveis).toHaveLength(MAX_NOTIFICACOES);
    expect(painel.visiveis[0].tipo).toBe('sla_vencido');
    expect(painel.ocultas).toBe(ns.length - MAX_NOTIFICACOES);
    expect(painel.ocultasNaoLidas).toBe(painel.ocultas);
  });

  it('acima do teto, corta lidas (mais antigas) antes das não lidas', () => {
    const lista = Array.from({ length: MAX_NOTIFICACOES + 5 }, (_, i) => n('comentario', `c${i}`, 'x', i));
    const lidas = new Set(lista.slice(0, 10).map((x) => x.id)); // as 10 mais recentes já lidas
    const painel = montarPainel(lista, lidas);
    expect(painel.visiveis).toHaveLength(MAX_NOTIFICACOES);
    // Todas as 25 não lidas ficam; das 10 lidas, ficam as 5 mais recentes.
    expect(painel.visiveis.filter((x) => !lidas.has(x.id))).toHaveLength(MAX_NOTIFICACOES - 5);
    expect(painel.visiveis.filter((x) => lidas.has(x.id)).map((x) => x.id)).toEqual(lista.slice(0, 5).map((x) => x.id));
    expect(painel.ocultasNaoLidas).toBe(0);
    // Ordem preservada.
    expect(painel.visiveis.map((x) => x.id)).toEqual(lista.filter((x) => painel.visiveis.includes(x)).map((x) => x.id));
  });
});

describe(`notificações: não lida não expira em ${JANELA_NOTIFICACAO_HORAS} h`, () => {
  const comentado = (horas: number) =>
    chamadoTeste({
      id: `s${horas}`, solicitante: 'Fernanda Rocha', status: 'resolvido', criadoEm: haH(horas + 1).toISOString(), resolvidoEm: haH(horas).toISOString(),
      comentarios: [{ id: `r${horas}`, autor: 'Alex Ribeiro', papel: 'tecnico', texto: 'Resolvido', criadoEm: haH(horas).toISOString() }],
    });

  it('resposta de 5 dias atrás, não lida, continua para a solicitante (marcada antiga)', () => {
    const ns = gerarNotificacoes([comentado(5 * 24)], fernanda, AGORA);
    expect(ns).toHaveLength(1);
    expect(ns[0].antiga).toBe(true);
    expect(montarPainel(ns, new Set()).visiveis).toHaveLength(1);
  });

  it('depois de lida (e antiga), sai do painel; recente lida continua', () => {
    const antiga = gerarNotificacoes([comentado(5 * 24)], fernanda, AGORA);
    expect(montarPainel(antiga, new Set([antiga[0].id])).todas).toHaveLength(0);
    const recente = gerarNotificacoes([comentado(2)], fernanda, AGORA);
    expect(recente[0].antiga).toBeUndefined();
    expect(montarPainel(recente, new Set([recente[0].id])).visiveis).toHaveLength(1);
  });

  it(`teto de retenção: com mais de ${RETENCAO_NAO_LIDA_DIAS} dias não aparece (a tela avisa esse teto)`, () => {
    expect(gerarNotificacoes([comentado((RETENCAO_NAO_LIDA_DIAS + 1) * 24)], fernanda, AGORA)).toHaveLength(0);
  });
});
