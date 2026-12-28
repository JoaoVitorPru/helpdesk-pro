import { describe, expect, it } from 'vitest';
import { STATUS_LIST, type Chamado } from './domain';
import {
  CONTA_SOLICITANTE,
  CONTA_TECNICO,
  EXPLICACAO_STATUS_SIMPLES,
  EXTRAS_SOLICITANTE,
  FERRAMENTAS_TECNICO,
  HUBS_TECNICO,
  TELAS_ENTRADA,
  hubDaTela,
  ROTULO_STATUS_SIMPLES,
  chamadosVisiveisPara,
  ehSolicitanteDoChamado,
  ehTecnico,
  podeGerenciar,
  resumoSolicitante,
  telaInicial,
  telasPermitidas,
} from './papeis';
import { traduzirHistoricoSolicitante } from './historicoSimples';

let seq = 0;
function chamado(parcial: Partial<Chamado> = {}): Chamado {
  seq++;
  return {
    id: `c${seq}`,
    codigo: `CH-${1000 + seq}`,
    titulo: 'Teste',
    descricao: '',
    categoria: 'Outro',
    prioridade: 'media',
    status: 'aberto',
    solicitante: 'Ana Souza',
    departamento: 'Financeiro',
    tecnico: null,
    criadoEm: '2026-01-01T10:00:00.000Z',
    atualizadoEm: '2026-01-01T10:00:00.000Z',
    resolvidoEm: null,
    reaberturas: 0,
    resolucoes: 0,
    comentarios: [],
    historico: [],
    satisfacao: null,
    ...parcial,
  };
}

describe('podeGerenciar / ehTecnico', () => {
  it('só técnico gerencia', () => {
    expect(podeGerenciar({ papel: 'tecnico' })).toBe(true);
    expect(podeGerenciar({ papel: 'solicitante' })).toBe(false);
    expect(ehTecnico({ papel: 'tecnico' })).toBe(true);
    expect(ehTecnico({ papel: 'solicitante' })).toBe(false);
  });

  it('sem usuário não gerencia', () => {
    expect(podeGerenciar(null)).toBe(false);
    expect(podeGerenciar(undefined)).toBe(false);
  });
});

describe('chamadosVisiveisPara', () => {
  const daAna = chamado({ solicitante: 'Ana Souza' });
  const doBruno = chamado({ solicitante: 'Bruno Lima' });
  const todos = [daAna, doBruno];

  it('solicitante vê apenas os próprios chamados', () => {
    const vis = chamadosVisiveisPara(todos, { nome: 'Ana Souza', papel: 'solicitante' });
    expect(vis).toEqual([daAna]);
    expect(vis).not.toContain(doBruno);
  });

  it('solicitante sem chamados vê lista vazia', () => {
    expect(chamadosVisiveisPara(todos, { nome: 'Carla', papel: 'solicitante' })).toEqual([]);
  });

  it('técnico vê todos', () => {
    expect(chamadosVisiveisPara(todos, { nome: 'Técnico', papel: 'tecnico' })).toEqual(todos);
  });

  it('renomear no perfil não faz os próprios chamados sumirem (id manda)', () => {
    const meu = chamado({ solicitante: 'Ana Souza', solicitanteId: 'uuid-ana' });
    const vis = chamadosVisiveisPara([meu, doBruno], {
      id: 'uuid-ana',
      nome: 'Ana Souza Silva',
      papel: 'solicitante',
    });
    expect(vis).toEqual([meu]);
  });

  it('homônimo com id diferente não herda chamado alheio pelo nome', () => {
    const daOutraAna = chamado({ solicitante: 'Ana Souza', solicitanteId: 'uuid-outra' });
    expect(
      chamadosVisiveisPara([daOutraAna], { id: 'uuid-ana', nome: 'Ana Souza', papel: 'solicitante' }),
    ).toEqual([]);
    expect(ehSolicitanteDoChamado(daOutraAna, { id: 'uuid-ana', nome: 'Ana Souza' })).toBe(false);
  });

  it('sem id dos dois lados (demo/chamado antigo), o nome decide', () => {
    expect(ehSolicitanteDoChamado(daAna, { nome: 'Ana Souza' })).toBe(true);
    expect(
      ehSolicitanteDoChamado(chamado({ solicitante: 'Ana Souza', solicitanteId: null }), {
        id: 'uuid-ana',
        nome: 'Ana Souza',
      }),
    ).toBe(true);
  });
});

