// Onda 3 da maratona (v8.18): busca global completa, ITIL amarrado,
// macro que transfere, carga de equipe honesta, duplicado/impacto e
// sonda offline. Regras puras — o comportamento na tela está no E2E.
import { describe, expect, it } from 'vitest';
import { buscaGlobal, buscarChamadosGlobal, filtrarChamados, FILTROS_VAZIOS } from './domain';
import { chamadoTeste, comentarioTeste } from './fabricaTeste';
import { avancarProblema, novoProblema, refletirFechamentoNosChamados } from './itil';
import { executarMacro, macrosVisiveisPara, type Macro } from './macros';
import { EQUIPES_PADRAO, cargaPorEquipe } from './equipes';
import { linhaImpacto, possivelDuplicado } from './abertura';
import { classificarErroSonda } from './syncLeve';
import { registrarTarefaLoop } from './onda3';

const AGORA = new Date('2026-12-27T12:00:00.000Z');

describe('busca global (item 1)', () => {
  const impressora = chamadoTeste({
    codigo: 'CH-1048',
    titulo: 'Impressora do financeiro quebrada',
    descricao: 'Atolou papel e não imprime nota fiscal',
    solicitante: 'Ana Souza',
    tecnico: 'Rafael Almeida',
    tags: ['recorrente'],
    comentarios: [
      comentarioTeste({ texto: 'Troquei o fusor e testei', interna: false }),
      comentarioTeste({ texto: 'segredo interno do fornecedor', interna: true }),
    ],
  });
  const outro = chamadoTeste({ codigo: 'CH-2000', titulo: 'Outlook pede senha', descricao: 'Toda hora' });

  it('acha por descrição, comentário público, pessoa, tag e código sem hífen, em qualquer ordem', () => {
    for (const termo of ['nota fiscal', 'fusor', 'rafael', 'recorrente', 'ch1048', 'CH-1048', 'financeiro impressora', 'ana impressora']) {
      expect(buscarChamadosGlobal([impressora, outro], termo).map((c) => c.codigo), termo).toEqual(['CH-1048']);
    }
  });

  it('nota interna só entra para quem pode lê-la (técnico)', () => {
    expect(buscarChamadosGlobal([impressora], 'segredo interno')).toEqual([]);
    expect(buscarChamadosGlobal([impressora], 'segredo interno', { incluirNotasInternas: true })).toHaveLength(1);
    expect(buscaGlobal([impressora], [], 'segredo')).toEqual([]);
  });

  it('a busca da fila usa os mesmos campos (ver todos não muda o resultado)', () => {
    const naFila = filtrarChamados([impressora, outro], { ...FILTROS_VAZIOS, busca: 'fusor' });
    expect(naFila.map((c) => c.codigo)).toEqual(['CH-1048']);
    expect(filtrarChamados([impressora, outro], { ...FILTROS_VAZIOS, busca: 'ch1048' })).toHaveLength(1);
  });
});

describe('ITIL amarrado (item 3)', () => {
  it('fechar o problema avisa o solicitante em comentário público e respeita aguardando', () => {
    const aguardando = chamadoTeste({ codigo: 'CH-10', status: 'aguardando_solicitante' });
    const aberto = chamadoTeste({ codigo: 'CH-11', status: 'aberto' });
    const fechado = chamadoTeste({ codigo: 'CH-12', status: 'fechado' });
    let problema = novoProblema(
      { titulo: 'Impressora atolando', descricao: '', prioridade: 'alta', responsavel: 'Rafael', chamados: ['CH-10', 'CH-11', 'CH-12'] },
      [],
      AGORA,
    );
    problema = { ...problema, solucaoDefinitiva: 'Trocamos o kit de roletes de todas as impressoras do andar.' };
    problema = avancarProblema({ ...problema, status: 'contorno_aplicado' }, 'resolvido', AGORA);
    const alterados = refletirFechamentoNosChamados(problema, [aguardando, aberto, fechado], AGORA, [], 'Rafael Almeida');
    expect(alterados.map((c) => c.codigo).sort()).toEqual(['CH-10', 'CH-11']);
    for (const c of alterados) {
      expect(c.status).toBe('resolvido');
      const aviso = c.comentarios.find((cm) => cm.texto.includes('kit de roletes'));
      expect(aviso).toBeTruthy();
      expect(aviso!.interna).toBeFalsy();
      expect(aviso!.autor).toBe('Rafael Almeida');
    }
    // Refletir de novo não duplica o aviso (id determinístico).
    const deNovo = refletirFechamentoNosChamados(problema, alterados, AGORA, [], 'Rafael Almeida');
    expect(deNovo).toEqual([]);
  });
});

