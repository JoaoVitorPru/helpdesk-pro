import { describe, expect, it } from 'vitest';
import {
  anexarAuditoria,
  auditoriaParaCsv,
  descreverMudancas,
  filtrarAuditoria,
  novoRegistro,
  type RegistroAuditoria,
} from './auditoria';
import { chamadoTeste } from './fabricaTeste';

const agora = new Date('2026-03-09T13:00:00.000Z');
const marina = { nome: 'Marina Costa', papel: 'tecnico' as const };
const ana = { nome: 'Ana Souza', papel: 'solicitante' as const };

describe('registros', () => {
  it('novoRegistro identifica ator e papel; automação vira “Automação”', () => {
    const r = novoRegistro(marina, 'chamado.alterar', 'CH-1048', 'status Aberto → Em atendimento', agora);
    expect(r).toMatchObject({ ator: 'Marina Costa', papel: 'tecnico', acao: 'chamado.alterar', em: agora.toISOString() });
    expect(novoRegistro('sistema', 'automacao.executar', 'CH-1').ator).toBe('Automação');
    expect(novoRegistro('sistema', 'automacao.executar', 'CH-1').papel).toBe('sistema');
  });

  it('ids únicos mesmo no mesmo milissegundo', () => {
    const a = novoRegistro(ana, 'chamado.criar', 'CH-1', '', agora);
    const b = novoRegistro(ana, 'chamado.criar', 'CH-2', '', agora);
    expect(a.id).not.toBe(b.id);
  });

  it('anexar põe o mais novo primeiro e respeita o limite', () => {
    const r1 = novoRegistro(ana, 'chamado.criar', 'CH-1', '', agora);
    const r2 = novoRegistro(ana, 'chamado.comentar', 'CH-1', '', agora);
    const r3 = novoRegistro(ana, 'chamado.avaliar', 'CH-1', '', agora);
    const lista = anexarAuditoria([r1], [r2, r3], 2);
    expect(lista.map((r) => r.id)).toEqual([r3.id, r2.id]);
  });
});

describe('descreverMudancas', () => {
  it('lista o que mudou em frases curtas', () => {
    const a = chamadoTeste();
    const b = { ...a, status: 'em_atendimento' as const, prioridade: 'alta' as const, tecnico: 'Marina Costa', categoria: 'Rede' as const, ativoId: 'at-1' };
    expect(descreverMudancas(a, b)).toEqual([
      'status Aberto → Em atendimento',
      'prioridade Média → Alta',
      'técnico nenhum → Marina Costa',
      'categoria Outro → Rede',
      'equipamento vinculado',
    ]);
    expect(descreverMudancas(a, { ...a })).toEqual([]);
  });
});

describe('filtro e CSV', () => {
  const lista: RegistroAuditoria[] = [
    novoRegistro(marina, 'macro.aplicar', 'CH-1048', 'Recebido, já estou vendo', agora),
    novoRegistro(ana, 'chamado.criar', 'CH-1050', 'Excel travando', agora),
    novoRegistro('sistema', 'automacao.executar', 'CH-1050', 'Impressoras com a Beatriz', agora),
  ];

  it('filtra por pessoa, ação e texto livre (inclusive o rótulo da ação)', () => {
    expect(filtrarAuditoria(lista, { busca: '', ator: 'Ana Souza', acao: 'todas' })).toHaveLength(1);
    expect(filtrarAuditoria(lista, { busca: '', ator: 'todos', acao: 'macro.aplicar' })).toHaveLength(1);
    expect(filtrarAuditoria(lista, { busca: 'ch-1050', ator: 'todos', acao: 'todas' })).toHaveLength(2);
    expect(filtrarAuditoria(lista, { busca: 'aplicou macro', ator: 'todos', acao: 'todas' })).toHaveLength(1);
  });

  it('CSV com cabeçalho e uma linha por registro', () => {
    const csv = auditoriaParaCsv(lista);
    const linhas = csv.trim().split(/\r?\n/);
    expect(linhas[0]).toContain('Quando');
    expect(linhas).toHaveLength(4);
    expect(csv).toContain('Aplicou macro');
  });
});
