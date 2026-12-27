import { describe, expect, it } from 'vitest';
import { STATUS_LIST, TRANSICOES, aplicarTransicao, type Chamado } from './domain';
import { TOTAL_CORES_AVATAR, iniciaisDoNome, indiceCorAvatar } from './avatar';
import {
  acoesDisponiveis,
  agruparPorStatus,
  assumirChamado,
  atribuirChamado,
  exigeConfirmacao,
  podeAssumir,
  proximaAcao,
  rotuloTransicao,
  validarDrop,
} from './fluxo';
import {
  MAX_NOTIFICACOES,
  chaveLidas,
  contarNaoLidas,
  gerarNotificacoes,
  marcarLida,
  marcarTodasLidas,
  montarPainel,
  podarLidas,
  rotuloContador,
} from './notificacoes';
import { numerosVitrine } from './vitrine';
import { chamadosSeed } from './seed';

const AGORA = new Date('2026-12-22T12:00:00.000Z');
const H = 3_600_000;
const ha = (horas: number) => new Date(AGORA.getTime() - horas * H).toISOString();

const base: Chamado = {
  id: 'c1',
  codigo: 'CH-2001',
  titulo: 'VPN cai a cada 10 minutos',
  descricao: 'A VPN desconecta sozinha.',
  categoria: 'Rede',
  prioridade: 'media', // SLA de 24h
  status: 'aberto',
  solicitante: 'Fernanda Rocha',
  departamento: 'Financeiro',
  tecnico: null,
  criadoEm: ha(1),
  atualizadoEm: ha(1),
  resolvidoEm: null,
  reaberturas: 0,
  resolucoes: 0,
  comentarios: [],
  historico: [],
};

const tecnico = { nome: 'Alex Ribeiro', papel: 'tecnico' as const };
const solicitante = { nome: 'Fernanda Rocha', papel: 'solicitante' as const };

describe('avatar', () => {
  it('usa a inicial do primeiro e do último nome', () => {
    expect(iniciaisDoNome('Maria Silva')).toBe('MS');
    expect(iniciaisDoNome('fernanda rocha')).toBe('FR');
    expect(iniciaisDoNome('  Marina  ')).toBe('M');
    expect(iniciaisDoNome('')).toBe('?');
    expect(iniciaisDoNome('élio ávila')).toBe('ÉÁ');
  });

  it('cor é determinística, dentro da paleta e ignora caixa/acentos/espaços', () => {
    const i = indiceCorAvatar('Alex Ribeiro');
    expect(i).toBe(indiceCorAvatar('Alex Ribeiro'));
    expect(i).toBe(indiceCorAvatar('  joao   prudencio '));
    for (const nome of ['Ana', 'Bruno Lima', 'Carla', 'Rafael Almeida', 'Beatriz Santos', '']) {
      const x = indiceCorAvatar(nome);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(TOTAL_CORES_AVATAR);
      expect(Number.isInteger(x)).toBe(true);
    }
  });

  it('nomes diferentes se espalham pela paleta', () => {
    const nomes = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gabi', 'Hugo', 'Iara', 'Júlio', 'Karen', 'Lucas'];
    expect(new Set(nomes.map((n) => indiceCorAvatar(n))).size).toBeGreaterThanOrEqual(4);
  });
});

describe('ações rápidas: próximo status', () => {
  it('segue o caminho principal Aberto → Em atendimento → Resolvido → Fechado', () => {
    expect(proximaAcao({ status: 'aberto' })).toMatchObject({ para: 'em_atendimento', rotulo: 'Iniciar', descricao: 'Iniciar atendimento' });
    expect(proximaAcao({ status: 'em_atendimento' })).toMatchObject({ para: 'resolvido', rotulo: 'Resolver' });
    expect(proximaAcao({ status: 'resolvido' })).toMatchObject({ para: 'fechado', rotulo: 'Fechar', descricao: 'Fechar chamado' });
    expect(proximaAcao({ status: 'fechado' })).toBeNull();
  });

  it('a próxima ação é sempre uma transição válida', () => {
    for (const s of STATUS_LIST) {
      const acao = proximaAcao({ status: s });
      if (acao) expect(TRANSICOES[s]).toContain(acao.para);
    }
  });

  it('lista todas as transições disponíveis com rótulos do detalhe', () => {
    expect(acoesDisponiveis({ status: 'resolvido' }).map((a) => a.para)).toEqual(['fechado', 'em_atendimento']);
    expect(rotuloTransicao('resolvido', 'em_atendimento')).toBe('Voltar para atendimento');
    expect(rotuloTransicao('fechado', 'aberto')).toBe('Reabrir chamado');
    expect(rotuloTransicao('em_atendimento', 'aberto')).toBe('Voltar para a fila');
  });

  it('só fechar exige confirmação', () => {
    expect(exigeConfirmacao('fechado')).toBe(true);
    expect(exigeConfirmacao('resolvido')).toBe(false);
    expect(exigeConfirmacao('em_atendimento')).toBe(false);
  });
});

