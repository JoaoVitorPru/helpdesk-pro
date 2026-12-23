import { describe, expect, it } from 'vitest';
import { ativosExemplo } from './ativos';
import { novoRegistro } from './auditoria';
import { chamadoTeste, comentarioTeste } from './fabricaTeste';
import { ANONIMO, apagarDadosDoTitular, montarPacoteDados, pedidoDeExclusao } from './lgpd';

const agora = new Date('2026-12-23T13:00:00.000Z');
const fernanda = { nome: 'Fernanda Rocha', papel: 'solicitante' as const, departamento: 'Financeiro' };

const chamados = [
  chamadoTeste({ codigo: 'CH-1', solicitante: 'Fernanda Rocha', titulo: 'VPN caindo' }),
  chamadoTeste({
    codigo: 'CH-2',
    solicitante: 'Paulo Nunes',
    tecnico: 'Marina Costa',
    comentarios: [comentarioTeste({ autor: 'Fernanda Rocha', papel: 'solicitante', texto: 'Comigo também acontece.' })],
    historico: [{ id: 'h1', descricao: 'Comentário de Fernanda Rocha', criadoEm: agora.toISOString() }],
  }),
  chamadoTeste({ codigo: 'CH-3', solicitante: 'Paulo Nunes' }),
];
const ativos = ativosExemplo(agora);
const auditoria = [
  novoRegistro(fernanda, 'chamado.criar', 'CH-1', 'VPN caindo', agora),
  novoRegistro({ nome: 'Marina Costa', papel: 'tecnico' }, 'chamado.alterar', 'CH-1', 'chamado de Fernanda Rocha', agora),
  novoRegistro({ nome: 'Marina Costa', papel: 'tecnico' }, 'chamado.alterar', 'CH-3', 'status', agora),
];

describe('exportar meus dados (portabilidade)', () => {
  it('reúne chamados, comentários, equipamentos e auditoria da pessoa', () => {
    const p = montarPacoteDados(fernanda, { chamados, ativos, auditoria, modo: 'demo', preferencias: { tema: 'escuro' } }, agora);
    expect(p.formato).toBe('helpdesk-pro/dados-pessoais@1');
    expect(p.titular).toEqual({ nome: 'Fernanda Rocha', papel: 'solicitante', departamento: 'Financeiro' });
    expect(p.chamadosAbertos.map((c) => c.codigo)).toEqual(['CH-1']);
    expect(p.comentariosEmOutrosChamados).toEqual([
      { chamado: 'CH-2', texto: 'Comigo também acontece.', criadoEm: chamados[1].comentarios[0].criadoEm },
    ]);
    expect(p.equipamentos.map((a) => a.id).sort()).toEqual(['at-1', 'at-2']);
    expect(p.auditoria).toHaveLength(1);
    expect(p.preferencias).toEqual({ tema: 'escuro' });
    expect(p.observacao).toMatch(/neste navegador/);
    expect(() => JSON.stringify(p)).not.toThrow();
  });

  it('técnico recebe a lista de atendimentos', () => {
    const p = montarPacoteDados({ nome: 'Marina Costa', papel: 'tecnico', departamento: 'TI' }, { chamados, ativos, auditoria, modo: 'supabase' });
    expect(p.chamadosAtendidos.map((c) => c.codigo)).toEqual(['CH-2']);
    expect(p.modo).toBe('conta real (Supabase)');
  });
});

describe('apagar meus dados (eliminação)', () => {
  const r = apagarDadosDoTitular('Fernanda Rocha', { chamados, ativos, auditoria });

  it('remove os chamados da pessoa e anonimiza o resto', () => {
    expect(r.chamados.map((c) => c.codigo)).toEqual(['CH-2', 'CH-3']);
    const cm = r.chamados[0].comentarios[0];
    expect(cm.autor).toBe(ANONIMO);
    expect(cm.texto).toBe('[comentário removido a pedido do titular]');
    expect(r.chamados[0].historico[0].descricao).toBe(`Comentário de ${ANONIMO}`);
  });

  it('equipamentos voltam ao estoque e a auditoria perde o nome, não o fato', () => {
    expect(r.ativos.filter((a) => a.responsavel === 'Fernanda Rocha')).toEqual([]);
    expect(r.ativos.find((a) => a.id === 'at-1')).toMatchObject({ responsavel: 'Estoque TI', situacao: 'estoque' });
    expect(r.auditoria).toHaveLength(3);
    expect(r.auditoria[0].ator).toBe(ANONIMO);
    expect(r.auditoria[1].detalhe).toBe(`chamado de ${ANONIMO}`);
    expect(JSON.stringify(r)).not.toContain('Fernanda Rocha');
  });

  it('resumo confere com o que foi feito', () => {
    expect(r.resumo).toEqual({
      chamadosRemovidos: 1,
      comentariosAnonimizados: 1,
      atendimentosDesvinculados: 0,
      equipamentosDevolvidos: 2,
      registrosAnonimizados: 2,
    });
  });

  it('técnico que se apaga é desvinculado dos atendimentos', () => {
    const t = apagarDadosDoTitular('Marina Costa', { chamados, ativos, auditoria });
    expect(t.chamados.find((c) => c.codigo === 'CH-2')?.tecnico).toBeNull();
    expect(t.resumo.atendimentosDesvinculados).toBe(1);
  });

  it('pedido formal de eliminação cita a LGPD (modo conta real)', () => {
    const p = pedidoDeExclusao(fernanda);
    expect(p.titulo).toMatch(/LGPD/);
    expect(p.descricao).toContain('Fernanda Rocha (Financeiro)');
    expect(p.descricao).toContain('art. 18, VI');
  });
});
