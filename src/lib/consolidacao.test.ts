// Regressões da consolidação das 10 varreduras (v7.1.0): cada bloco cobre
// correções que antes passavam sem teste.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  calcularMetricas,
  dataCalendarioValida,
  estadoSla,
  filtrarPorPeriodo,
  mediaSatisfacao,
  normalizarChamado,
  situacaoPrimeiraResposta,
  type Chamado,
} from './domain';
import { analisarTextoBackup, montarBackup, resumirBackup, validarBackup } from './backup';
import { carregarOperacao, chaveOperacao, escopoDaConta, limparEscopo, salvarParte, valido } from './operacao';
import { divergenciaRemetente, htmlParaTexto, limparTextoExterno, parsearEml, parsearRemetente } from './email';
import { dimensoesImagem, inspecionarImagem, tipoRealImagem } from './imagem';
import { criarAprovacao, decidirEtapa, estadoAprovacao } from './aprovacoes';
import { avancarMudanca, bloqueioMudanca, novaMudanca, novoProblema, refletirFechamentoNosChamados, vincularChamadoAoProblema } from './itil';
import { apontamentosDoMes, situacaoContrato, validarContrato, type Apontamento, type Contrato } from './contratos';
import { conflitosPlantao, horasPlantaoPorTecnico, trocarPlantaoValidado, type TurnoPlantao } from './plantao';
import { encerrarConversa, enviarMensagem, iniciarConversa, pedirChamado } from './chat';
import { triar } from './triagem';
import { EXPEDIENTE_PADRAO, completarFeriados, validarExpediente } from './expediente';
import { jaAplicada, previaRegra, type Regra } from './regras';
import { mesclarChamadoConcorrente } from './repositorio';

const AGORA = new Date('2026-12-23T12:00:00.000Z');

function chamado(parcial: Partial<Chamado> = {}): Chamado {
  return {
    id: 'c1',
    codigo: 'CH-1001',
    titulo: 'Outlook não sincroniza',
    descricao: 'Pede senha toda hora',
    categoria: 'Microsoft 365',
    prioridade: 'alta',
    status: 'aberto',
    solicitante: 'Fernanda Rocha',
    departamento: 'Financeiro',
    tecnico: null,
    criadoEm: '2026-12-22T08:00:00.000Z',
    atualizadoEm: '2026-12-22T08:00:00.000Z',
    resolvidoEm: null,
    reaberturas: 0,
    resolucoes: 0,
    comentarios: [],
    historico: [],
    ...parcial,
  };
}

function storageEmMemoria(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', storageEmMemoria());
});

describe('escopo por usuário (item 1)', () => {
  it('cadastros de uma conta não vazam para outra e limparEscopo apaga só a dela', () => {
    salvarParte(escopoDaConta('u1'), 'macros', []);
    salvarParte(escopoDaConta('u2'), 'macros', []);
    localStorage.setItem('helpdesk-pro-v4:conta:macros', '[]');
    limparEscopo(escopoDaConta('u1'));
    expect(localStorage.getItem(chaveOperacao(escopoDaConta('u1'), 'macros'))).toBeNull();
    expect(localStorage.getItem(chaveOperacao(escopoDaConta('u2'), 'macros'))).not.toBeNull();
    expect(localStorage.getItem('helpdesk-pro-v4:conta:macros')).toBeNull();
  });
});