describe('assumir chamado', () => {
  it('técnico pode assumir chamado ativo que não é dele', () => {
    expect(podeAssumir(base, tecnico)).toBe(true);
    expect(podeAssumir({ ...base, tecnico: 'Marina Costa' }, tecnico)).toBe(true);
    expect(podeAssumir({ ...base, tecnico: 'Alex Ribeiro' }, tecnico)).toBe(false);
    expect(podeAssumir({ ...base, status: 'resolvido' }, tecnico)).toBe(false);
    expect(podeAssumir(base, solicitante)).toBe(false);
  });

  it('atribuir registra no histórico sem mutar o original', () => {
    const novo = atribuirChamado(base, 'Alex Ribeiro', AGORA);
    expect(novo.tecnico).toBe('Alex Ribeiro');
    expect(novo.atualizadoEm).toBe(AGORA.toISOString());
    expect(novo.historico.at(-1)?.descricao).toBe('Atribuído para Alex Ribeiro');
    expect(base.tecnico).toBeNull();
    expect(base.historico).toHaveLength(0);
    expect(atribuirChamado(novo, null, AGORA).historico.at(-1)?.descricao).toBe('Atribuição removida');
  });

  it('assumirChamado é atalho para atribuir a si mesmo', () => {
    expect(assumirChamado(base, tecnico, AGORA).tecnico).toBe('Alex Ribeiro');
  });
});

describe('quadro: validação do drop', () => {
  it('aceita só transições válidas', () => {
    expect(validarDrop('aberto', 'em_atendimento')).toEqual({ ok: true });
    expect(validarDrop('aberto', 'fechado')).toEqual({ ok: true });
    expect(validarDrop('resolvido', 'em_atendimento')).toEqual({ ok: true });
    const r = validarDrop('aberto', 'resolvido');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.motivo).toBe('transicao_invalida');
      expect(r.mensagem).toContain('Aberto');
      expect(r.mensagem).toContain('Aguardando solicitante');
    }
  });

  it('soltar na mesma coluna não é transição', () => {
    const r = validarDrop('fechado', 'fechado');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toBe('mesmo_status');
  });

  it('é coerente com TRANSICOES para todos os pares', () => {
    for (const de of STATUS_LIST)
      for (const para of STATUS_LIST) expect(validarDrop(de, para).ok).toBe(TRANSICOES[de].includes(para));
  });

  it('agrupa por status mantendo a ordem', () => {
    const a = { ...base, id: 'a' };
    const b = { ...base, id: 'b', status: 'resolvido' as const };
    const c = { ...base, id: 'c' };
    const g = agruparPorStatus([a, b, c]);
    expect(g.aberto.map((x) => x.id)).toEqual(['a', 'c']);
    expect(g.resolvido.map((x) => x.id)).toEqual(['b']);
    expect(g.em_atendimento).toEqual([]);
    expect(g.fechado).toEqual([]);
  });
});

