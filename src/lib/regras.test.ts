import { describe, expect, it } from 'vitest';
import { chamadoTeste, comentarioTeste } from './fabricaTeste';
import { MACROS_PADRAO } from './macros';
import {
  REGRAS_PADRAO,
  avaliarRegras,
  avaliarRegrasPorTempo,
  condicoesAtendidas,
  descreverRegra,
  ehAvisoDeAutomacao,
  jaAplicada,
  previaRegra,
  semRespostaHa,
  validarRegra,
  type ContextoRegra,
  type Regra,
} from './regras';

const agora = new Date('2026-03-09T18:00:00.000Z');
const ctx: ContextoRegra = { macros: MACROS_PADRAO, agora, executor: 'Automação HelpDesk' };
const regra = (id: string) => REGRAS_PADRAO.find((r) => r.id === id)!;

describe('condições', () => {
  it('condição ausente aceita qualquer valor; palavra ignora acentos', () => {
    const r: Regra = { ...regra('rg-impressora'), condicoes: { palavra: 'Senha' } };
    expect(condicoesAtendidas(r, chamadoTeste({ titulo: 'Esqueci a SENHA' }))).toBe(true);
    expect(condicoesAtendidas(r, chamadoTeste({ titulo: 'Monitor' }), 'a senha não funciona')).toBe(true);
    expect(condicoesAtendidas(r, chamadoTeste({ titulo: 'Monitor' }))).toBe(false);
    expect(condicoesAtendidas({ ...r, condicoes: {} }, chamadoTeste())).toBe(true);
  });
});

describe('gatilhos por evento', () => {
  it('phishing com link vira crítica e notifica a equipe', () => {
    const c = chamadoTeste({ categoria: 'Segurança', titulo: 'Cliquei num link suspeito', prioridade: 'media' });
    const r = avaliarRegras(REGRAS_PADRAO, 'chamado_criado', c, ctx);
    expect(r.chamado.prioridade).toBe('critica');
    expect(r.execucoes.map((e) => e.regraId)).toEqual(['rg-seguranca']);
    const avisos = r.chamado.historico.filter((h) => ehAvisoDeAutomacao(h.descricao));
    expect(avisos).toHaveLength(1);
    expect(jaAplicada(r.chamado, regra('rg-seguranca'))).toBe(true);
  });

  it('impressora é atribuída à Beatriz; técnico inexistente é ignorado com explicação', () => {
    const c = chamadoTeste({ categoria: 'Impressora' });
    expect(avaliarRegras(REGRAS_PADRAO, 'chamado_criado', c, ctx).chamado.tecnico).toBe('Beatriz Santos');
    const semBeatriz = avaliarRegras(REGRAS_PADRAO, 'chamado_criado', c, { ...ctx, tecnicosValidos: ['Marina Costa'] });
    expect(semBeatriz.chamado.tecnico).toBeNull();
    expect(semBeatriz.execucoes).toEqual([]);
  });

  it('regra desligada, regra de sistema e outro gatilho não rodam', () => {
    const c = chamadoTeste({ categoria: 'Impressora' });
    const desligadas = REGRAS_PADRAO.map((r) => ({ ...r, ativa: false }));
    expect(avaliarRegras(desligadas, 'chamado_criado', c, ctx).execucoes).toEqual([]);
    expect(avaliarRegras(REGRAS_PADRAO, 'status_alterado', c, ctx).execucoes).toEqual([]);
  });

  it('macro em regra gera comentário automático e ignora “atribuir a mim”', () => {
    const r: Regra = {
      id: 'rg-m',
      nome: 'Responder comentários com print',
      ativa: true,
      gatilho: 'comentario_adicionado',
      condicoes: { palavra: 'erro' },
      acoes: [{ tipo: 'macro', macroId: 'mc-recebido' }],
    };
    const c = chamadoTeste({ solicitante: 'Paulo Nunes' });
    const res = avaliarRegras([r], 'comentario_adicionado', c, { ...ctx, textoComentario: 'deu erro de novo' });
    expect(res.comentarios[0]).toMatch(/^Olá, Paulo!/);
    expect(res.chamado.tecnico).toBeNull();
    expect(res.chamado.status).toBe('em_atendimento');
    expect(res.execucoes[0].ignoradas).toContain('“atribuir a mim” da macro não vale em automação');
  });

  it('uma passada: condições usam o chamado do evento (sem regra disparar regra)', () => {
    const subir: Regra = { id: 'a', nome: 'Sobe', ativa: true, gatilho: 'chamado_criado', condicoes: {}, acoes: [{ tipo: 'prioridade', valor: 'alta' }] };
    const seAlta: Regra = { id: 'b', nome: 'Se alta', ativa: true, gatilho: 'chamado_criado', condicoes: { prioridade: 'alta' }, acoes: [{ tipo: 'notificar', mensagem: 'x' }] };
    const r = avaliarRegras([subir, seAlta], 'chamado_criado', chamadoTeste({ prioridade: 'media' }), ctx);
    expect(r.execucoes.map((e) => e.regraId)).toEqual(['a']);
  });

  it('ação sem efeito não gera execução', () => {
    const c = chamadoTeste({ categoria: 'Segurança', titulo: 'link', prioridade: 'critica' });
    const so: Regra = { ...regra('rg-seguranca'), acoes: [{ tipo: 'prioridade', valor: 'critica' }] };
    expect(avaliarRegras([so], 'chamado_criado', c, ctx).execucoes).toEqual([]);
  });
});

