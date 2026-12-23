import { describe, expect, it } from 'vitest';
import {
  VINCULOS_SEED,
  ativosDoResponsavel,
  ativosExemplo,
  ativosProblematicos,
  buscarAtivos,
  chamadosDoAtivo,
  diasDeGarantia,
  estadoGarantia,
  proximoPatrimonio,
  validarAtivo,
  type Ativo,
} from './ativos';
import { chamadoTeste, local } from './fabricaTeste';
import { chamadosSeed } from './seed';

const agora = local(2026, 12, 23, 10);
const ativos = ativosExemplo(agora);

describe('garantia', () => {
  it('vigente, vencendo (≤ 60 dias), vencida e sem garantia', () => {
    expect(estadoGarantia({ garantiaAte: '2027-06-30' }, agora)).toBe('vigente');
    expect(estadoGarantia({ garantiaAte: '2027-02-20' }, agora)).toBe('vencendo');
    expect(estadoGarantia({ garantiaAte: '2026-12-22' }, agora)).toBe('vencida');
    expect(estadoGarantia({ garantiaAte: '' }, agora)).toBe('sem_garantia');
  });

  it('a garantia vale até o fim do dia', () => {
    expect(estadoGarantia({ garantiaAte: '2026-12-23' }, local(2026, 12, 23, 23, 30))).toBe('vencendo');
    expect(diasDeGarantia({ garantiaAte: '2026-12-23' }, agora)).toBe(0);
    expect(diasDeGarantia({ garantiaAte: '2026-12-20' }, agora)).toBe(-3);
    expect(diasDeGarantia({ garantiaAte: '' }, agora)).toBeNull();
  });
});

describe('dados de exemplo', () => {
  it('são válidos e com patrimônio único', () => {
    for (const a of ativos) expect(validarAtivo(a, ativos)).toBeNull();
  });

  it('todo vínculo do seed aponta para um ativo existente', () => {
    const ids = new Set(ativos.map((a) => a.id));
    for (const id of Object.values(VINCULOS_SEED)) expect(ids.has(id)).toBe(true);
    const seed = chamadosSeed();
    const vinculados = seed.filter((c) => c.ativoId);
    expect(vinculados.length).toBe(Object.keys(VINCULOS_SEED).filter((cod) => seed.some((c) => c.codigo === cod)).length);
  });

  it('Fernanda tem notebook e monitor (meus equipamentos)', () => {
    expect(ativosDoResponsavel(ativos, 'Fernanda Rocha').map((a) => a.id).sort()).toEqual(['at-1', 'at-2']);
  });
});

describe('histórico e reincidência', () => {
  const base = ativos[0];
  const chamados = [
    chamadoTeste({ ativoId: base.id, criadoEm: '2026-10-01T10:00:00.000Z' }),
    chamadoTeste({ ativoId: base.id, criadoEm: '2026-12-01T10:00:00.000Z' }),
    chamadoTeste({ ativoId: 'outro' }),
  ];

  it('chamados do ativo vêm do mais recente ao mais antigo', () => {
    const h = chamadosDoAtivo(chamados, base.id);
    expect(h.map((c) => c.criadoEm)).toEqual(['2026-12-01T10:00:00.000Z', '2026-10-01T10:00:00.000Z']);
  });

  it('ativos com 2+ chamados são candidatos a troca', () => {
    expect(ativosProblematicos(ativos, chamados)).toEqual([{ ativo: base, chamados: 2 }]);
  });

  it('equipamento baixado sai de “meus equipamentos”', () => {
    const baixado: Ativo = { ...base, situacao: 'baixado' };
    expect(ativosDoResponsavel([baixado], base.responsavel)).toEqual([]);
  });
});

describe('cadastro', () => {
  const novo: Ativo = {
    id: 'novo',
    patrimonio: 'PAT-00999',
    tipo: 'Monitor',
    modelo: 'LG 24MK430',
    numeroSerie: '',
    responsavel: 'Paulo Nunes',
    departamento: 'Compras',
    garantiaAte: '',
    situacao: 'em_uso',
    observacao: '',
  };

  it('valida formato e duplicidade do patrimônio', () => {
    expect(validarAtivo(novo, ativos)).toBeNull();
    expect(validarAtivo({ ...novo, patrimonio: '123' }, ativos)).toMatch(/SIGLA-NÚMERO/);
    expect(validarAtivo({ ...novo, patrimonio: ativos[0].patrimonio.toLowerCase() }, ativos)).toMatch(/Já existe/);
    expect(validarAtivo({ ...novo, responsavel: ' ' }, ativos)).toMatch(/responsável/);
  });

  it('sugere o próximo patrimônio livre', () => {
    expect(proximoPatrimonio([])).toBe('PAT-00001');
    expect(proximoPatrimonio([{ ...novo, patrimonio: 'PAT-00170' }, { ...novo, patrimonio: 'NB-00020' }])).toBe('PAT-00171');
  });

  it('busca por patrimônio, modelo ou responsável', () => {
    expect(buscarAtivos(ativos, 'pat-00112').map((a) => a.id)).toEqual(['at-1']);
    expect(buscarAtivos(ativos, 'fernanda').length).toBe(2);
    expect(buscarAtivos(ativos, '  ')).toBe(ativos);
  });
});
