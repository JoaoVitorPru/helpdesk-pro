// Regressões da auditoria onda 3 (varredura v8.1–v8.9, 24/12/2026).
// Cada teste reproduz um achado confirmado por sonda antes da correção.
import { describe, expect, it } from 'vitest';
import { chamadosParecidos, sugerirResposta } from './assistente';
import { mesclarChamados } from './fila';
import { atribuirChamado } from './fluxo';
import { analisarImportacao } from './onda4';
import { aplicarLote } from './onda2';
import { aplicarRetencaoEm, correlacionarChamados, mascararPii } from './onda5';
import { chaveOutbox, lerOutbox, type StorageOutbox } from './outbox';
import { chamadosSeed } from './seed';
import type { Chamado } from './domain';

const seed = chamadosSeed();
const base = seed[0];
const mk = (patch: Partial<Chamado>): Chamado => ({ ...base, comentarios: [], historico: [], anexos: [], ...patch });

describe('onda3: nota interna não vaza para sugestão/parecidos', () => {
  const resolvido = mk({
    id: 'res-1', codigo: 'CH-2000', status: 'resolvido',
    titulo: 'Outlook pedindo senha sem parar',
    descricao: 'Outlook pede senha da conta toda hora e nao sincroniza emails',
    comentarios: [
      { id: 'c1', autor: 'Tec', papel: 'tecnico', texto: 'Recriei o perfil do Outlook e sincronizou.', criadoEm: '2026-12-01T10:00:00Z' },
      { id: 'c2', autor: 'Tec', papel: 'tecnico', texto: 'SEGREDO INTERNO: cliente inadimplente', criadoEm: '2026-12-01T11:00:00Z', interna: true },
    ],
  });
  const novo = mk({
    id: 'novo-1', codigo: 'CH-2001', status: 'aberto',
    titulo: 'Outlook pedindo senha', descricao: 'Outlook pede senha toda hora, nao sincroniza emails',
  });

  it('solução do parecido é o comentário público, nunca a nota interna', () => {
    const parecidos = chamadosParecidos(novo, [resolvido], 3);
    expect(parecidos.length).toBeGreaterThan(0);
    expect(parecidos[0].solucao).toContain('Recriei o perfil');
    expect(parecidos[0].solucao).not.toContain('SEGREDO');
  });

  it('rascunho sugerido não contém a nota interna', () => {
    const s = sugerirResposta(novo, [], [resolvido], 'Tec');
    expect(s?.texto ?? '').not.toContain('SEGREDO');
  });

  it('empresa que desligou o assistente não alimenta parecidos', () => {
    const deOutra = { ...resolvido, empresaId: 'emp-sem-assistente' };
    expect(chamadosParecidos(novo, [deOutra], 3, { empresasSemAssistente: ['emp-sem-assistente'] })).toEqual([]);
    expect(chamadosParecidos(novo, [deOutra], 3).length).toBeGreaterThan(0);
  });
});

describe('onda3: mascaramento PII cobre os formatos que vazavam', () => {
  const casos: [string, string][] = [
    ['cpf 123 456 789 00', '123'],
    ['cpf 123.456.789/00', '123'],
    ['cartao 4111 1111 1111 1111', '4111'],
    ['cartao 4111111111111111', '4111'],
    ['fixo 4734331234', '4734331234'],
    ['cnpj 12345678000190', '12345678000190'],
  ];
  for (const [entrada, proibido] of casos) {
    it(`mascara: ${entrada}`, () => {
      expect(mascararPii(entrada).texto).not.toContain(proibido);
    });
  }
  it('não mascara código de chamado nem data', () => {
    expect(mascararPii('chamado CH-1048 em 24/12/2026').texto).toBe('chamado CH-1048 em 24/12/2026');
  });
});

describe('onda3: retenção local anonimiza de verdade', () => {
  it('nome sai de título/descrição/comentários/histórico/campos', () => {
    const c = mk({
      status: 'fechado', solicitante: 'Maria Silva', solicitanteId: 'u1',
      emailRemetente: 'maria@empresa.com',
      titulo: 'Notebook da Maria Silva',
      descricao: 'Maria Silva relatou cpf 123 456 789 00',
      camposPersonalizados: { contato: 'Maria Silva maria@empresa.com' },
      comentarios: [{ id: 'c1', autor: 'Maria Silva', papel: 'solicitante', texto: 'Sou Maria Silva', criadoEm: '2026-01-01T00:00:00Z', mencoes: ['x'] }],
      historico: [{ id: 'h1', descricao: 'Aberto por Maria Silva (maria@empresa.com)', criadoEm: '2026-01-01T00:00:00Z' }],
      seguidores: ['u2'],
    });
    const r = aplicarRetencaoEm(c, 'anonimizar');
    const tudo = JSON.stringify(r);
    expect(tudo).not.toContain('Maria Silva');
    expect(tudo).not.toContain('maria@empresa.com');
    expect(tudo).not.toContain('123 456');
    expect(r.solicitanteId).toBeNull();
    expect(r.seguidores).toEqual([]);
    expect(r.comentarios[0].mencoes).toBeUndefined();
  });
});

