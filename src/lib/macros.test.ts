import { describe, expect, it } from 'vitest';
import { chamadoTeste } from './fabricaTeste';
import {
  MACROS_PADRAO,
  aplicarMacro,
  descreverAcoes,
  substituirVariaveis,
  trechosDaMacro,
  validarMacro,
  variaveisDesconhecidas,
  type Macro,
} from './macros';

const agora = new Date('2026-03-09T13:00:00.000Z');
const eu = { nome: 'Marina Costa' };
const macro = (id: string) => MACROS_PADRAO.find((m) => m.id === id)!;

describe('variáveis', () => {
  const c = chamadoTeste({ solicitante: 'Fernanda Rocha', codigo: 'CH-1048', titulo: 'VPN caindo' });

  it('troca {nome}, {nome_completo}, {codigo}, {titulo} e {tecnico}', () => {
    expect(substituirVariaveis('Oi {nome} ({nome_completo}) — {codigo}: {titulo}. {tecnico}', c, 'Marina Costa')).toBe(
      'Oi Fernanda (Fernanda Rocha) — CH-1048: VPN caindo. Marina Costa',
    );
  });

  it('variável desconhecida permanece visível e é apontada', () => {
    expect(substituirVariaveis('Oi {apelido}', c, 'x')).toBe('Oi {apelido}');
    expect(variaveisDesconhecidas('{nome} {apelido} {apelido} {setor}')).toEqual(['{apelido}', '{setor}']);
  });
});

describe('validarMacro', () => {
  const base: Pick<Macro, 'nome' | 'texto' | 'acoes'> = { nome: 'Minha macro', texto: 'Olá {nome}', acoes: {} };

  it('aceita macro válida e macro só com ações', () => {
    expect(validarMacro(base)).toBeNull();
    expect(validarMacro({ ...base, texto: '', acoes: { atribuirAMim: true } })).toBeNull();
  });

  it('recusa nome curto, nome repetido, vazia e variável desconhecida', () => {
    expect(validarMacro({ ...base, nome: 'ab' })).toMatch(/nome/);
    expect(validarMacro({ ...base, nome: 'pedir PRINT do erro' }, MACROS_PADRAO)).toMatch(/Já existe/);
    expect(validarMacro({ ...base, nome: 'Pedir print do erro' }, MACROS_PADRAO, 'mc-pedir-print')).toBeNull();
    expect(validarMacro({ ...base, texto: '  ' })).toMatch(/texto ou de pelo menos uma ação/);
    expect(validarMacro({ ...base, texto: 'Oi {apelido}' })).toMatch(/\{apelido\}/);
  });

  it('descreve as ações', () => {
    expect(descreverAcoes({ status: 'em_atendimento', prioridade: 'alta', atribuirAMim: true })).toEqual([
      'Status → Em atendimento',
      'Prioridade → Alta',
      'Atribuir a mim',
    ]);
  });
});

describe('aplicarMacro', () => {
  it('“Recebido” atribui a mim, inicia o atendimento e monta o texto', () => {
    const c = chamadoTeste({ solicitante: 'Paulo Nunes' });
    const r = aplicarMacro(c, macro('mc-recebido'), eu, agora);
    expect(r.chamado.tecnico).toBe('Marina Costa');
    expect(r.chamado.status).toBe('em_atendimento');
    expect(r.comentario).toMatch(/^Olá, Paulo! Recebi o chamado CH-\d+/);
    expect(r.comentario.endsWith('Marina Costa')).toBe(true);
    expect(r.chamado.historico.at(-1)?.descricao).toBe('Macro “Recebido, já estou vendo” aplicada por Marina Costa');
    expect(r.ignoradas).toEqual([]);
  });

  it('resolver a partir de “Aberto” passa por “Em atendimento”', () => {
    const r = aplicarMacro(chamadoTeste(), macro('mc-resolvido-confirmar'), eu, agora);
    expect(r.chamado.status).toBe('resolvido');
    expect(r.chamado.resolvidoEm).toBe(agora.toISOString());
  });

  it('transição impossível é ignorada e explicada, sem quebrar o resto', () => {
    const fechado = chamadoTeste({ status: 'fechado' });
    const m: Macro = { id: 'x', nome: 'Atender', texto: '', acoes: { status: 'em_atendimento', prioridade: 'alta' } };
    const r = aplicarMacro(fechado, m, eu, agora);
    expect(r.chamado.status).toBe('fechado');
    expect(r.chamado.prioridade).toBe('alta');
    expect(r.ignoradas[0]).toMatch(/não é possível a partir de Fechado/);
    expect(r.chamado.historico.some((h) => h.descricao === 'Prioridade alterada de Média para Alta')).toBe(true);
  });

  it('macro só de texto não altera o chamado nem o histórico', () => {
    const c = chamadoTeste();
    const r = aplicarMacro(c, macro('mc-pedir-print'), eu, agora);
    expect(r.chamado).toBe(c);
    expect(r.aplicadas).toEqual([]);
    expect(r.comentario).toMatch(/print/);
  });

  it('não reatribui quem já é o responsável', () => {
    const c = chamadoTeste({ tecnico: 'Marina Costa', status: 'em_atendimento', prioridade: 'alta' });
    const r = aplicarMacro(c, macro('mc-escalar-n2'), eu, agora);
    expect(r.aplicadas).toEqual([]);
  });
});

describe('trechos da macro (lista mostra rótulo, não {chave})', () => {
  it('separa texto fixo e variáveis com rótulo legível', () => {
    const t = trechosDaMacro('Olá, {nome}! Veja o {codigo}.');
    expect(t).toEqual([
      { tipo: 'texto', valor: 'Olá, ' },
      { tipo: 'variavel', chave: '{nome}', rotulo: 'primeiro nome', conhecida: true },
      { tipo: 'texto', valor: '! Veja o ' },
      { tipo: 'variavel', chave: '{codigo}', rotulo: 'código do chamado', conhecida: true },
      { tipo: 'texto', valor: '.' },
    ]);
  });

  it('variável desconhecida fica marcada e mantém a chave', () => {
    const [v] = trechosDaMacro('{xyz}');
    expect(v).toEqual({ tipo: 'variavel', chave: '{xyz}', rotulo: '{xyz}', conhecida: false });
  });

  it('texto sem variáveis vira um trecho só', () => {
    expect(trechosDaMacro('Só texto')).toEqual([{ tipo: 'texto', valor: 'Só texto' }]);
  });
});