describe('gatilho por tempo (sem resposta)', () => {
  const velho = chamadoTeste({ criadoEm: '2026-03-09T12:00:00.000Z' }); // 6h antes

  it('semRespostaHa respeita horas, resposta humana e encerramento', () => {
    expect(semRespostaHa(velho, 4, agora)).toBe(true);
    expect(semRespostaHa(velho, 8, agora)).toBe(false);
    expect(semRespostaHa({ ...velho, comentarios: [comentarioTeste()] }, 4, agora)).toBe(false);
    expect(semRespostaHa({ ...velho, comentarios: [comentarioTeste({ automatico: true })] }, 4, agora)).toBe(true);
    expect(semRespostaHa({ ...velho, status: 'resolvido' }, 4, agora)).toBe(false);
  });

  it('atua uma vez por chamado (idempotente pela marca no histórico)', () => {
    const [primeira] = avaliarRegrasPorTempo(REGRAS_PADRAO, [velho], ctx);
    expect(primeira.execucoes.map((e) => e.regraId)).toEqual(['rg-sem-resposta']);
    expect(avaliarRegrasPorTempo(REGRAS_PADRAO, [primeira.chamado], ctx)).toEqual([]);
  });

  it('a regra de sistema (escalonamento) não roda por aqui — continua no motor de SLA', () => {
    const r = avaliarRegrasPorTempo([regra('rg-sistema-escalonamento')], [{ ...velho, prioridade: 'alta' }], ctx);
    expect(r).toEqual([]);
  });

  it('prévia mostra quem a regra pegaria agora', () => {
    const novo = chamadoTeste({ criadoEm: '2026-03-09T17:30:00.000Z' });
    expect(previaRegra(regra('rg-sem-resposta'), [velho, novo], agora)).toEqual([velho]);
  });
});

describe('validação e descrição', () => {
  it('valida horas, ações e referências', () => {
    const base = regra('rg-sem-resposta');
    expect(validarRegra(base, MACROS_PADRAO)).toBeNull();
    expect(validarRegra({ ...base, horas: 0 }, MACROS_PADRAO)).toMatch(/horas/);
    expect(validarRegra({ ...base, acoes: [] }, MACROS_PADRAO)).toMatch(/ação/);
    expect(validarRegra({ ...base, acoes: [{ tipo: 'macro', macroId: 'nao-existe' }] }, MACROS_PADRAO)).toMatch(/macro/);
    expect(validarRegra({ ...base, acoes: [{ tipo: 'notificar', mensagem: ' ' }] }, MACROS_PADRAO)).toMatch(/mensagem/);
  });

  it('frase legível da regra', () => {
    expect(descreverRegra(regra('rg-impressora'))).toBe(
      'Quando um chamado é criado, se categoria é Impressora: atribuir a Beatriz Santos.',
    );
    expect(descreverRegra(regra('rg-sem-resposta'))).toBe('Quando fica 4h sem resposta do técnico: notificar a equipe.');
  });
});