describe('telas por papel', () => {
  it('tela inicial', () => {
    expect(telaInicial('tecnico')).toBe('dashboard');
    expect(telaInicial('solicitante')).toBe('inicio');
  });

  it('telas permitidas', () => {
    expect(telasPermitidas('tecnico')).toEqual([
      'dashboard', 'chamados', 'novo', 'conhecimento',
      'caixa', 'chat',
      'status', 'campo', 'equipes', 'aprovacoes', 'plantao', 'itil',
      'relatorios', 'contratos', 'empresas', 'ativos', 'cmdb', 'catalogo',
      'expediente', 'campos', 'macros', 'automacao', 'integracoes', 'assistente', 'retencao', 'permissoes', 'importar', 'backup', 'auditoria',
      'perfil', 'seguranca', 'aplicativo', 'privacidade',
    ]);
    expect(telasPermitidas('solicitante')).toEqual(['inicio', 'catalogo', 'novo', 'conhecimento', 'conversa', 'equipamentos', 'perfil', 'seguranca', 'aplicativo', 'privacidade']);
  });

  it('técnico não cai na tela de chat do solicitante (e vice-versa)', () => {
    expect(telasPermitidas('tecnico')).not.toContain('conversa');
    expect(telasPermitidas('solicitante')).toContain('conversa');
  });

  it('a tela inicial está entre as permitidas', () => {
    for (const p of ['tecnico', 'solicitante'] as const) {
      expect(telasPermitidas(p)).toContain(telaInicial(p));
    }
  });

  it('solicitante não acessa dashboard nem fila', () => {
    expect(telasPermitidas('solicitante')).not.toContain('dashboard');
    expect(telasPermitidas('solicitante')).not.toContain('chamados');
    // Ferramentas de gestão também ficam fora do solicitante.
    for (const t of ['caixa', 'macros', 'ativos', 'automacao', 'expediente', 'integracoes', 'auditoria', 'chat', 'equipes', 'aprovacoes', 'contratos', 'relatorios'] as const) {
      expect(telasPermitidas('solicitante')).not.toContain(t);
    }
  });
});

describe('resumoSolicitante', () => {
  it('lista vazia', () => {
    expect(resumoSolicitante([])).toEqual({ emAndamento: 0, aguardandoAvaliacao: 0, concluidos: 0, total: 0 });
  });

  it('conta andamento, avaliação pendente e concluídos', () => {
    const lista = [
      chamado({ status: 'aberto' }),
      chamado({ status: 'em_atendimento' }),
      chamado({ status: 'resolvido', satisfacao: null }),
      chamado({ status: 'fechado', satisfacao: undefined }),
      chamado({ status: 'fechado', satisfacao: 5 }),
      chamado({ status: 'resolvido', satisfacao: 3 }),
    ];
    // Rodada 3: categorias exclusivas — os três cartões somam o total
    // (antes concluídos contava também quem aguardava avaliação: 2+2+4 > 6).
    expect(resumoSolicitante(lista)).toEqual({
      emAndamento: 2,
      aguardandoAvaliacao: 2,
      concluidos: 2,
      total: 6,
    });
  });

  it('chamado ativo nunca aguarda avaliação', () => {
    expect(resumoSolicitante([chamado({ status: 'aberto', satisfacao: null })]).aguardandoAvaliacao).toBe(0);
  });
});

describe('rótulos simples', () => {
  it('cobrem todos os status com o texto esperado', () => {
    expect(ROTULO_STATUS_SIMPLES).toEqual({
      aberto: 'Aguardando atendimento',
      em_atendimento: 'Sendo atendido',
      aguardando_solicitante: 'Precisamos da sua resposta',
      resolvido: 'Resolvido',
      fechado: 'Concluído',
    });
  });

  it('todo status tem explicação não vazia e sem jargão de gestão', () => {
    for (const s of STATUS_LIST) {
      expect(EXPLICACAO_STATUS_SIMPLES[s].trim().length).toBeGreaterThan(10);
      expect(EXPLICACAO_STATUS_SIMPLES[s]).not.toMatch(/SLA|fila|ranking/i);
    }
  });
});

