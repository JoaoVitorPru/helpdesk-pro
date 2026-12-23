import { describe, expect, it } from 'vitest';
import {
  buscarArtigosAproximado,
  chamadosParecidos,
  medirQualidadeParecidos,
  preverEstouroSla,
  preverVolume,
  quaseIgual,
  resumirChamado,
  resumirConversa,
  sugerirResposta,
} from './assistente';
import { ARTIGOS } from './artigos';
import { chamadosSeed } from './seed';
import type { Chamado } from './domain';

const seed = chamadosSeed();
const agora = new Date();
const porCodigo = (codigo: string) => seed.find((c) => c.codigo === codigo)!;

describe('resumo automático', () => {
  it('resume pedido, tentativas e próximo passo de um chamado em atendimento', () => {
    const resumo = resumirChamado(porCodigo('CH-1048'), agora);
    expect(resumo.pontosChave.length).toBeGreaterThan(0);
    expect(resumo.pontosChave.join(' ')).toMatch(/Outlook|senha/i);
    expect(resumo.tentativas.join(' ')).toMatch(/credencial|remotamente/i);
    expect(resumo.proximoPasso).toMatch(/Responder Fernanda/);
    expect(resumo.metodo).toMatch(/extração de frases/);
  });

  it('chamado aberto sem técnico pede para assumir', () => {
    expect(resumirChamado(porCodigo('CH-1047'), agora).proximoPasso).toMatch(/Assumir/);
  });

  it('resumo de conversa escolhe frases com autor', () => {
    const r = resumirConversa([
      { autor: 'Visitante', texto: 'A impressora do segundo andar atola papel toda hora. Já tirei o papel preso duas vezes.' },
      { autor: 'João', texto: 'Vou verificar os roletes da impressora ainda hoje.' },
    ]);
    expect(r.pontosChave.length).toBeGreaterThan(0);
    expect(r.pontosChave[0]).toMatch(/Visitante|João/);
  });
});

describe('chamados parecidos e sugestão com fontes', () => {
  it('encontra caso resolvido parecido e traz a solução dele', () => {
    const novo: Chamado = {
      ...porCodigo('CH-1048'),
      id: 'novo-1',
      codigo: 'CH-9999',
      titulo: 'Outlook pedindo senha sem parar',
      descricao: 'O Outlook pede a senha da conta Microsoft 365 toda hora e não sincroniza os e-mails.',
      status: 'aberto',
      comentarios: [],
    };
    const parecidos = chamadosParecidos(novo, seed, 3);
    expect(parecidos.length).toBeGreaterThan(0);
    expect(parecidos[0].similaridade).toBeGreaterThan(0.08);
    expect(parecidos.every((p) => p.chamado.status === 'resolvido' || p.chamado.status === 'fechado')).toBe(true);
  });

  it('sugestão combina artigo e/ou caso parecido e declara as fontes', () => {
    const sugestao = sugerirResposta(porCodigo('CH-1047'), ARTIGOS, seed, 'João Prudencio');
    expect(sugestao).not.toBeNull();
    expect(sugestao!.fontes.length).toBeGreaterThan(0);
    expect(sugestao!.texto).toMatch(/Carlos/);
    expect(['alta', 'media', 'baixa']).toContain(sugestao!.confianca);
  });

  it('qualidade da memória é medida nos dados, sem inventar número', () => {
    const q = medirQualidadeParecidos(seed);
    expect(q.avaliados).toBeGreaterThan(0);
    expect(q.acertos).toBeLessThanOrEqual(q.avaliados);
    expect(q.percentual).toBe(Math.round((q.acertos / q.avaliados) * 100));
  });
});

describe('busca aproximada na base', () => {
  it('sinônimo encontra artigo (internet → rede/wifi)', () => {
    const r = buscarArtigosAproximado(ARTIGOS, 'internet caiu');
    expect(r.length).toBeGreaterThan(0);
  });

  it('erro de digitação de 1 letra ainda encontra (impresora)', () => {
    expect(quaseIgual('impresora', 'impressora')).toBe(true);
    expect(quaseIgual('senha', 'senhas')).toBe(true);
    expect(quaseIgual('rede', 'mesa')).toBe(false);
    const r = buscarArtigosAproximado(ARTIGOS, 'impresora atolando');
    expect(r.length).toBeGreaterThan(0);
    expect(r[0].artigo.categoria).toBe('Impressora');
  });

  it('termo vazio não retorna nada', () => {
    expect(buscarArtigosAproximado(ARTIGOS, '   ')).toEqual([]);
  });
});

describe('previsões simples', () => {
  it('risco de estouro ordena por probabilidade e explica os motivos', () => {
    const riscos = preverEstouroSla(seed, agora);
    expect(riscos.length).toBeGreaterThan(0);
    for (let i = 1; i < riscos.length; i++)
      expect(riscos[i - 1].probabilidade).toBeGreaterThanOrEqual(riscos[i].probabilidade);
    expect(riscos[0].probabilidade).toBeLessThanOrEqual(97);
    expect(riscos.every((r) => r.motivos.length > 0)).toBe(true);
    expect(riscos.every((r) => r.chamado.status === 'aberto' || r.chamado.status === 'em_atendimento')).toBe(true);
  });

  it('previsão de volume devolve 7 dias e média coerente', () => {
    const p = preverVolume(seed, agora);
    expect(p.porDia).toHaveLength(7);
    expect(p.mediaDiaria).toBeGreaterThan(0);
    expect(p.porDia.every((d) => d.esperado >= 0)).toBe(true);
    expect(p.base).toMatch(/28 dias/);
  });

  it('sem chamados, previsão é zero sem quebrar', () => {
    const p = preverVolume([], agora);
    expect(p.mediaDiaria).toBe(0);
    expect(p.tendenciaPct).toBeNull();
    expect(preverEstouroSla([], agora)).toEqual([]);
  });
});
