import { describe, expect, it } from 'vitest';
import {
  ATRIBUICOES_CARGO_PADRAO,
  CARGOS_PADRAO,
  alternarPermissao,
  atribuirCargo,
  cargoEfetivo,
  permissaoBloqueadaNoServidor,
  pode,
  podeVerTela,
  resumoCargo,
  telasDoCargo,
} from './permissoes';
import { telasPermitidas } from './papeis';

describe('permissões por cargo', () => {
  it('administrador pode tudo, mesmo se a matriz for adulterada', () => {
    const adulterada = CARGOS_PADRAO.map((c) => (c.id === 'admin' ? { ...c, permissoes: [] } : c));
    expect(pode(adulterada, 'admin', 'backup.gerenciar')).toBe(true);
    expect(pode(adulterada, 'admin', 'cargos.editar')).toBe(true);
  });

  it('auditor é somente leitura: vê, mas não gerencia nem comenta', () => {
    expect(pode(CARGOS_PADRAO, 'auditor', 'dashboard.ver')).toBe(true);
    expect(pode(CARGOS_PADRAO, 'auditor', 'auditoria.ver')).toBe(true);
    expect(pode(CARGOS_PADRAO, 'auditor', 'chamados.gerenciar')).toBe(false);
    expect(pode(CARGOS_PADRAO, 'auditor', 'chamados.comentar')).toBe(false);
    expect(pode(CARGOS_PADRAO, 'auditor', 'chamados.abrir')).toBe(false);
    expect(resumoCargo(CARGOS_PADRAO.find((c) => c.id === 'auditor')!)).toBe('Somente leitura');
  });

  it('atendente atende, mas não configura nem decide aprovação', () => {
    expect(pode(CARGOS_PADRAO, 'atendente', 'chat.atender')).toBe(true);
    expect(pode(CARGOS_PADRAO, 'atendente', 'automacao.gerenciar')).toBe(false);
    expect(pode(CARGOS_PADRAO, 'atendente', 'aprovacoes.decidir')).toBe(false);
    expect(pode(CARGOS_PADRAO, 'atendente', 'backup.gerenciar')).toBe(false);
  });

  it('sênior decide e gerencia ITIL, mas não edita cargos nem restaura backup', () => {
    expect(pode(CARGOS_PADRAO, 'tecnico_senior', 'itil.gerenciar')).toBe(true);
    expect(pode(CARGOS_PADRAO, 'tecnico_senior', 'cargos.editar')).toBe(false);
    expect(pode(CARGOS_PADRAO, 'tecnico_senior', 'backup.gerenciar')).toBe(false);
  });

  it('cargo efetivo: atribuição editável manda sobre a sessão e o papel', () => {
    expect(cargoEfetivo({ nome: 'Alex Ribeiro', papel: 'tecnico' }, ATRIBUICOES_CARGO_PADRAO)).toBe('admin');
    expect(cargoEfetivo({ nome: 'Clara Auditora', papel: 'tecnico', cargo: 'auditor' }, [])).toBe('auditor');
    expect(cargoEfetivo({ nome: 'Pessoa Nova', papel: 'tecnico' }, [])).toBe('tecnico');
    expect(cargoEfetivo({ nome: 'Pessoa Nova', papel: 'solicitante' }, [])).toBe('solicitante');
    const trocado = atribuirCargo(ATRIBUICOES_CARGO_PADRAO, 'Beatriz Santos', 'tecnico_senior');
    expect(cargoEfetivo({ nome: 'Beatriz Santos', papel: 'tecnico' }, trocado)).toBe('tecnico_senior');
  });

  it('alternar permissão muda a matriz, menos a do administrador', () => {
    const sem = alternarPermissao(CARGOS_PADRAO, 'atendente', 'chat.atender');
    expect(pode(sem, 'atendente', 'chat.atender')).toBe(false);
    const com = alternarPermissao(sem, 'atendente', 'chat.atender');
    expect(pode(com, 'atendente', 'chat.atender')).toBe(true);
    expect(alternarPermissao(CARGOS_PADRAO, 'admin', 'backup.gerenciar')).toBe(CARGOS_PADRAO);
  });

  it('telas do cargo recortam a navegação de verdade', () => {
    const telasTecnico = telasPermitidas('tecnico');
    const doAuditor = telasDoCargo(CARGOS_PADRAO, 'auditor', telasTecnico);
    expect(doAuditor).toContain('dashboard');
    expect(doAuditor).toContain('auditoria');
    expect(doAuditor).not.toContain('novo');
    expect(doAuditor).not.toContain('chat');
    expect(doAuditor).not.toContain('backup');
    expect(podeVerTela(CARGOS_PADRAO, 'auditor', 'itil')).toBe(true);
    expect(podeVerTela(CARGOS_PADRAO, 'atendente', 'automacao')).toBe(false);
    expect(podeVerTela(CARGOS_PADRAO, 'solicitante', 'conhecimento')).toBe(true);
    // Casas novas de configuração seguem a permissão própria de cada uma.
    expect(podeVerTela(CARGOS_PADRAO, 'admin', 'campos')).toBe(true);
    expect(podeVerTela(CARGOS_PADRAO, 'tecnico', 'campos')).toBe(false);
    expect(podeVerTela(CARGOS_PADRAO, 'tecnico_senior', 'retencao')).toBe(true);
    expect(podeVerTela(CARGOS_PADRAO, 'auditor', 'assistente')).toBe(false);
  });
});

describe('permissaoBloqueadaNoServidor (matriz × RLS fixa)', () => {
  it('cargos.editar só o administrador tem no servidor', () => {
    expect(permissaoBloqueadaNoServidor('tecnico_senior', 'cargos.editar')).toMatch(/administrador/);
    expect(permissaoBloqueadaNoServidor('admin', 'cargos.editar')).toBeNull();
  });

  it('auditor não escreve e atendente não gerencia e-mail no servidor', () => {
    expect(permissaoBloqueadaNoServidor('auditor', 'chamados.gerenciar')).toMatch(/somente leitura/);
    expect(permissaoBloqueadaNoServidor('auditor', 'dashboard.ver')).toBeNull();
    expect(permissaoBloqueadaNoServidor('atendente', 'email.gerenciar')).toMatch(/caixa de e-mail/);
    expect(permissaoBloqueadaNoServidor('tecnico', 'email.gerenciar')).toBeNull();
  });

  it('solicitante só abre/comenta; o resto a matriz decide', () => {
    expect(permissaoBloqueadaNoServidor('solicitante', 'dashboard.ver')).toMatch(/Solicitante/);
    expect(permissaoBloqueadaNoServidor('solicitante', 'chamados.abrir')).toBeNull();
    expect(permissaoBloqueadaNoServidor('tecnico', 'ativos.gerenciar')).toBeNull();
    expect(permissaoBloqueadaNoServidor('atendente', 'ativos.gerenciar')).toBeNull();
  });
});
