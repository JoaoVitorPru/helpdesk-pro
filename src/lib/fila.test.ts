import { describe, expect, it } from 'vitest';
import {
  ROTEAMENTO_PADRAO,
  comentariosVisiveis,
  escolherTecnico,
  extrairMencoes,
  filhosDe,
  mesclarChamados,
  normalizarSeguidores,
  prepararDivisao,
  presencasAtivas,
  progressoFilhos,
  textoPresenca,
  vincularPai,
  type ConfigRoteamento,
  type RegistroPresenca,
} from './fila';
import { chamadoTeste, comentarioTeste } from './fabricaTeste';

const config = (parcial: Partial<ConfigRoteamento> = {}): ConfigRoteamento => ({ ...ROTEAMENTO_PADRAO, ativo: true, ...parcial });
const agora = new Date('2026-12-23T12:00:00.000Z');

describe('roteamento inteligente', () => {
  it('carga: vai para quem tem menos chamados ativos, com explicação', () => {
    const chamados = [
      chamadoTeste({ tecnico: 'Alex Ribeiro' }),
      chamadoTeste({ tecnico: 'Alex Ribeiro', prioridade: 'critica' }),
      chamadoTeste({ tecnico: 'Beatriz Santos', status: 'resolvido' }),
    ];
    const d = escolherTecnico({ categoria: 'Windows', codigo: 'CH-1' }, ['Alex Ribeiro', 'Beatriz Santos'], chamados, config());
    expect(d?.tecnico).toBe('Beatriz Santos');
    expect(d?.motivo).toContain('sem nenhum chamado ativo');
  });

  it('rodízio: próximo depois do último que recebeu', () => {
    const d = escolherTecnico(
      { categoria: 'Outro', codigo: 'CH-1' },
      ['Beatriz Santos', 'Alex Ribeiro'],
      [],
      config({ estrategia: 'rodizio', ultimoAtribuido: 'Alex Ribeiro' }),
    );
    expect(d?.tecnico).toBe('Beatriz Santos');
    expect(d?.motivo).toContain('Rodízio');
  });

  it('habilidade: prefere quem tem a categoria, mesmo com um pouco mais de carga', () => {
    const chamados = [chamadoTeste({ tecnico: 'Rafael Almeida' })];
    const d = escolherTecnico(
      { categoria: 'Rede', codigo: 'CH-1' },
      ['Alex Ribeiro', 'Rafael Almeida'],
      chamados,
      config({ estrategia: 'habilidade' }),
    );
    expect(d?.tecnico).toBe('Rafael Almeida');
    expect(d?.motivo).toContain('habilidades cadastradas');
  });

  it('habilidade sem ninguém habilitado: menor carga e motivo honesto', () => {
    const d = escolherTecnico(
      { categoria: 'Backup', codigo: 'CH-1' },
      ['Alex Ribeiro', 'Beatriz Santos'],
      [chamadoTeste({ tecnico: 'Alex Ribeiro' })],
      config({ estrategia: 'habilidade' }),
    );
    expect(d?.tecnico).toBe('Beatriz Santos');
    expect(d?.motivo).toContain('Ninguém da equipe tem Backup');
  });

  it('teto por técnico tira quem bateu o limite; todos no limite não deixa órfão', () => {
    const chamados = [chamadoTeste({ tecnico: 'Alex Ribeiro' }), chamadoTeste({ tecnico: 'Beatriz Santos' }), chamadoTeste({ tecnico: 'Beatriz Santos' })];
    const d = escolherTecnico({ categoria: 'Outro', codigo: 'CH-1' }, ['Alex Ribeiro', 'Beatriz Santos'], chamados, config({ limitePorTecnico: 1 }));
    expect(d?.tecnico).toBe('Alex Ribeiro');
    expect(d?.motivo).toContain('Todos já estão no limite');
  });

  it('sem candidatos devolve null; mesclado não conta como carga', () => {
    expect(escolherTecnico({ categoria: 'Outro', codigo: 'CH-1' }, [], [], config())).toBeNull();
    const d = escolherTecnico(
      { categoria: 'Outro', codigo: 'CH-1' },
      ['Alex Ribeiro', 'Beatriz Santos'],
      [chamadoTeste({ tecnico: 'Alex Ribeiro', mescladoEmId: 'x' }), chamadoTeste({ tecnico: 'Beatriz Santos' })],
      config(),
    );
    expect(d?.tecnico).toBe('Alex Ribeiro');
  });
});

