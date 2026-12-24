import { describe, expect, it } from 'vitest';
import type { Artigo } from './domain';
import {
  artigosEfetivos,
  autoQa,
  calcularCes,
  calcularNps,
  estadoValidade,
  lacunasBase,
  motivosNotaBaixa,
  rascunhoDeChamado,
  registrarBuscaSemResultado,
  resumoAutoQa,
  sentimentoDoTexto,
  tarefaLoopSeNotaBaixa,
  validarArtigoGovernado,
  vozDoCliente,
  type ArtigoGovernado,
} from './onda3';
import { chamadoTeste, comentarioTeste, local } from './fabricaTeste';

const AGORA = local(2026, 12, 23, 12);
const artigoBase: Artigo = {
  id: 'kb-x',
  titulo: 'Artigo de fábrica',
  categoria: 'Rede',
  palavrasChave: ['rede'],
  conteudo: 'Sintomas: sem rede.\n1. Reinicie o roteador e aguarde dois minutos inteiros.',
};
const governado = (p: Partial<ArtigoGovernado> = {}): ArtigoGovernado => ({
  ...artigoBase,
  dono: 'Marina Costa',
  validadeEm: '2027-06-23',
  estado: 'publicado',
  empresaId: null,
  origemChamadoCodigo: null,
  atualizadoEm: AGORA.toISOString(),
  ...p,
});

describe('base governada: dono, validade e publicação', () => {
  it('camada editada substitui o artigo de fábrica e arquivado some', () => {
    const editado = governado({ titulo: 'Artigo revisado' });
    expect(artigosEfetivos([artigoBase], [editado])[0].titulo).toBe('Artigo revisado');
    expect(artigosEfetivos([artigoBase], [governado({ estado: 'arquivado' })])).toHaveLength(0);
    expect(artigosEfetivos([artigoBase], [governado({ estado: 'rascunho' })])).toHaveLength(0);
  });

  it('artigo de uma empresa não aparece na central pública nem para outra empresa', () => {
    const daVitta = governado({ id: 'kb-vitta', empresaId: 'emp-vitta' });
    expect(artigosEfetivos([artigoBase], [daVitta], { publico: true }).map((a) => a.id)).toEqual(['kb-x']);
    expect(artigosEfetivos([artigoBase], [daVitta], { empresaId: 'emp-vetor' }).map((a) => a.id)).toEqual(['kb-x']);
    expect(artigosEfetivos([artigoBase], [daVitta], { empresaId: 'emp-vitta' })).toHaveLength(2);
  });

  it('validade vencida, vencendo e sem validade são estados distintos', () => {
    expect(estadoValidade({ validadeEm: '2026-12-01' }, AGORA).estado).toBe('vencido');
    expect(estadoValidade({ validadeEm: '2027-01-10' }, AGORA).estado).toBe('vence-em-breve');
    expect(estadoValidade({ validadeEm: '2027-06-23' }, AGORA).estado).toBe('em-dia');
    expect(estadoValidade({ validadeEm: '' }, AGORA).estado).toBe('sem-validade');
  });

  it('publicar exige dono e validade; título repetido é recusado', () => {
    expect(validarArtigoGovernado(governado({ dono: '' }), [])).toMatch(/dono/);
    expect(validarArtigoGovernado(governado({ validadeEm: '' }), [])).toMatch(/validade/);
    expect(validarArtigoGovernado(governado({ id: 'kb-y' }), [governado()])).toMatch(/título/);
    expect(validarArtigoGovernado(governado(), [])).toBeNull();
  });
});

describe('busca sem resultado', () => {
  it('soma repetições por termo e origem, ignorando acento e caixa', () => {
    let lista = registrarBuscaSemResultado([], 'Trocar toner', 'publica', AGORA);
    lista = registrarBuscaSemResultado(lista, 'trocar tônér', 'publica', AGORA);
    lista = registrarBuscaSemResultado(lista, 'trocar toner', 'interna', AGORA);
    expect(lista).toHaveLength(2);
    expect(lista.find((b) => b.origem === 'publica')?.vezes).toBe(2);
  });

  it('termo curto demais não entra', () => {
    expect(registrarBuscaSemResultado([], 'ab', 'publica', AGORA)).toHaveLength(0);
  });
});

describe('rascunho a partir de chamado resolvido', () => {
  it('monta sintomas + passos só das respostas públicas, nunca da nota interna', () => {
    const chamado = chamadoTeste({
      codigo: 'CH-2001',
      titulo: 'VPN não conecta no home office',
      descricao: 'A VPN mostra erro ao conectar desde ontem e não consigo acessar os sistemas.',
      categoria: 'Rede',
      status: 'resolvido',
      comentarios: [
        comentarioTeste({ papel: 'tecnico', texto: 'Feche o cliente de VPN por completo e abra novamente. Depois confira se a senha da rede não expirou.' }),
        comentarioTeste({ papel: 'tecnico', interna: true, texto: 'Nota interna: o cliente esquece a senha toda semana, não contar ao cliente.' }),
      ],
    });
    const r = rascunhoDeChamado(chamado, 'Alex Ribeiro', AGORA);
    expect(r.estado).toBe('rascunho');
    expect(r.origemChamadoCodigo).toBe('CH-2001');
    expect(r.conteudo).toContain('Sintomas:');
    expect(r.conteudo).toContain('1. Feche o cliente de VPN');
    expect(r.conteudo).not.toContain('esquece a senha toda semana');
    expect(r.validadeEm).toBe('2027-06-23');
  });

  it('lacuna: categoria com muito chamado e pouco artigo é sinalizada', () => {
    const chamados = Array.from({ length: 6 }, (_, i) =>
      chamadoTeste({ id: `c${i}`, categoria: 'Telefonia' }),
    );
    const lacunas = lacunasBase(chamados, [artigoBase]);
    const tel = lacunas.find((l) => l.categoria === 'Telefonia');
    expect(tel).toMatchObject({ chamados: 6, artigos: 0, lacuna: true });
  });
});