describe('notificações', () => {
  it('avisa atribuição ao usuário (inclusive via ação rápida)', () => {
    const c = atribuirChamado(base, 'Alex Ribeiro', new Date(AGORA.getTime() - 10 * 60_000));
    const ns = gerarNotificacoes([c], tecnico, AGORA);
    const atr = ns.find((n) => n.tipo === 'atribuido');
    expect(atr).toMatchObject({ chamadoId: 'c1', codigo: 'CH-2001', texto: 'Chamado atribuído a você' });
    // Atribuição para outra pessoa não notifica o João.
    expect(gerarNotificacoes([atribuirChamado(base, 'Marina Costa', AGORA)], tecnico, AGORA).some((n) => n.tipo === 'atribuido')).toBe(false);
  });

  it('avisa comentário de outra pessoa em chamado do usuário, nunca o próprio', () => {
    const c: Chamado = {
      ...base,
      tecnico: 'Alex Ribeiro',
      comentarios: [
        { id: 'm1', autor: 'Fernanda Rocha', papel: 'solicitante', texto: 'Voltou a cair', criadoEm: ha(0.5) },
        { id: 'm2', autor: 'Alex Ribeiro', papel: 'tecnico', texto: 'Verificando', criadoEm: ha(0.4) },
      ],
    };
    const doJoao = gerarNotificacoes([c], tecnico, AGORA).filter((n) => n.tipo === 'comentario');
    expect(doJoao).toHaveLength(1);
    expect(doJoao[0]).toMatchObject({ autor: 'Fernanda Rocha', texto: 'Novo comentário de Fernanda Rocha' });
    const daFernanda = gerarNotificacoes([c], solicitante, AGORA).filter((n) => n.tipo === 'comentario');
    expect(daFernanda.map((n) => n.autor)).toEqual(['Alex Ribeiro']);
    // Chamado de outras pessoas não interessa.
    expect(gerarNotificacoes([c], { nome: 'Rafael Almeida', papel: 'tecnico' }, AGORA).some((n) => n.tipo === 'comentario')).toBe(false);
  });

  it('avisa SLA em risco/vencido dos chamados do usuário e, para técnico, dos sem técnico', () => {
    const risco = { ...base, id: 'r', criadoEm: ha(20) }; // 20h de 24h = 83%
    const vencido = { ...base, id: 'v', criadoEm: ha(30), tecnico: 'Marina Costa' };
    const tranquilo = { ...base, id: 't', criadoEm: ha(2) };
    const doJoao = gerarNotificacoes([risco, vencido, tranquilo], tecnico, AGORA);
    expect(doJoao.filter((n) => n.tipo === 'sla_risco').map((n) => n.chamadoId)).toEqual(['r']);
    // Vencido é da Marina e foi aberto pela Fernanda: não é do João.
    expect(doJoao.some((n) => n.chamadoId === 'v' && n.tipo === 'sla_vencido')).toBe(false);
    const daFernanda = gerarNotificacoes([risco, vencido, tranquilo], solicitante, AGORA);
    expect(daFernanda.filter((n) => n.tipo.startsWith('sla')).map((n) => `${n.tipo}:${n.chamadoId}`).sort()).toEqual([
      'sla_risco:r',
      'sla_vencido:v',
    ]);
  });

  it('SLA de chamado encerrado não notifica; mudar de risco para vencido gera id novo', () => {
    const encerrado = { ...base, criadoEm: ha(30), status: 'resolvido' as const, resolvidoEm: ha(1) };
    expect(gerarNotificacoes([encerrado], solicitante, AGORA).some((n) => n.tipo.startsWith('sla'))).toBe(false);
    const c = { ...base, criadoEm: ha(20) };
    const antes = gerarNotificacoes([c], solicitante, AGORA).find((n) => n.tipo === 'sla_risco')!;
    const depois = gerarNotificacoes([c], solicitante, new Date(AGORA.getTime() + 5 * H)).find((n) => n.tipo === 'sla_vencido')!;
    expect(antes.id).not.toBe(depois.id);
  });

  it('avisa mudança de status em chamado do usuário (ex.: movido no quadro)', () => {
    const movido = aplicarTransicao({ ...base, tecnico: 'Alex Ribeiro' }, 'em_atendimento', new Date(AGORA.getTime() - 60_000));
    const daFernanda = gerarNotificacoes([movido], solicitante, AGORA).filter((n) => n.tipo === 'status');
    expect(daFernanda).toHaveLength(1);
    expect(daFernanda[0].texto).toBe('Seu pedido agora está: sendo atendido');
  });

  it('evento fora da janela de 72h só fica enquanto não lido; ordena do mais recente; painel com teto avisado', () => {
    const antigo = atribuirChamado(base, 'Alex Ribeiro', new Date(AGORA.getTime() - 100 * H));
    const doAntigo = gerarNotificacoes([antigo], tecnico, AGORA).filter((n) => n.tipo === 'atribuido');
    expect(doAntigo).toHaveLength(1);
    expect(doAntigo[0].antiga).toBe(true);
    expect(montarPainel(doAntigo, new Set([doAntigo[0].id])).todas).toHaveLength(0); // lido e antigo: sai

    const muitos = Array.from({ length: 50 }, (_, i) =>
      atribuirChamado({ ...base, id: `x${i}`, codigo: `CH-${3000 + i}` }, 'Alex Ribeiro', new Date(AGORA.getTime() - i * 60_000)),
    );
    const ns = gerarNotificacoes(muitos, tecnico, AGORA);
    expect(ns).toHaveLength(50); // sem teto calado na geração
    for (let i = 1; i < ns.length; i++) {
      expect(new Date(ns[i - 1].criadoEm).getTime()).toBeGreaterThanOrEqual(new Date(ns[i].criadoEm).getTime());
    }
    const painel = montarPainel(ns, new Set());
    expect(painel.visiveis).toHaveLength(MAX_NOTIFICACOES);
    expect(painel.ocultas).toBe(50 - MAX_NOTIFICACOES);
    expect(painel.ocultasNaoLidas).toBe(50 - MAX_NOTIFICACOES);
  });

  it('ids são estáveis entre gerações (permite guardar as lidas)', () => {
    const seed = chamadosSeed();
    const agora = new Date();
    const a = gerarNotificacoes(seed, tecnico, agora).map((n) => n.id);
    const b = gerarNotificacoes(seed, tecnico, agora).map((n) => n.id);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
  });

  it('seed já gera avisos de SLA na carga inicial', () => {
    const ns = gerarNotificacoes(chamadosSeed(), tecnico, new Date());
    expect(ns.some((n) => n.tipo === 'sla_risco' || n.tipo === 'sla_vencido')).toBe(true);
  });

  it('contagem, marcar lida e marcar todas', () => {
    const c = atribuirChamado({ ...base, criadoEm: ha(20) }, 'Alex Ribeiro', AGORA);
    const ns = gerarNotificacoes([c], tecnico, AGORA);
    expect(ns.length).toBeGreaterThanOrEqual(2);
    const vazio = new Set<string>();
    expect(contarNaoLidas(ns, vazio)).toBe(ns.length);
    const uma = marcarLida(vazio, ns[0].id);
    expect(vazio.size).toBe(0);
    expect(contarNaoLidas(ns, uma)).toBe(ns.length - 1);
    const todas = marcarTodasLidas(ns, new Set(['outra']));
    expect(contarNaoLidas(ns, todas)).toBe(0);
    expect(todas.has('outra')).toBe(true);
  });

  it('contador, chave por usuário e poda', () => {
    expect(rotuloContador(0)).toBe('');
    expect(rotuloContador(3)).toBe('3');
    expect(rotuloContador(12)).toBe('12');
    expect(chaveLidas({ nome: 'Alex Ribeiro' })).not.toBe(chaveLidas({ nome: 'Fernanda Rocha' }));
    expect(chaveLidas({ id: 'uuid-1', nome: 'João' })).toContain('uuid-1');
    const ids = new Set(Array.from({ length: 10 }, (_, i) => `n${i}`));
    expect(podarLidas(ids, 3)).toEqual(['n7', 'n8', 'n9']);
  });
});

describe('números da tela de login', () => {
  it('calcula resolvidos, % SLA e satisfação do seed', () => {
    const n = numerosVitrine(chamadosSeed(), new Date());
    expect(n.resolvidos).toBeGreaterThan(0);
    expect(n.slaCumprido).not.toBeNull();
    expect(n.slaCumprido!).toBeGreaterThanOrEqual(0);
    expect(n.slaCumprido!).toBeLessThanOrEqual(100);
    expect(n.satisfacao).not.toBeNull();
    expect(n.satisfacao!).toBeGreaterThanOrEqual(1);
    expect(n.satisfacao!).toBeLessThanOrEqual(5);
  });

  it('sem dados, retorna vazios', () => {
    expect(numerosVitrine([], AGORA)).toEqual({ resolvidos: 0, slaCumprido: null, satisfacao: null, avaliacoes: 0 });
  });
});