describe('navegação v8 (hubs + conta)', () => {
  it('toda ferramenta do técnico mora em exatamente um lugar: Entrada, um hub ou a conta', () => {
    const lugares = [...TELAS_ENTRADA, ...HUBS_TECNICO.flatMap((h) => h.telas), ...CONTA_TECNICO];
    expect([...lugares].sort()).toEqual([...FERRAMENTAS_TECNICO].sort());
    expect(new Set(lugares).size).toBe(lugares.length);
  });

  it('conversa mora na Ajuda, não na conta; o resto dos extras é a conta', () => {
    expect(CONTA_SOLICITANTE).not.toContain('conversa');
    expect([...EXTRAS_SOLICITANTE].sort()).toEqual(['conversa', ...CONTA_SOLICITANTE].sort());
  });

  it('hubDaTela acha o hub e devolve null fora deles', () => {
    expect(hubDaTela('itil')).toBe('operacao');
    expect(hubDaTela('macros')).toBe('configuracao');
    expect(hubDaTela('campos')).toBe('configuracao');
    expect(hubDaTela('retencao')).toBe('configuracao');
    expect(hubDaTela('assistente')).toBe('configuracao');
    expect(hubDaTela('relatorios')).toBe('gestao');
    expect(hubDaTela('auditoria')).toBe('configuracao');
    expect(hubDaTela('caixa')).toBeNull();
    expect(hubDaTela('dashboard')).toBeNull();
  });
});

describe('histórico em linguagem simples (Onda 2)', () => {
  it('traduz status (com pausa de SLA), atribuição e escalonamento', () => {
    expect(traduzirHistoricoSolicitante('Status alterado de Em atendimento para Aguardando solicitante (relógio de SLA pausado)'))
      .toBe('Seu pedido agora está: precisamos da sua resposta');
    expect(traduzirHistoricoSolicitante('Status alterado de Aberto para Em atendimento'))
      .toBe('Seu pedido agora está: sendo atendido');
    expect(traduzirHistoricoSolicitante('Status alterado de Resolvido para Fechado'))
      .toBe('Seu pedido agora está: concluído');
    expect(traduzirHistoricoSolicitante('Atribuído para Alex Ribeiro'))
      .toBe('Alex Ribeiro passou a cuidar do seu pedido');
    expect(traduzirHistoricoSolicitante('Escalonamento automático: prioridade alta. Motivo qualquer'))
      .toBe('A equipe foi avisada para dar prioridade ao seu pedido');
    expect(traduzirHistoricoSolicitante('Chamado criado pelo catálogo'))
      .toBe('Você abriu este pedido por um serviço');
    expect(traduzirHistoricoSolicitante('Chamado aberto por Fernanda Rocha')).toBe('Você abriu este pedido');
    expect(traduzirHistoricoSolicitante('Atendimento avaliado pelo solicitante: 5 de 5 (Excelente)'))
      .toBe('Você avaliou o atendimento com 5 de 5');
    expect(traduzirHistoricoSolicitante('Fechado automaticamente após 7 dias aguardando o solicitante'))
      .toBe('Seu pedido foi concluído depois de 7 dias sem resposta');
  });

  it('evento interno da equipe não aparece para quem pediu (null)', () => {
    for (const ev of [
      'Prioridade alterada de Média para Alta',
      'Categoria alterada de Rede para Windows',
      'Tag adicionada: vip',
      'Macro “Recebido” aplicada por Marina Costa',
      'Automação “Regra X”: feito',
      'Ação em lote: prioridade alta',
      'Transferido para a equipe Infraestrutura',
      'Andar: 2º (campo personalizado)',
      'Tempo apontado: 30 min',
      'Vinculado como filho de CH-1000 por Alex',
    ]) expect(traduzirHistoricoSolicitante(ev), ev).toBeNull();
  });
});
