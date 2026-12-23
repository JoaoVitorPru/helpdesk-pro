import { describe, expect, it } from 'vitest';
import { chamadosSeed } from './seed';
import { aceitacaoTriagem, acuraciaFinal, medirAcuracia, registrarTriagem, triar } from './triagem';
import { caixaExemplo, emailParaChamado } from './email';

describe('triar — categoria', () => {
  it('reconhece a categoria pelos termos e explica o porquê', () => {
    const t = triar({ titulo: 'Impressora do 2º andar não imprime', descricao: 'A fila de impressão travou.' });
    expect(t.categoria).toBe('Impressora');
    expect(t.motivos[0]).toMatch(/^Categoria Impressora: o texto cita “/);
  });

  it('sem termo conhecido cai em Outro com confiança baixa', () => {
    const t = triar({ titulo: 'Dúvida geral', descricao: 'Queria saber uma coisa.' });
    expect(t.categoria).toBe('Outro');
    expect(t.confianca).toBe('baixa');
    expect(t.motivos[0]).toMatch(/vale revisar/);
  });

  it('ignora acentos e maiúsculas', () => {
    expect(triar({ titulo: 'SENHA EXPIRADA no login' }).categoria).toBe(triar({ titulo: 'senha expirada no login' }).categoria);
  });
});

describe('triar — prioridade, sentimento e urgência', () => {
  it('phishing com clique vira crítica e urgência alta', () => {
    const t = triar({
      titulo: 'Cliquei no link de um e-mail estranho',
      descricao: 'Pediu minha senha numa página falsa. Toda a equipe recebeu o mesmo e-mail.',
    });
    expect(t.categoria).toBe('Segurança');
    expect(t.prioridade).toBe('critica');
    expect(t.urgencia).toBe('alta');
    expect(t.motivos.some((m) => m.includes('risco de segurança'))).toBe(true);
  });

  it('sinais de baixo impacto reduzem a prioridade', () => {
    const t = triar({ titulo: 'Monitor com brilho fraco', descricao: 'Sem pressa, quando puderem. Consigo trabalhar normalmente.' });
    expect(t.prioridade).toBe('baixa');
    expect(t.urgencia).toBe('baixa');
  });

  it('sem sinais fica em média e diz isso', () => {
    const t = triar({ titulo: 'Notebook reiniciando sozinho' });
    expect(t.prioridade).toBe('media');
    expect(t.motivos[1]).toMatch(/sem sinais fortes/);
  });

  it('detecta tom negativo (inclusive “!!”) e positivo', () => {
    expect(triar({ titulo: 'Excel travando', descricao: 'De novo isso!! Já é a terceira vez.' }).sentimento).toBe('negativo');
    expect(triar({ titulo: 'Pedido de mouse', descricao: 'Obrigado desde já, agradeço a ajuda.' }).sentimento).toBe('positivo');
    expect(triar({ titulo: 'Pedido de mouse' }).sentimento).toBe('neutro');
  });
});

describe('acurácia medida nos dados de exemplo', () => {
  const seed = chamadosSeed();
  const a = medirAcuracia(seed);

  it('mede contra todos os chamados de exemplo', () => {
    expect(a.total).toBe(seed.length);
    expect(a.categoria.acertos + a.erros.filter((e) => e.campo === 'categoria').length).toBe(seed.length);
  });

  it('categoria acerta pelo menos 80%; prioridade fica a um nível em pelo menos 85%', () => {
    expect(a.categoria.percentual!).toBeGreaterThanOrEqual(80);
    expect(a.prioridadeUmNivel.percentual!).toBeGreaterThanOrEqual(85);
    // A prioridade exata é bem mais difícil — o painel mostra esse número sem maquiagem.
    expect(a.prioridade.percentual!).toBeLessThanOrEqual(a.prioridadeUmNivel.percentual!);
  });

  it('lista vazia não divide por zero', () => {
    expect(medirAcuracia([]).categoria.percentual).toBeNull();
  });
});

describe('registro de uso real', () => {
  it('registrarTriagem marca se a pessoa manteve a sugestão', () => {
    const s = triar({ titulo: 'Impressora atolando papel' });
    const r = registrarTriagem(s, { categoria: s.categoria, prioridade: 'critica' });
    expect(r.categoriaAceita).toBe(true);
    expect(r.prioridadeAceita).toBe(s.prioridade === 'critica');
  });

  it('aceitação e acurácia final', () => {
    const s = triar({ titulo: 'Impressora atolando papel' });
    const reg = registrarTriagem(s, { categoria: 'Impressora', prioridade: s.prioridade });
    const lista = [
      { triagem: reg, categoria: 'Impressora' as const, prioridade: s.prioridade },
      { triagem: reg, categoria: 'Hardware' as const, prioridade: s.prioridade },
      { triagem: null, categoria: 'Outro' as const, prioridade: 'media' as const },
    ];
    expect(aceitacaoTriagem(lista)).toMatchObject({ avaliados: 2, categoriaMantida: 2, percentualCategoria: 100 });
    expect(acuraciaFinal(lista)).toEqual({ avaliados: 2, categoria: 50, prioridade: 100 });
  });
});

describe('triagem dos e-mails de exemplo', () => {
  it('classifica a caixa de exemplo de forma plausível', () => {
    const caixa = caixaExemplo(new Date(2026, 2, 9, 10));
    const porId = Object.fromEntries(caixa.map((e) => [e.id, triar({ titulo: e.assunto, descricao: e.corpo })]));
    const phishing = Object.values(porId).find((t) => t.categoria === 'Segurança');
    expect(phishing?.prioridade).toBe('critica');
    expect(caixa.map((e) => emailParaChamado(e).titulo.length >= 8)).not.toContain(false);
  });
});