describe('NPS, CES e fechamento de loop', () => {
  it('NPS = % promotores − % detratores; CES traz média e % fácil', () => {
    const avaliacoes = [10, 9, 8, 4].map((nps) => ({ nps, ces: nps >= 9 ? 5 : 2 }));
    expect(calcularNps(avaliacoes)).toMatchObject({ respostas: 4, promotores: 2, detratores: 1, nps: 25 });
    expect(calcularCes(avaliacoes)).toMatchObject({ respostas: 4, percentualFacil: 50 });
    expect(calcularNps([]).nps).toBeNull();
  });

  it('nota baixa cria tarefa com responsável e prazo; nota boa não; não duplica', () => {
    const chamado = chamadoTeste({ codigo: 'CH-2002', tecnico: 'Rafael Almeida', satisfacao: 5 });
    const tarefa = tarefaLoopSeNotaBaixa(chamado, { nps: 3, ces: 5 }, [], AGORA);
    expect(tarefa).toMatchObject({ responsavel: 'Rafael Almeida', estado: 'aberta' });
    expect(new Date(tarefa!.prazoEm).getTime()).toBeGreaterThan(AGORA.getTime());
    expect(tarefaLoopSeNotaBaixa(chamado, { nps: 3, ces: 5 }, [tarefa!], AGORA)).toBeNull();
    expect(tarefaLoopSeNotaBaixa(chamado, { nps: 9, ces: 5 }, [], AGORA)).toBeNull();
    expect(motivosNotaBaixa({ csat: 1, nps: 9, ces: 5 })).toEqual(['satisfação 1 de 5']);
  });

  it('sentimento do texto é sinal por palavras', () => {
    expect(sentimentoDoTexto('Demorou demais, um absurdo, ninguém resolveu!!')).toBe('negativo');
    expect(sentimentoDoTexto('')).toBe('neutro');
  });
});

describe('AutoQA por regras explicáveis', () => {
  const boaConversa = () =>
    chamadoTeste({
      prioridade: 'media',
      status: 'resolvido',
      satisfacao: 5,
      criadoEm: local(2026, 12, 23, 9).toISOString(),
      comentarios: [
        comentarioTeste({
          papel: 'tecnico',
          criadoEm: local(2026, 12, 23, 10).toISOString(),
          texto:
            'Bom dia! Obrigado por avisar. Faça assim, por favor:\n1. Feche o programa por completo.\n2. Abra de novo e entre com seu e-mail.\nSe não resolver, me responda aqui que eu continuo com você.',
        }),
      ],
    });

  it('conversa boa pontua alto e cada critério se explica', () => {
    const r = autoQa(boaConversa());
    expect(r.nota).toBeGreaterThanOrEqual(90);
    expect(r.criterios).toHaveLength(5);
    expect(r.criterios.every((c) => c.explicacao.length > 10)).toBe(true);
  });

  it('nota interna vazando na resposta pública zera a nota', () => {
    const c = boaConversa();
    c.comentarios = [
      ...c.comentarios,
      comentarioTeste({ papel: 'tecnico', texto: 'Nota interna: não contar ao cliente que o servidor caiu de novo.' }),
    ];
    const r = autoQa(c);
    expect(r.vazamento).toBe(true);
    expect(r.nota).toBe(0);
  });

  it('resumo traz média, vazamentos e piores', () => {
    const resumo = resumoAutoQa([boaConversa(), chamadoTeste({ status: 'aberto' })]);
    expect(resumo.avaliados).toBe(1);
    expect(resumo.vazamentos).toBe(0);
    expect(resumo.media).toBeGreaterThanOrEqual(90);
  });
});

describe('voz do cliente e tendências', () => {
  it('detecta tema em alta, pico, reclamações e defeitos no período', () => {
    const recentes = Array.from({ length: 5 }, (_, i) =>
      chamadoTeste({
        id: `r${i}`,
        codigo: `CH-30${i}`,
        categoria: 'Rede',
        titulo: 'Internet caiu de novo no setor',
        descricao: 'A internet caiu e o sistema não funciona para ninguém do setor.',
        tags: ['recorrente'],
        criadoEm: local(2026, 12, 20, 10).toISOString(),
      }),
    );
    const antigo = chamadoTeste({
      id: 'a1',
      categoria: 'Rede',
      titulo: 'Internet lenta',
      descricao: 'Internet lenta de manhã.',
      criadoEm: local(2026, 11, 10, 10).toISOString(),
    });
    const voz = vozDoCliente([...recentes, antigo], [], AGORA, 30);
    expect(voz.totalPeriodo).toBe(5);
    expect(voz.defeitos).toBe(5);
    expect(voz.temas.some((t) => t.tipo === 'categoria' && t.rotulo === 'Rede' && t.atual === 5)).toBe(true);
    expect(voz.pico).not.toBeNull();
  });
});