describe('backup profundo (item 2)', () => {
  const pacoteValido = () => montarBackup([chamado()], carregarOperacao('demo', AGORA), 'Jota', 'demo', '7.1.0', AGORA);

  it('aceita o próprio backup e resume cargos/regras/caixa/conversas', () => {
    const p = pacoteValido();
    const r = validarBackup(JSON.parse(JSON.stringify(p)));
    expect(r.ok).toBe(true);
    const resumo = resumirBackup(p);
    expect(resumo.cargos).toBeGreaterThan(0);
    expect(resumo.regras).toBeGreaterThan(0);
    expect(resumo.caixa).toBe(5);
    expect(resumo.conversas).toBe(1);
  });

  it('recusa parcial, enum inválido, contador negativo, id duplicado e data inexistente', () => {
    const base = JSON.parse(JSON.stringify(pacoteValido())) as Record<string, unknown>;
    const parcial = structuredClone(base) as { operacao: Record<string, unknown> };
    delete parcial.operacao.macros;
    expect(validarBackup(parcial).ok, 'parcial').toBe(false);

    const enumRuim = structuredClone(base) as { chamados: { categoria: string }[] };
    enumRuim.chamados[0]!.categoria = 'Inventada';
    expect(validarBackup(enumRuim).ok, 'enumRuim').toBe(false);

    const negativo = structuredClone(base) as { chamados: { reaberturas: number }[] };
    negativo.chamados[0]!.reaberturas = -1;
    expect(validarBackup(negativo).ok, 'negativo').toBe(false);

    const duplicado = structuredClone(base) as { chamados: unknown[] };
    duplicado.chamados.push(structuredClone(duplicado.chamados[0]));
    expect(validarBackup(duplicado).ok, 'duplicado').toBe(false);

    const dataRuim = structuredClone(base) as { chamados: { criadoEm: string }[] };
    dataRuim.chamados[0]!.criadoEm = '2026-02-31T10:00:00.000Z';
    expect(validarBackup(dataRuim).ok, 'dataRuim').toBe(false);
  });

  it('descarta campo desconhecido e aceita BOM no texto', () => {
    const base = JSON.parse(JSON.stringify(pacoteValido())) as { chamados: Record<string, unknown>[]; checksum?: string };
    delete base.checksum; // arquivo antigo sem checksum: campo desconhecido é descartado
    base.chamados[0]!.campoInventado = 'x';
    const r = analisarTextoBackup('\uFEFF' + JSON.stringify(base));
    expect(r.ok).toBe(true);
    if (r.ok) expect('campoInventado' in r.pacote.chamados[0]!).toBe(false);
  });

  it('storage com dado fora do schema não é válido', () => {
    expect(valido('macros', [{ id: 'm1' }])).toBe(false);
    expect(valido('macros', [])).toBe(true);
  });
});

describe('e-mail linear e limpo (item 3)', () => {
  it('entradas patológicas terminam rápido', () => {
    const inicio = performance.now();
    htmlParaTexto('<'.repeat(200_000));
    htmlParaTexto('<script'.repeat(50_000));
    parsearRemetente(' '.repeat(100_000) + 'a@b.com');
    parsearEml(`From: ${' '.repeat(50_000)}a@b.com\r\nSubject: oi\r\n\r\ncorpo`, AGORA);
    expect(performance.now() - inicio).toBeLessThan(2000);
  });

  it('remove bidi/controle e alerta divergência de remetente', () => {
    expect(limparTextoExterno('a\u202Eb\u0007c')).toBe('abc');
    const item = { nome: 'Outra Pessoa', email: 'outra@empresa.com' } as Parameters<typeof divergenciaRemetente>[0];
    expect(divergenciaRemetente(item, chamado({ emailRemetente: 'fernanda@empresa.com' }))).toMatch(/Atenção/);
    expect(divergenciaRemetente({ ...item, email: 'fernanda@empresa.com' }, chamado({ emailRemetente: 'fernanda@empresa.com' }))).toBeNull();
  });
});

describe('imagem por magic bytes (item 4)', () => {
  const png = (largura: number, altura: number) => {
    const b = new Uint8Array(24);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const v = new DataView(b.buffer);
    v.setUint32(16, largura);
    v.setUint32(20, altura);
    return b;
  };
  it('reconhece PNG real, recusa disfarce e teto de pixels', () => {
    expect(tipoRealImagem(png(10, 10))).toBe('png');
    expect(dimensoesImagem(png(10, 20), 'png')).toEqual({ largura: 10, altura: 20 });
    expect(() => inspecionarImagem(new TextEncoder().encode('<svg onload=alert(1)>'))).toThrow();
    expect(() => inspecionarImagem(png(9000, 9000))).toThrow();
    expect(inspecionarImagem(png(100, 100)).tipo).toBe('png');
  });
});

describe('métricas honestas (itens 12 e 19)', () => {
  it('fechar sem resolver não é SLA cumprido nem primeira resposta cumprida', () => {
    const fechado = chamado({ status: 'fechado', resolvidoEm: null, resolucoes: 0 });
    expect(estadoSla(fechado, AGORA)).toBe('sem_resolucao');
    const m = calcularMetricas([fechado], AGORA);
    expect(m.percentualSlaCumprido).toBeNull();
    expect(situacaoPrimeiraResposta(fechado, AGORA).estado).toBe('violada');
  });

  it('taxa de reabertura nunca passa de 100% e satisfação só 1–5 inteiro', () => {
    const c = chamado({ status: 'resolvido', resolvidoEm: '2026-12-22T10:00:00.000Z', resolucoes: 1, reaberturas: 3 });
    expect(calcularMetricas([c], AGORA).taxaReaberturaPercentual).toBeLessThanOrEqual(100);
    expect(mediaSatisfacao([chamado({ satisfacao: 9 }), chamado({ id: 'c2', satisfacao: 4.6 })]).media).toBeNull();
    expect(normalizarChamado(chamado({ satisfacao: 7 })).satisfacao ?? null).toBeNull();
  });

  it('criadoEm futuro fora do período e 2026-02-31 recusado', () => {
    const futuro = chamado({ criadoEm: '2027-01-01T08:00:00.000Z' });
    expect(filtrarPorPeriodo([futuro], 'mes', AGORA)).toEqual([]);
    expect(dataCalendarioValida('2026-02-31')).toBe(false);
    expect(dataCalendarioValida('2026-02-28')).toBe(true);
  });
});

