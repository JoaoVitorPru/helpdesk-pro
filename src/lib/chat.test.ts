import { describe, expect, it } from 'vitest';
import {
  ROTEIRO_VISITANTE,
  assumirConversa,
  contarAguardando,
  conversaParaChamado,
  conversaSimulada,
  conversasDe,
  encerrarConversa,
  enviarMensagem,
  filaDeChat,
  iniciarConversa,
  minutosEsperando,
  pedirChamado,
  respostaSimuladaTecnico,
  respostaSimuladaVisitante,
  transcricao,
  validarInicio,
  vincularChamado,
  type Conversa,
} from './chat';

const t0 = new Date('2026-03-10T12:00:00.000Z');
const depois = (min: number) => new Date(t0.getTime() + min * 60_000);

function ok(r: { ok: true; conversa: Conversa } | { ok: false; erro: string }): Conversa {
  if (!r.ok) throw new Error(r.erro);
  return r.conversa;
}

describe('início da conversa', () => {
  it('valida nome e mensagem', () => {
    expect(validarInicio('', 'oi tudo')).toMatch(/nome/);
    expect(validarInicio('Ana', ' ')).toMatch(/dúvida/);
    expect(validarInicio('Ana', 'Impressora parou')).toBeNull();
  });

  it('nasce aguardando, com a fala do visitante e aviso da fila', () => {
    const c = iniciarConversa({ visitante: ' Ana Souza ', email: 'ana@x.example', texto: 'Impressora parou', origem: 'central' }, t0);
    expect(c).toMatchObject({ visitante: 'Ana Souza', email: 'ana@x.example', estado: 'aguardando', tecnico: null });
    expect(c.mensagens.map((m) => m.autor)).toEqual(['visitante', 'sistema']);
    expect(c.mensagens[0]!.simulada).toBeUndefined();
  });
});

describe('atendimento', () => {
  const base = iniciarConversa({ visitante: 'Ana Souza', texto: 'Impressora parou', origem: 'central' }, t0);

  it('primeira resposta do técnico assume a conversa', () => {
    const c = ok(enviarMensagem(base, 'tecnico', 'João', 'Oi, Ana! Qual impressora?', depois(2)));
    expect(c.estado).toBe('em_atendimento');
    expect(c.tecnico).toBe('João');
    expect(c.mensagens.at(-2)!.texto).toBe('João entrou na conversa.');
    expect(c.mensagens.at(-1)).toMatchObject({ autor: 'tecnico', texto: 'Oi, Ana! Qual impressora?' });
  });

  it('assumir registra troca de técnico; encerrada não aceita mais nada', () => {
    const c1 = ok(assumirConversa(base, 'João', t0));
    const c2 = ok(assumirConversa(c1, 'Marina', t0));
    expect(c2.mensagens.at(-1)!.texto).toBe('Marina assumiu a conversa (antes com João).');
    const fim = encerrarConversa(c2, 'Marina', depois(10));
    expect(fim.estado).toBe('encerrada');
    expect(fim.encerradaEm).toBe(depois(10).toISOString());
    expect(encerrarConversa(fim, 'x')).toBe(fim);
    expect(enviarMensagem(fim, 'visitante', 'Ana', 'oi').ok).toBe(false);
    expect(assumirConversa(fim, 'João').ok).toBe(false);
  });

  it('mensagem vazia ou longa demais é recusada', () => {
    expect(enviarMensagem(base, 'visitante', 'Ana', '  ').ok).toBe(false);
    expect(enviarMensagem(base, 'visitante', 'Ana', 'x'.repeat(2001)).ok).toBe(false);
  });
});

