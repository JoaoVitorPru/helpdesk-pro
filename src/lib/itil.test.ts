import { describe, expect, it } from 'vitest';
import {
  avancarMudanca,
  avancarProblema,
  bloqueioMudanca,
  bloqueioProblema,
  candidatosAProblema,
  conflitosDeJanela,
  mudancasExemplo,
  novaMudanca,
  novoProblema,
  pontuacaoRisco,
  problemasExemplo,
  problemasDoChamado,
  refletirFechamentoNosChamados,
  vincularChamadoAoProblema,
} from './itil';
import { chamadosSeed } from './seed';

const AGORA = new Date('2026-12-23T12:00:00');

describe('ITIL — problema', () => {
  it('exemplos nascem ligados a chamados reais da demonstração', () => {
    const codigos = new Set(chamadosSeed().map((c) => c.codigo));
    for (const p of problemasExemplo(AGORA)) {
      expect(p.chamados.length).toBeGreaterThan(0);
      for (const codigo of p.chamados) expect(codigos.has(codigo)).toBe(true);
    }
    expect(problemasDoChamado(problemasExemplo(AGORA), 'CH-1045')).toHaveLength(1);
  });

  it('não avança sem causa raiz, contorno e solução definitiva registrados', () => {
    const p = novoProblema(
      { titulo: 'Rede caindo', descricao: 'x', prioridade: 'alta', responsavel: 'João', chamados: ['CH-1045'] },
      [],
      AGORA,
    );
    expect(p.codigo).toBe('PB-101');
    expect(bloqueioProblema(p, 'causa_identificada')).toMatch(/causa raiz/);
    const comCausa = { ...p, causaRaiz: 'Switch superaquecendo' };
    const identificado = avancarProblema(comCausa, 'causa_identificada', AGORA);
    expect(bloqueioProblema(identificado, 'contorno_aplicado')).toMatch(/contorno/);
    expect(bloqueioProblema(identificado, 'resolvido')).toMatch(/solução definitiva/);
    expect(() => avancarProblema(p, 'resolvido', AGORA)).toThrow();
  });

  it('fechar o problema resolve os chamados ligados ativos e poupa os encerrados', () => {
    const chamados = chamadosSeed();
    const ativos = chamados.filter((c) => c.status === 'aberto' || c.status === 'em_atendimento');
    const encerrado = chamados.find((c) => c.status === 'resolvido' || c.status === 'fechado')!;
    const problema = {
      ...novoProblema(
        { titulo: 'Causa comum', descricao: 'x', prioridade: 'alta', responsavel: 'João', chamados: [ativos[0].codigo, encerrado.codigo] },
        [],
        AGORA,
      ),
      status: 'resolvido' as const,
      solucaoDefinitiva: 'Peça trocada',
    };
    const alterados = refletirFechamentoNosChamados(problema, chamados, AGORA);
    expect(alterados).toHaveLength(1);
    expect(alterados[0].codigo).toBe(ativos[0].codigo);
    expect(alterados[0].status).toBe('resolvido');
    expect(alterados[0].historico.at(-1)?.descricao).toMatch(/Resolvido pelo problema PB-101/);
  });

  it('vincular não duplica e recorrência por categoria é detectada', () => {
    const p = problemasExemplo(AGORA)[0];
    expect(vincularChamadoAoProblema(p, p.chamados[0]).chamados).toEqual(p.chamados);
    const grupos = candidatosAProblema(chamadosSeed());
    for (const g of grupos) expect(g.chamados.length).toBeGreaterThanOrEqual(2);
  });
});

describe('ITIL — mudança', () => {
  it('pontuação de risco combina risco e impacto', () => {
    expect(pontuacaoRisco({ risco: 'alto', impacto: 'alto' }).pontos).toBe(9);
    expect(pontuacaoRisco({ risco: 'baixo', impacto: 'medio' }).pontos).toBe(2);
    expect(pontuacaoRisco({ risco: 'medio', impacto: 'alto' }).leitura).toMatch(/crítica/);
  });

  it('não pede aprovação sem plano de retorno nem com janela inválida', () => {
    const m = novaMudanca(
      {
        titulo: 'Trocar switch',
        descricao: 'x',
        planoRetorno: '',
        risco: 'medio',
        impacto: 'alto',
        responsavel: 'Rafael',
        janelaInicio: '2026-12-26T08:00:00.000Z',
        janelaFim: '2026-12-26T10:00:00.000Z',
        vinculos: ['PB-101'],
      },
      [],
      AGORA,
    );
    expect(m.codigo).toBe('GM-201');
    expect(bloqueioMudanca(m, 'aguardando_aprovacao', AGORA)).toMatch(/plano de retorno/);
    const pronta = { ...m, planoRetorno: 'Religar o antigo' };
    const aguardando = avancarMudanca(pronta, 'aguardando_aprovacao', 'Rafael', '', AGORA);
    const aprovada = avancarMudanca(aguardando, 'aprovada', 'Marina Costa', 'Ok', AGORA);
    expect(aprovada.aprovadaPor).toBe('Marina Costa');
    const executando = avancarMudanca(aprovada, 'em_execucao', 'Rafael', '', AGORA);
    expect(bloqueioMudanca(executando, 'concluida', AGORA)).toMatch(/resultado/);
    const concluida = avancarMudanca({ ...executando, resultado: 'Rede normalizada' }, 'concluida', 'Rafael', '', AGORA);
    expect(concluida.status).toBe('concluida');
    expect(() => avancarMudanca(m, 'em_execucao', 'Rafael', '', AGORA)).toThrow();
  });

  it('conflito de janela ignora cancelada/concluída e a própria mudança', () => {
    const [a, b] = mudancasExemplo(AGORA);
    const sobreposta = { ...b, id: 'outra', janelaInicio: a.janelaInicio, janelaFim: a.janelaFim };
    expect(conflitosDeJanela(a, [a, sobreposta])).toHaveLength(1);
    expect(conflitosDeJanela(a, [a, { ...sobreposta, status: 'cancelada' as const }])).toHaveLength(0);
  });
});