describe('aprovação (itens 7 e 19)', () => {
  it('etapas vazias não é aprovada e solicitante não aprova o próprio pedido', () => {
    expect(estadoAprovacao({ etapas: [] })).toBe('pendente');
    const a = criarAprovacao('CH-1', 'acesso', 'manual', AGORA, { nome: 'Fernanda Rocha', id: 'u9' });
    expect(decidirEtapa(a, 'aprovada', 'Fernanda Rocha', '', AGORA, 'u9').ok).toBe(false);
    const ok = decidirEtapa(a, 'aprovada', 'Gestor', '', AGORA, 'u1');
    expect(ok.ok && ok.aprovacao.etapas[0]!.estado).toBe('aprovada');
  });
});

describe('problema e mudança (itens 11 e 14)', () => {
  it('problema fechado sem solução não resolve chamados; vincular a encerrado é barrado', () => {
    const p = { ...novoProblema({ titulo: 'Rede cai', descricao: 'x', prioridade: 'alta', responsavel: 'Ana', chamados: ['CH-1001'] }, [], AGORA), status: 'fechado' as const };
    expect(refletirFechamentoNosChamados(p, [chamado()], AGORA)).toEqual([]);
    expect(() => vincularChamadoAoProblema(p, 'CH-1002', AGORA)).toThrow();
  });

  it('mudança: janela inválida barra e voltar a rascunho limpa aprovação', () => {
    const m = novaMudanca(
      { titulo: 'Trocar switch', descricao: 'x', planoRetorno: 'voltar', risco: 'baixo', impacto: 'baixo', responsavel: 'Ana', janelaInicio: '2026-12-24T10:00', janelaFim: '2026-12-24T09:00', vinculos: [] },
      [],
      AGORA,
    );
    expect(bloqueioMudanca(m, 'aguardando_aprovacao')).not.toBeNull();
    const aprovada = { ...m, status: 'recusada' as const, aprovadaPor: 'Gestor', resultado: 'ok' };
    const rascunho = avancarMudanca(aprovada, 'rascunho', 'Jota', '', AGORA);
    expect(rascunho.aprovadaPor ?? null).toBeNull();
    expect(rascunho.resultado ?? '').toBe('');
  });
});

describe('contratos por id (item 15)', () => {
  const contrato: Contrato = { id: 'ct1', cliente: 'Clínica Nova', horasMes: 10, empresaId: 'emp1' } as Contrato;
  const apontamento: Apontamento = {
    id: 'ap1', contratoId: 'ct1', empresaId: 'emp1', chamadoCodigo: 'CH-1', departamento: 'TI',
    minutos: 120, tecnico: 'Jota', em: '2026-12-10T10:00:00.000Z', descricao: 'x',
  };
  it('renomear o cliente não zera o consumo e empresa diferente não mistura', () => {
    expect(apontamentosDoMes([apontamento], 'Nome Antigo', '2026-12', contrato)).toHaveLength(1);
    expect(situacaoContrato(contrato, [apontamento], AGORA).usadoMin).toBe(120);
    expect(apontamentosDoMes([{ ...apontamento, empresaId: 'emp2', contratoId: undefined }], 'Clínica Nova', '2026-12', contrato)).toEqual([]);
  });
  it('validarContrato exige faixa real de horas', () => {
    expect(validarContrato({ id: 'x', cliente: 'Financeiro', horasMes: 0 }, [])).not.toBeNull();
    expect(validarContrato({ id: 'x', cliente: 'Financeiro', horasMes: 10_000 }, [])).not.toBeNull();
    expect(validarContrato({ id: 'x', cliente: 'Financeiro', horasMes: 10 }, [])).toBeNull();
  });
});