describe('presença / collision detection', () => {
  const reg = (parcial: Partial<RegistroPresenca>): RegistroPresenca => ({
    chamadoId: 'c1', nome: 'Beatriz Santos', papel: 'tecnico', acao: 'vendo',
    em: agora.toISOString(), sessao: 's1', ...parcial,
  });

  it('mostra quem mais está no chamado, sem você e sem registro velho', () => {
    const lista = presencasAtivas(
      [
        reg({}),
        reg({ nome: 'Alex Ribeiro', sessao: 's2' }),
        reg({ nome: 'Rafael Almeida', em: new Date(agora.getTime() - 120_000).toISOString(), sessao: 's3' }),
        reg({ chamadoId: 'outro', nome: 'Marina Costa', sessao: 's4' }),
      ],
      'c1',
      'Alex Ribeiro',
      agora,
    );
    expect(lista.map((p) => p.nome)).toEqual(['Beatriz Santos']);
  });

  it('respondendo ganha de vendo para a mesma pessoa; texto avisa a colisão', () => {
    const lista = presencasAtivas([reg({}), reg({ acao: 'respondendo', sessao: 's9' })], 'c1', 'Alex Ribeiro', agora);
    expect(lista).toHaveLength(1);
    expect(lista[0].acao).toBe('respondendo');
    expect(textoPresenca(lista)).toContain('está respondendo');
    expect(textoPresenca([])).toBeNull();
  });
});

describe('notas internas, menções e seguidores', () => {
  it('solicitante nunca vê nota interna; técnico vê tudo', () => {
    const comentarios = [
      comentarioTeste({ texto: 'pública' }),
      comentarioTeste({ texto: 'segredo da equipe', interna: true }),
    ];
    expect(comentariosVisiveis(comentarios, 'solicitante').map((c) => c.texto)).toEqual(['pública']);
    expect(comentariosVisiveis(comentarios, 'tecnico')).toHaveLength(2);
  });

  it('@menção por nome completo, primeiro nome único e sem acento', () => {
    const nomes = ['Alex Ribeiro', 'Beatriz Santos', 'Ana Souza', 'Ana Lima'];
    expect(extrairMencoes('@Beatriz Santos pode olhar? e @alex também', nomes)).toEqual(['Alex Ribeiro', 'Beatriz Santos']);
    expect(extrairMencoes('@Ana olha isso', nomes)).toEqual([]); // ambíguo: duas Anas
    expect(extrairMencoes('@Ana Souza olha isso', nomes)).toEqual(['Ana Souza']);
    expect(extrairMencoes('email ana@empresa.com sem menção', nomes)).toEqual([]);
  });

  it('seguidores sem repetidos e sem quem já acompanha', () => {
    const c = chamadoTeste({ solicitante: 'Ana Souza', tecnico: 'Alex Ribeiro' });
    expect(normalizarSeguidores(['Beatriz Santos', 'Beatriz Santos', 'Ana Souza', 'Alex Ribeiro', ' '], c)).toEqual(['Beatriz Santos']);
  });
});