describe('macros (item 4)', () => {
  const escalar: Macro = {
    id: 'm1', nome: 'Escalar', texto: 'Transferindo, {nome}.',
    acoes: { prioridade: 'alta', equipeId: 'eq-infra' },
  };
  it('transfere depois de comentar e gravar; falha na transferência é etapa própria', async () => {
    const ordem: string[] = [];
    const chamado = chamadoTeste({ prioridade: 'media' });
    const exec = await executarMacro(chamado, escalar, { nome: 'Ana', id: 'u1' }, true, {
      comentar: async (c) => { ordem.push('comentario'); return c; },
      salvar: async (novo) => { ordem.push('salvar'); return novo; },
      transferirEquipe: async () => { ordem.push('transferir'); return 'ok'; },
      equipes: EQUIPES_PADRAO,
      equipeAtualId: 'eq-n1',
    }, AGORA);
    expect(exec.etapa).toBe('ok');
    expect(ordem).toEqual(['comentario', 'salvar', 'transferir']);

    const falhou = await executarMacro(chamado, escalar, { nome: 'Ana', id: 'u1' }, true, {
      comentar: async (c) => c,
      salvar: async (novo) => novo,
      transferirEquipe: async () => 'falhou',
      equipes: EQUIPES_PADRAO,
      equipeAtualId: 'eq-n1',
    }, AGORA);
    expect(falhou.etapa).toBe('equipe_falhou');
  });

  it('macro pessoal só aparece para a dona', () => {
    const macros: Macro[] = [
      { id: 'a', nome: 'Da equipe', texto: 'oi', acoes: {} },
      { id: 'b', nome: 'Minha', texto: 'oi', acoes: {}, pessoal: true, donoId: 'u1' },
      { id: 'c', nome: 'De outro', texto: 'oi', acoes: {}, pessoal: true, donoId: 'u2' },
    ];
    expect(macrosVisiveisPara(macros, { id: 'u1', nome: 'Ana' }).map((m) => m.id)).toEqual(['a', 'b']);
  });
});

describe('equipes (item 5)', () => {
  it('carga separa aguardando solicitante dos ativos', () => {
    const lista = [
      chamadoTeste({ categoria: 'Impressora', status: 'aberto' }),
      chamadoTeste({ categoria: 'Impressora', status: 'aguardando_solicitante' }),
      chamadoTeste({ categoria: 'Impressora', status: 'resolvido' }),
    ];
    const [n1] = cargaPorEquipe(lista, EQUIPES_PADRAO, [], AGORA);
    expect(n1!.abertos).toBe(2);
    expect(n1!.aguardando).toBe(1);
  });
});

describe('duplicado e impacto (item 8)', () => {
  const aberto = chamadoTeste({
    id: 'x1', codigo: 'CH-1048', status: 'em_atendimento',
    titulo: 'Impressora do financeiro não imprime',
    descricao: 'Atola papel toda vez que imprime nota fiscal',
  });
  it('sugere o chamado aberto parecido, sem bloquear texto diferente', () => {
    const achado = possivelDuplicado('Impressora financeiro não imprime nota', 'atolando papel', [aberto]);
    expect(achado?.chamado.codigo).toBe('CH-1048');
    expect(possivelDuplicado('Mouse sem fio parou de funcionar', 'troquei a pilha', [aberto])).toBeNull();
    expect(possivelDuplicado('Impressora', '', [aberto])).toBeNull(); // texto curto não opina
    expect(possivelDuplicado(aberto.titulo, aberto.descricao, [{ ...aberto, status: 'resolvido' }])).toBeNull();
  });
  it('impacto vira linha simples na descrição', () => {
    expect(linhaImpacto('equipe')).toContain('parando sua equipe');
  });
});

describe('sonda offline (item 9)', () => {
  it('separa tabela ausente de sem rede', () => {
    expect(classificarErroSonda({ code: 'PGRST205', message: 'table not found in schema cache' })).toBe('ausente');
    expect(classificarErroSonda({ code: '42P01', message: 'relation "equipes" does not exist' })).toBe('ausente');
    expect(classificarErroSonda(new TypeError('Failed to fetch'))).toBe('rede');
    expect(classificarErroSonda(new Error('O servidor demorou demais. Confira a conexão e tente de novo.'))).toBe('rede');
    expect(classificarErroSonda({ code: '42501', message: 'permission denied' })).toBe('outro');
  });
});

describe('fechamento de loop com nota em duas etapas (item 6)', () => {
  it('CSAT baixo cria a tarefa e o NPS/CES depois soma os motivos, sem duplicar', () => {
    const chamado = { id: 'c1', codigo: 'CH-1029', tecnico: 'Alex Ribeiro', satisfacao: 2 };
    const depoisCsat = registrarTarefaLoop([], chamado, { nps: null, ces: null }, AGORA);
    expect(depoisCsat).toHaveLength(1);
    expect(depoisCsat[0].motivo).toBe('satisfação 2 de 5');
    const depoisNps = registrarTarefaLoop(depoisCsat, chamado, { nps: 3, ces: 1 }, AGORA);
    expect(depoisNps).toHaveLength(1);
    expect(depoisNps[0].motivo).toContain('satisfação 2 de 5');
    expect(depoisNps[0].motivo).toContain('NPS 3 de 10');
    expect(depoisNps[0].motivo).toContain('esforço 1 de 5');
    // Repetir a mesma nota não duplica motivo nem tarefa.
    expect(registrarTarefaLoop(depoisNps, chamado, { nps: 3, ces: 1 }, AGORA)).toEqual(depoisNps);
  });
});