describe('plantão (item 16)', () => {
  const turno = (parcial: Partial<TurnoPlantao>): TurnoPlantao => ({
    id: 't1', equipeId: 'eq1', tecnico: 'Ana', observacao: '', inicio: '2026-12-23T18:00:00.000Z', fim: '2026-12-24T06:00:00.000Z', ...parcial,
  });
  it('mesma pessoa em outra equipe no mesmo horário é conflito; troca inválida é barrada', () => {
    const turnos = [turno({}), turno({ id: 't2', equipeId: 'eq2', tecnico: 'Bia' })];
    expect(conflitosPlantao(turno({ id: 't3', equipeId: 'eq3', tecnico: 'Ana' }), turnos)).toHaveLength(1);
    expect(trocarPlantaoValidado(turnos, 't2', 'Ana').ok).toBe(false);
    expect(trocarPlantaoValidado(turnos, 't2', '  ').ok).toBe(false);
    expect(trocarPlantaoValidado(turnos, 't2', 'Caio').ok).toBe(true);
  });
  it('carga não dobra intervalos sobrepostos da mesma pessoa', () => {
    const turnos = [
      turno({ inicio: '2026-12-24T00:00:00.000Z', fim: '2026-12-24T12:00:00.000Z' }),
      turno({ id: 't2', equipeId: 'eq2', inicio: '2026-12-24T06:00:00.000Z', fim: '2026-12-24T18:00:00.000Z' }),
    ];
    expect(horasPlantaoPorTecnico(turnos, AGORA)[0]!.horas).toBe(18);
  });
});

describe('chat (item 18)', () => {
  it('segundo técnico é barrado, encerrada não pede chamado', () => {
    const c = iniciarConversa({ visitante: 'Fernanda', texto: 'oi', origem: 'portal' }, AGORA);
    const r1 = enviarMensagem(c, 'tecnico', 'Ana', 'olá', AGORA);
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(enviarMensagem(r1.conversa, 'tecnico', 'Bia', 'eu também', AGORA).ok).toBe(false);
      const encerrada = encerrarConversa(r1.conversa, 'Ana', AGORA);
      expect(pedirChamado(encerrada, AGORA).ok).toBe(false);
    }
  });
});

describe('triagem e expediente (itens 19 e 20)', () => {
  it('negação não gera urgência', () => {
    expect(triar({ titulo: 'Não é urgente, só uma dúvida' }).prioridade).not.toBe('urgente');
    expect(['alta', 'urgente']).toContain(triar({ titulo: 'Sistema parado, urgente' }).prioridade);
  });
  it('dias inválidos recusados e feriados completados para anos futuros', () => {
    expect(validarExpediente({ ...EXPEDIENTE_PADRAO, dias: [1, 7] })).not.toBeNull();
    const antigo = { ...EXPEDIENTE_PADRAO, feriados: EXPEDIENTE_PADRAO.feriados.filter((f) => f.data.startsWith('2026')) };
    const completado = completarFeriados(antigo, AGORA);
    expect(completado.feriados.some((f) => f.data.startsWith('2028'))).toBe(true);
  });
});

describe('regras idempotentes por id (item 17)', () => {
  const regra: Regra = {
    id: 'r1', nome: 'Nome novo', ativa: true, gatilho: 'sem_resposta', horas: 1,
    condicoes: {}, acoes: {},
  } as Regra;
  it('renomear não reaplica e prévia desconta já aplicada', () => {
    const c = chamado({
      criadoEm: '2026-12-20T08:00:00.000Z',
      historico: [{ id: 'h1', criadoEm: '2026-12-21T08:00:00.000Z', descricao: 'Automação: regra “Nome antigo” aplicada. [regra:r1]' }],
    });
    expect(jaAplicada(c, regra)).toBe(true);
    expect(previaRegra(regra, [c], AGORA)).toEqual([]);
  });
});

describe('snapshot local mescla (item 13)', () => {
  it('atualizar não apaga comentário/histórico concorrente', () => {
    const atual = chamado({
      comentarios: [{ id: 'm1', autor: 'Ana', papel: 'tecnico', texto: 'oi', criadoEm: '2026-12-23T10:00:00.000Z' }],
      historico: [{ id: 'h1', criadoEm: '2026-12-23T10:00:00.000Z', descricao: 'x' }],
    });
    const novo = chamado({ titulo: 'Título novo', comentarios: [], historico: [] });
    const mesclado = mesclarChamadoConcorrente(atual, novo);
    expect(mesclado.titulo).toBe('Título novo');
    expect(mesclado.comentarios).toHaveLength(1);
    expect(mesclado.historico).toHaveLength(1);
  });
});
