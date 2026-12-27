import { describe, expect, it } from 'vitest';
import type { Status } from './domain';
import {
  CHIPS_SITUACAO,
  buscaCombina,
  contarAtencaoSolicitante,
  contarPorSituacao,
  filtrarMeusChamados,
  mostrarFiltroMeusChamados,
} from './solicitante';

const c = (id: string, titulo: string, status: Status, codigo = `CH-${id}`) => ({ id, titulo, status, codigo });

const lista = [
  c('1', 'Impressão não sai na impressora do RH', 'em_atendimento'),
  c('2', 'Outlook pede senha', 'aguardando_solicitante'),
  c('3', 'Acesso à pasta Financeiro', 'aberto'),
  c('4', 'Notebook lento', 'resolvido'),
  c('5', 'Trocar mouse', 'fechado'),
];

describe('busca dos meus chamados', () => {
  it('ignora acento e maiúsculas no título', () => {
    expect(buscaCombina(lista[0], 'IMPRESSAO')).toBe(true);
    expect(buscaCombina(lista[2], 'acesso a pasta')).toBe(true);
    expect(buscaCombina(lista[2], 'financeíro')).toBe(true);
  });

  it('acha pelo código, inteiro ou em parte', () => {
    expect(filtrarMeusChamados(lista, 'ch-4', 'todas').map((x) => x.id)).toEqual(['4']);
    expect(filtrarMeusChamados(lista, 'CH-2', 'todas').map((x) => x.id)).toEqual(['2']);
  });

  it('todas as palavras precisam aparecer (em qualquer ordem)', () => {
    expect(buscaCombina(lista[1], 'senha outlook')).toBe(true);
    expect(buscaCombina(lista[1], 'senha impressora')).toBe(false);
  });

  it('termo vazio ou só espaços não filtra', () => {
    expect(filtrarMeusChamados(lista, '   ', 'todas')).toHaveLength(5);
  });
});

describe('chips de situação', () => {
  it('rótulos simples, na ordem combinada', () => {
    expect(CHIPS_SITUACAO.map((x) => x.rotulo)).toEqual(['Todas', 'Em andamento', 'Aguardando você', 'Concluídos']);
  });

  it('cada chip pega só a sua situação', () => {
    expect(filtrarMeusChamados(lista, '', 'andamento').map((x) => x.id)).toEqual(['1', '3']);
    expect(filtrarMeusChamados(lista, '', 'aguardando').map((x) => x.id)).toEqual(['2']);
    expect(filtrarMeusChamados(lista, '', 'concluidos').map((x) => x.id)).toEqual(['4', '5']);
  });

  it('contagens: chips não se sobrepõem e somam o total', () => {
    const n = contarPorSituacao(lista);
    expect(n).toEqual({ todas: 5, andamento: 2, aguardando: 1, concluidos: 2 });
    expect(n.andamento + n.aguardando + n.concluidos).toBe(n.todas);
  });

  it('busca e chip combinam', () => {
    expect(filtrarMeusChamados(lista, 'notebook', 'andamento')).toEqual([]);
    expect(filtrarMeusChamados(lista, 'notebook', 'concluidos').map((x) => x.id)).toEqual(['4']);
  });
});

describe('quando mostrar o filtro', () => {
  it('esconde com até 3 chamados, mostra a partir de 4', () => {
    expect(mostrarFiltroMeusChamados(0)).toBe(false);
    expect(mostrarFiltroMeusChamados(3)).toBe(false);
    expect(mostrarFiltroMeusChamados(4)).toBe(true);
  });
});

describe('contador do item Início', () => {
  it('conta chamados distintos: aguardando você ∪ com aviso não lido', () => {
    // CH-2 aguarda e também tem aviso novo: conta uma vez só.
    expect(contarAtencaoSolicitante(lista, ['2', '4', '4'])).toBe(2);
  });

  it('aviso de chamado que a pessoa não vê é ignorado', () => {
    expect(contarAtencaoSolicitante(lista, ['999'])).toBe(1);
  });

  it('nada pendente: zero', () => {
    expect(contarAtencaoSolicitante([c('9', 'x', 'aberto')], [])).toBe(0);
  });
});