describe('conversa → chamado', () => {
  it('título da 1ª fala, transcrição com horário e marcação de simulado', () => {
    let c = iniciarConversa({ visitante: 'Ana Souza', email: 'ana@x.example', texto: 'Impressora   do RH parou de imprimir', origem: 'central' }, t0);
    c = ok(enviarMensagem(c, 'tecnico', 'Técnico (simulado)', 'Qual modelo?', depois(1), true));
    const d = conversaParaChamado(c);
    expect(d.titulo).toBe('Impressora do RH parou de imprimir');
    expect(d.solicitante).toBe('Ana Souza');
    expect(d.descricao).toMatch(/^Conversa do chat ao vivo com Ana Souza <ana@x\.example>\./);
    expect(d.descricao).toContain('Técnico (simulado) (simulado): Qual modelo?');
    expect(transcricao(c).split('\n')).toHaveLength(2);
  });

  it('título longo é resumido; curto ganha prefixo', () => {
    const longa = iniciarConversa({ visitante: 'Ana', texto: 'a'.repeat(120), origem: 'central' }, t0);
    expect(conversaParaChamado(longa).titulo).toHaveLength(78);
    const curta = iniciarConversa({ visitante: 'Ana', texto: 'oi?', origem: 'central' }, t0);
    expect(conversaParaChamado(curta).titulo).toBe('Chat: oi?');
  });

  it('visitante pede chamado uma vez; depois de vinculada, não pede mais', () => {
    const c0 = iniciarConversa({ visitante: 'Ana', texto: 'oi tudo', origem: 'central' }, t0);
    const c1 = ok(pedirChamado(c0, t0));
    expect(c1.pedidoChamado).toBe(true);
    expect(c1.mensagens.at(-1)!.texto).toBe('Ana pediu que a conversa vire um chamado.');
    expect(ok(pedirChamado(c1, t0))).toBe(c1);
    expect(pedirChamado(vincularChamado(c0, 'CH-1', t0), t0).ok).toBe(false);
  });

  it('vincularChamado guarda o código e avisa na conversa', () => {
    const c = vincularChamado(iniciarConversa({ visitante: 'Ana', texto: 'oi tudo', origem: 'central' }, t0), 'CH-1050', t0);
    expect(c.chamadoCodigo).toBe('CH-1050');
    expect(c.mensagens.at(-1)!.texto).toMatch(/virou o chamado CH-1050/);
  });
});

describe('fila e consultas', () => {
  it('aguardando (mais antiga) → em conversa → encerradas (mais recente)', () => {
    const a = iniciarConversa({ visitante: 'A', texto: 'aaa', origem: 'central' }, depois(5));
    const b = iniciarConversa({ visitante: 'B', texto: 'bbb', origem: 'central' }, depois(1));
    const c = ok(assumirConversa(iniciarConversa({ visitante: 'C', texto: 'ccc', origem: 'central' }, t0), 'João', t0));
    const d = encerrarConversa(iniciarConversa({ visitante: 'D', texto: 'ddd', origem: 'central' }, t0), 'x', depois(3));
    const e = encerrarConversa(iniciarConversa({ visitante: 'E', texto: 'eee', origem: 'central' }, t0), 'x', depois(9));
    expect(filaDeChat([d, c, a, e, b]).map((x) => x.visitante)).toEqual(['B', 'A', 'C', 'E', 'D']);
    expect(contarAguardando([a, b, c, d])).toBe(2);
    expect(minutosEsperando(b, depois(7))).toBe(6);
    expect(minutosEsperando(c, depois(7))).toBe(0);
    expect(conversasDe([a, b], ' a ')).toEqual([a]);
  });
});

describe('demonstração: falas simuladas sempre marcadas', () => {
  it('visitante simulado segue o roteiro e para no fim', () => {
    let c = conversaSimulada(t0);
    expect(c.origem).toBe('simulada');
    expect(c.mensagens[0]).toMatchObject({ texto: ROTEIRO_VISITANTE.abertura, simulada: true });
    for (let i = 0; i < ROTEIRO_VISITANTE.respostas.length; i++) {
      c = ok(enviarMensagem(c, 'tecnico', 'João', 'pergunta', t0));
      const r = respostaSimuladaVisitante(c, t0);
      expect(r).not.toBeNull();
      c = r!;
      expect(c.mensagens.at(-1)).toMatchObject({ autor: 'visitante', texto: ROTEIRO_VISITANTE.respostas[i], simulada: true });
    }
    expect(respostaSimuladaVisitante(c, t0)).toBeNull();
  });

  it('conversa real não recebe fala simulada de visitante', () => {
    const real = iniciarConversa({ visitante: 'Ana', texto: 'oi tudo', origem: 'central' }, t0);
    expect(respostaSimuladaVisitante(real, t0)).toBeNull();
  });

  it('técnico simulado responde marcado como simulado', () => {
    const real = iniciarConversa({ visitante: 'Ana Souza', texto: 'oi tudo', origem: 'central' }, t0);
    const c = ok(respostaSimuladaTecnico(real, t0));
    expect(c.mensagens.at(-1)).toMatchObject({ autor: 'tecnico', simulada: true });
    expect(c.mensagens.at(-1)!.texto).toMatch(/^Olá, Ana!/);
  });
});