describe('merge, split e pai/filho', () => {
  it('merge preserva histórico/respostas como nota interna e fecha o duplicado', () => {
    const principal = chamadoTeste({ id: 'p1', codigo: 'CH-1', empresaId: 'emp-vetor', seguidores: ['Marina Costa'] });
    const duplicado = chamadoTeste({
      id: 'd1', codigo: 'CH-2', empresaId: 'emp-vetor', solicitante: 'Bruno Teixeira',
      comentarios: [comentarioTeste({ texto: 'também acontece comigo', autor: 'Bruno Teixeira', papel: 'solicitante' })],
      historico: [{ id: 'ev1', descricao: 'Chamado aberto por Bruno Teixeira', criadoEm: agora.toISOString() }],
    });
    const r = mesclarChamados(principal, duplicado, 'Alex Ribeiro', agora);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.duplicado.status).toBe('fechado');
    expect(r.valor.duplicado.mescladoEmId).toBe('p1');
    const nota = r.valor.principal.comentarios.at(-1);
    expect(nota?.interna).toBe(true);
    expect(nota?.texto).toContain('[de CH-2] também acontece comigo');
    // A nota vinda do duplicado não vaza para o solicitante do principal.
    expect(comentariosVisiveis(r.valor.principal.comentarios, 'solicitante')).toHaveLength(0);
    // Histórico/anexos/seguidores do duplicado não copiam (vazariam para o
    // solicitante do principal); só o evento neutro do merge entra.
    expect(r.valor.principal.historico.some((h) => h.descricao.includes('Bruno'))).toBe(false);
    expect(r.valor.principal.historico.at(-1)?.descricao).toContain('CH-2');
    expect(r.valor.principal.seguidores).toEqual(['Marina Costa']);
  });

  it('merge recusa empresas diferentes, ele mesmo e principal encerrado', () => {
    const a = chamadoTeste({ id: 'a', empresaId: 'emp-vetor' });
    const b = chamadoTeste({ id: 'b', empresaId: 'emp-vitta' });
    expect(mesclarChamados(a, b, 'Alex', agora).ok).toBe(false);
    expect(mesclarChamados(a, a, 'Alex', agora).ok).toBe(false);
    expect(mesclarChamados({ ...a, status: 'fechado' }, { ...b, empresaId: 'emp-vetor' }, 'Alex', agora).ok).toBe(false);
  });

  it('split prepara filho do original e registra no histórico', () => {
    const origem = chamadoTeste({ id: 'o1', codigo: 'CH-9' });
    const r = prepararDivisao(origem, 'Trocar o mouse também', '', 'Alex Ribeiro', agora);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.novo.paiId).toBe('o1');
    expect(r.valor.novo.descricao).toContain('separado de CH-9');
    expect(r.valor.origem.historico.at(-1)?.descricao).toContain('separado em chamado novo');
    expect(prepararDivisao(origem, 'oi', '', 'Alex', agora).ok).toBe(false);
  });

  it('pai/filho: vincula, conta progresso e barra ciclo e outra empresa', () => {
    const pai = chamadoTeste({ id: 'pai', codigo: 'CH-1', empresaId: 'emp-vetor' });
    const filho = chamadoTeste({ id: 'filho', codigo: 'CH-2', empresaId: 'emp-vetor' });
    const r = vincularPai(filho, 'pai', [pai, filho], 'Alex Ribeiro', agora);
    expect(r.ok && r.valor.paiId).toBe('pai');
    const todos = [pai, { ...filho, paiId: 'pai', status: 'resolvido' as const }, chamadoTeste({ id: 'f2', paiId: 'pai' })];
    expect(filhosDe('pai', todos)).toHaveLength(2);
    expect(progressoFilhos('pai', todos)).toEqual({ total: 2, resolvidos: 1 });
    // pai virar filho do próprio filho = ciclo
    expect(vincularPai(pai, 'filho', todos, 'Alex', agora).ok).toBe(false);
    const outra = chamadoTeste({ id: 'x', empresaId: 'emp-vitta' });
    expect(vincularPai(filho, 'x', [filho, outra], 'Alex', agora).ok).toBe(false);
  });
});