describe('onda3: merge não vaza dado do duplicado para o principal', () => {
  it('histórico, anexos e seguidores do duplicado não migram', () => {
    const principal = mk({ id: 'p1', codigo: 'CH-3000', status: 'aberto', solicitante: 'Ana' });
    const duplicado = mk({
      id: 'd1', codigo: 'CH-3001', status: 'aberto', solicitante: 'Bruno',
      historico: [{ id: 'h1', descricao: 'Bruno informou cpf 123.456.789-00', criadoEm: '2026-12-01T00:00:00Z' }],
      anexos: [{ id: 'a1', nome: 'doc.pdf', url: 'x/doc.pdf' }],
      seguidores: ['bruno-id'],
      comentarios: [{
        id: 'c1', autor: 'Bruno', papel: 'solicitante', texto: 'segue anexo',
        criadoEm: '2026-12-01T00:00:00Z', anexos: [{ id: 'a2', nome: 'rg.png', url: 'x/rg.png' }],
      }],
    });
    const r = mesclarChamados(principal, duplicado, 'Tec');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const hist = r.valor.principal.historico.map((h) => h.descricao).join(' ');
    expect(hist).not.toContain('123.456');
    expect(hist).not.toContain('Bruno');
    expect(r.valor.principal.anexos ?? []).toEqual([]);
    expect(r.valor.principal.seguidores ?? []).not.toContain('bruno-id');
    const nota = r.valor.principal.comentarios.at(-1)!;
    expect(nota.interna).toBe(true);
    expect(nota.anexos ?? []).toEqual([]);
  });
});

describe('onda3: atribuição não herda id do técnico anterior', () => {
  it('trocar sem id novo zera o id; mesmo técnico mantém', () => {
    const c = mk({ tecnico: 'Carlos', tecnicoId: 'id-carlos' });
    expect(atribuirChamado(c, 'Beatriz').tecnicoId).toBeNull();
    expect(atribuirChamado(c, 'Carlos').tecnicoId).toBe('id-carlos');
    expect(atribuirChamado(c, 'Beatriz', new Date(), 'id-bea').tecnicoId).toBe('id-bea');
    expect(atribuirChamado(c, null).tecnicoId).toBeNull();
  });
  it('lote também zera', () => {
    const c = mk({ status: 'aberto', tecnico: 'Carlos', tecnicoId: 'id-carlos' });
    const r = aplicarLote([c], { tecnico: 'Beatriz' });
    expect(r.alterados[0]?.tecnicoId).toBeNull();
  });
});

describe('onda3: importação CSV tem tetos e data real', () => {
  it('arquivo gigante é recusado antes de parsear', () => {
    const r = analisarImportacao('ativos', 'patrimonio\n' + 'x'.repeat(2_000_001));
    expect(r.erroGeral).toMatch(/grande demais/);
  });
  it('cabeçalho com coluna repetida é erro geral', () => {
    const r = analisarImportacao('ativos', 'patrimonio;patrimonio;tipo;modelo;responsavel\nP1;P2;Notebook;Dell;Ana');
    expect(r.erroGeral).toMatch(/repetida/);
  });
  it('célula gigante invalida a linha', () => {
    const r = analisarImportacao('ativos', `patrimonio;tipo;modelo;responsavel\n${'x'.repeat(6000)};Notebook;Dell;Ana`);
    expect(r.validas.length).toBe(0);
    expect(r.linhas[0].erros.join(' ')).toMatch(/5\.000|5000|grande|longa/i);
  });
  it('garantia com data inexistente (31/02) é recusada', () => {
    const r = analisarImportacao('ativos', 'patrimonio;tipo;modelo;responsavel;garantiaAte\nP1;Notebook;Dell;Ana;2027-02-31');
    expect(r.validas.length).toBe(0);
  });
});

describe('onda3: outbox descarta operação forjada', () => {
  const storageCom = (ops: unknown[]): StorageOutbox => {
    const mapa = new Map([[chaveOutbox('conta:u1'), JSON.stringify(ops)]]);
    return {
      getItem: (k) => mapa.get(k) ?? null,
      setItem: (k, v) => { mapa.set(k, v); },
      removeItem: (k) => { mapa.delete(k); },
    };
  };
  it('apagar fora da whitelist não é executado', () => {
    const ops = lerOutbox('conta:u1', storageCom([
      { tipo: 'apagar', tabela: 'empresas', ids: ['emp-a'], rotulo: 'x' },
      { tipo: 'apagar', tabela: 'perfis', ids: ['u2'], rotulo: 'x' },
      { tipo: 'apagar', tabela: 'macros', ids: ['m1'], rotulo: 'macro' },
    ]));
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ tipo: 'apagar', tabela: 'macros' });
  });
  it('pessoal gigante é descartado', () => {
    const ops = lerOutbox('conta:u1', storageCom([
      { tipo: 'pessoal', chave: 'filtros', valor: 'x'.repeat(300_000) },
    ]));
    expect(ops).toEqual([]);
  });
});

describe('onda3: correlação com volume não congela', () => {
  it('1.000 recentes do mesmo incidente agrupam rápido (teto aplicado)', () => {
    const agora = new Date();
    const muitos = Array.from({ length: 1000 }, (_, i) => mk({
      id: `inc-${i}`, codigo: `CH-${5000 + i}`, status: 'aberto',
      titulo: 'Internet caiu no escritorio inteiro',
      descricao: 'Sem internet, rede fora do ar para todo mundo',
      criadoEm: new Date(agora.getTime() - i * 60_000).toISOString(),
    }));
    const inicio = performance.now();
    const grupos = correlacionarChamados(muitos, agora);
    const ms = performance.now() - inicio;
    expect(grupos.length).toBeGreaterThan(0);
    expect(grupos[0].chamados.length).toBeGreaterThan(50);
    // Antes: ~25 s com 1.000. Teto generoso para não ser teste frágil.
    expect(ms).toBeLessThan(5_000);
  });
});
