import { describe, expect, it } from 'vitest';
import {
  SERVICOS_PADRAO,
  buscarServicos,
  camposPreenchidos,
  idDoRotulo,
  montarPedido,
  validarFormulario,
  validarServico,
  type Servico,
} from './catalogo';
import { horasSla } from './domain';

const onboarding = SERVICOS_PADRAO.find((s) => s.id === 'sv-onboarding')!;
const valoresOk = {
  nome: 'Larissa Gomes',
  inicio: '2027-01-11',
  cargo: 'Analista de Compras',
  equipamento: 'Notebook',
  acessos: '',
};

describe('serviços padrão', () => {
  it('são válidos, com ids únicos e SLA próprio', () => {
    const ids = new Set(SERVICOS_PADRAO.map((s) => s.id));
    expect(ids.size).toBe(SERVICOS_PADRAO.length);
    for (const s of SERVICOS_PADRAO) expect(validarServico(s, SERVICOS_PADRAO)).toBeNull();
  });
});

describe('formulário do serviço', () => {
  it('aponta obrigatórios vazios e valores inválidos', () => {
    const erros = validarFormulario(onboarding, { ...valoresOk, nome: ' ', inicio: '11/01/2027', equipamento: 'Tablet' });
    // v8.17: a mensagem nomeia o campo (vai igual para o resumo de erros e para junto do campo).
    expect(erros).toEqual({
      nome: 'Preencha “Nome completo de quem chega”.',
      inicio: '“Data de início”: informe uma data válida (dia, mês e ano).',
      equipamento: 'Escolha uma das opções de “Equipamento”.',
    });
  });

  it('formulário completo não tem erros; opcional vazio é aceito', () => {
    expect(validarFormulario(onboarding, valoresOk)).toEqual({});
  });

  it('campos preenchidos vêm em ordem e com data em dd/mm/aaaa', () => {
    expect(camposPreenchidos(onboarding, valoresOk)).toEqual([
      { rotulo: 'Nome completo de quem chega', valor: 'Larissa Gomes' },
      { rotulo: 'Data de início', valor: '11/01/2027' },
      { rotulo: 'Cargo', valor: 'Analista de Compras' },
      { rotulo: 'Equipamento', valor: 'Notebook' },
    ]);
  });
});

describe('montarPedido', () => {
  it('chamado nasce com serviço, campos, categoria, prioridade e SLA do serviço', () => {
    const p = montarPedido(onboarding, valoresOk, 'Começa na filial.');
    expect(p.titulo).toBe('Novo colaborador: Larissa Gomes');
    expect(p.descricao).toMatch(/^Pedido pelo catálogo de serviços — Novo colaborador\./);
    expect(p.descricao).toContain('• Cargo: Analista de Compras');
    expect(p.descricao).toContain('Observação: Começa na filial.');
    expect(p).toMatchObject({ servicoId: 'sv-onboarding', categoria: onboarding.categoria, slaHoras: 16 });
    expect(p.camposServico).toHaveLength(4);
    // SLA efetivo: o menor entre o da prioridade (média = 24h) e o do serviço
    expect(horasSla({ prioridade: p.prioridade, criadoEm: '', slaHoras: p.slaHoras })).toBe(16);
  });

  it('serviço sem campos ainda gera título e descrição válidos', () => {
    const s: Servico = { ...onboarding, id: 'sv-x', nome: 'VPN', campos: [] };
    const p = montarPedido(s, {});
    expect(p.titulo.length).toBeGreaterThanOrEqual(8);
    expect(p.descricao.length).toBeGreaterThanOrEqual(20);
  });
});

describe('validarServico e utilitários', () => {
  it('recusa nome repetido, SLA fora da faixa e seleção com uma opção', () => {
    expect(validarServico({ ...onboarding, id: 'outro' }, SERVICOS_PADRAO)).toMatch(/Já existe/);
    expect(validarServico({ ...onboarding, slaHoras: 0 })).toMatch(/SLA/);
    expect(
      validarServico({ ...onboarding, campos: [{ id: 'a', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true, opcoes: ['Só uma'] }] }),
    ).toMatch(/duas opções/);
    expect(
      validarServico({
        ...onboarding,
        campos: [
          { id: 'a', rotulo: 'A', tipo: 'texto', obrigatorio: false },
          { id: 'a', rotulo: 'B', tipo: 'texto', obrigatorio: false },
        ],
      }),
    ).toMatch(/repetidos/);
  });

  it('idDoRotulo é estável e evita colisões', () => {
    expect(idDoRotulo('Data de início')).toBe('data_de_inicio');
    expect(idDoRotulo('Data de início', ['data_de_inicio'])).toBe('data_de_inicio_2');
    expect(idDoRotulo('???')).toBe('campo');
  });

  it('busca ignora acentos e esconde inativos de quem pede', () => {
    const lista = [...SERVICOS_PADRAO, { ...onboarding, id: 'sv-off', nome: 'Serviço desligado', ativo: false }];
    expect(buscarServicos(lista, 'colaborador').map((s) => s.id)).toContain('sv-onboarding');
    expect(buscarServicos(lista, 'desligado')).toEqual([]);
    expect(buscarServicos(lista, 'desligado', true)).toHaveLength(1);
    expect(buscarServicos(lista, '')).toHaveLength(SERVICOS_PADRAO.length);
  });
});
