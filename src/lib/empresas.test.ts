import { describe, expect, it } from 'vitest';
import {
  EMPRESAS_PADRAO,
  cadastrosDaEmpresa,
  chamadosDaEmpresa,
  empresaDeChamado,
  isolarPorEmpresa,
  podeVerEmpresa,
  resumoEmpresas,
  validarEmpresa,
} from './empresas';
import { chamadosSeed } from './seed';
import { filtrarChamados, FILTROS_VAZIOS } from './domain';

const seed = chamadosSeed();
const agora = new Date();

describe('multi-empresa: seed distribuído e isolamento', () => {
  it('os chamados de exemplo se dividem entre as 3 empresas', () => {
    const porEmpresa = EMPRESAS_PADRAO.map((e) => chamadosDaEmpresa(seed, e.id).length);
    expect(porEmpresa.reduce((a, b) => a + b, 0)).toBe(seed.length);
    expect(porEmpresa.every((n) => n >= 5)).toBe(true);
  });

  it('Fernanda (solicitante) só enxerga a própria empresa, mesmo com a lista bruta', () => {
    const fernanda = { nome: 'Fernanda Rocha', papel: 'solicitante' as const, empresaId: 'emp-vetor' };
    const visiveis = isolarPorEmpresa(seed, fernanda);
    expect(visiveis.length).toBeGreaterThan(0);
    expect(visiveis.every((c) => empresaDeChamado(c) === 'emp-vetor')).toBe(true);
    expect(podeVerEmpresa(fernanda, 'emp-vitta')).toBe(false);
    expect(podeVerEmpresa(fernanda, 'emp-vetor')).toBe(true);
  });

  it('técnico enxerga todas e o filtro por empresa recorta a fila', () => {
    const joao = { nome: 'João Prudencio', papel: 'tecnico' as const, empresaId: null };
    expect(isolarPorEmpresa(seed, joao)).toHaveLength(seed.length);
    expect(podeVerEmpresa(joao, 'emp-horizonte')).toBe(true);
    const vitta = filtrarChamados(seed, { ...FILTROS_VAZIOS, empresaId: 'emp-vitta' });
    expect(vitta.length).toBe(chamadosDaEmpresa(seed, 'emp-vitta').length);
    expect(vitta.every((c) => empresaDeChamado(c) === 'emp-vitta')).toBe(true);
  });

  it('chamado antigo sem empresaId cai na empresa do solicitante', () => {
    const antigo = { ...seed.find((c) => c.solicitante === 'Anderson Silva')!, empresaId: null };
    expect(empresaDeChamado(antigo)).toBe('emp-horizonte');
  });

  it('cadastros (ativos/contratos) filtram pela mesma regra', () => {
    const ativos = [
      { id: 'a1', responsavel: 'Fernanda Rocha', empresaId: null },
      { id: 'a2', responsavel: 'Anderson Silva', empresaId: null },
      { id: 'a3', responsavel: 'Alguém', empresaId: 'emp-vitta' },
    ];
    expect(cadastrosDaEmpresa(ativos, 'emp-vetor').map((a) => a.id)).toEqual(['a1']);
    expect(cadastrosDaEmpresa(ativos, 'todas')).toHaveLength(3);
  });

  it('resumo por empresa soma o total e conta ativos/vencidos', () => {
    const resumo = resumoEmpresas(EMPRESAS_PADRAO, seed, agora);
    expect(resumo.reduce((s, r) => s + r.total, 0)).toBe(seed.length);
    for (const r of resumo) {
      expect(r.ativos).toBeLessThanOrEqual(r.total);
      expect(r.slaVencidos).toBeLessThanOrEqual(r.ativos);
    }
  });

  it('validação de empresa: nome obrigatório e sem duplicar', () => {
    expect(validarEmpresa({ id: 'x', nome: ' ' }, EMPRESAS_PADRAO)).toMatch(/nome/);
    expect(validarEmpresa({ id: 'x', nome: 'Vetor Contabilidade' }, EMPRESAS_PADRAO)).toMatch(/Já existe/);
    expect(validarEmpresa({ id: 'emp-vetor', nome: 'Vetor Contabilidade' }, EMPRESAS_PADRAO)).toBeNull();
    expect(validarEmpresa({ id: 'x', nome: 'Nova Empresa' }, EMPRESAS_PADRAO)).toBeNull();
  });
});
