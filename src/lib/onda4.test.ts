import { describe, expect, it } from 'vitest';
import {
  afetadosPorQueda,
  agendaDoDia,
  analisarImportacao,
  avisoParaSolicitante,
  blocosDaRegra,
  chamadoDaLinha,
  criarOrdem,
  dadosOnda4Exemplo,
  dependenciasDe,
  historicoRecente,
  incidentesAtivos,
  lerCsv,
  lerRotaPublicaOnda4,
  mudarEstadoOrdem,
  mudarEstadoServico,
  pendenciasConclusao,
  resumoStatus,
  sincronizarOrdens,
  snippetWidget,
  validarIncidente,
  validarPreChat,
  validarRelacionamento,
  type ItemConfig,
  type Relacionamento,
} from './onda4';
import { REGRAS_PADRAO } from './regras';

const AGORA = new Date('2026-12-24T12:00:00');

describe('página de status', () => {
  const dados = dadosOnda4Exemplo(AGORA);

  it('resumo reflete o pior estado', () => {
    expect(resumoStatus(dados.servicos).estado).toBe('degradado');
    expect(resumoStatus(dados.servicos.map((s) => ({ ...s, estado: 'operando' as const }))).estado).toBe('operando');
    expect(resumoStatus([{ ...dados.servicos[0], estado: 'fora' }]).estado).toBe('fora');
  });

  it('mudar estado gera histórico; mesmo estado não gera', () => {
    const r = mudarEstadoServico(dados.servicos, 'svc-2', 'operando', 'Alex', 'switch trocado', AGORA);
    expect(r.servicos.find((s) => s.id === 'svc-2')?.estado).toBe('operando');
    expect(r.historico).toMatchObject({ de: 'degradado', para: 'operando', por: 'Alex' });
    expect(mudarEstadoServico(dados.servicos, 'svc-2', 'degradado', 'Alex', '', AGORA).historico).toBeNull();
  });

  it('incidente ativo vira aviso; resolvido sai; empresa recorta', () => {
    expect(incidentesAtivos(dados.incidentes)).toHaveLength(1);
    expect(avisoParaSolicitante(dados.incidentes, 'emp-vetor')?.titulo).toContain('Wi-Fi');
    const soOutra = dados.incidentes.map((i) => ({ ...i, empresaId: 'emp-outra' }));
    expect(avisoParaSolicitante(soOutra, 'emp-vetor')).toBeNull();
    expect(validarIncidente({ titulo: 'Wi-Fi instável', mensagem: 'Use o cabo de rede por enquanto.', vinculoCodigo: 'PB-101' })).toBeNull();
    expect(validarIncidente({ titulo: 'Wi', mensagem: 'curta', vinculoCodigo: 'XX-1' })).not.toBeNull();
  });

  it('histórico recente junta resolvidos e mudanças, mais novo primeiro', () => {
    const h = historicoRecente(dados.incidentes, dados.historico);
    expect(h[0].texto).toContain('Rede e Wi-Fi');
    expect(h.some((x) => x.texto.includes('Incidente resolvido'))).toBe(true);
  });
});

describe('widget embutível', () => {
  it('rotas públicas e snippet', () => {
    expect(lerRotaPublicaOnda4('#/status')).toBe('status');
    expect(lerRotaPublicaOnda4('#/widget')).toBe('widget');
    expect(lerRotaPublicaOnda4('#/ajuda')).toBeNull();
    expect(snippetWidget('https://exemplo.com/helpdesk/')).toBe(
      '<script src="https://exemplo.com/helpdesk/widget.js" data-helpdesk="https://exemplo.com/helpdesk" async></script>',
    );
  });
  it('pré-chat: nome obrigatório, e-mail válido se vier', () => {
    expect(validarPreChat('Ana', '')).toBeNull();
    expect(validarPreChat('A', '')).not.toBeNull();
    expect(validarPreChat('Ana', 'ana@')).not.toBeNull();
    expect(validarPreChat('Ana', 'ana@empresa.com.br')).toBeNull();
  });
});

describe('CMDB e impacto', () => {
  const dados = dadosOnda4Exemplo(AGORA);

  it('se cair o servidor, afeta banco, portal e e-mail (níveis)', () => {
    const afetados = afetadosPorQueda(dados.itensCmdb, dados.relacionamentos, 'cmdb-servidor');
    const nomes = afetados.map((a) => a.item.nome);
    expect(nomes).toContain('Banco de dados');
    expect(nomes).toContain('Portal de chamados');
    expect(nomes).toContain('E-mail corporativo');
    expect(afetados.find((a) => a.item.id === 'cmdb-portal')?.nivel).toBe(2);
    expect(afetados.find((a) => a.item.id === 'cmdb-banco')?.nivel).toBe(1);
  });

  it('conectado_a não propaga queda; dependências descem o grafo', () => {
    const itens: ItemConfig[] = [
      { id: 'a', nome: 'A', tipo: 'sistema', descricao: '', responsavel: '', criticidade: 'alta', empresaId: null, ativoId: null },
      { id: 'b', nome: 'B', tipo: 'sistema', descricao: '', responsavel: '', criticidade: 'alta', empresaId: null, ativoId: null },
    ];
    const rels: Relacionamento[] = [{ id: 'r1', deId: 'a', paraId: 'b', tipo: 'conectado_a' }];
    expect(afetadosPorQueda(itens, rels, 'b')).toHaveLength(0);
    expect(dependenciasDe(dados.itensCmdb, dados.relacionamentos, 'cmdb-portal').map((d) => d.item.id)).toEqual([
      'cmdb-banco',
      'cmdb-servidor',
    ]);
  });

  it('valida relacionamento: próprio, duplicado e ciclo', () => {
    expect(validarRelacionamento(dados.itensCmdb, dados.relacionamentos, { deId: 'cmdb-portal', paraId: 'cmdb-portal', tipo: 'depende_de' })).toContain('consigo');
    expect(validarRelacionamento(dados.itensCmdb, dados.relacionamentos, { deId: 'cmdb-portal', paraId: 'cmdb-banco', tipo: 'depende_de' })).toContain('já existe');
    expect(validarRelacionamento(dados.itensCmdb, dados.relacionamentos, { deId: 'cmdb-servidor', paraId: 'cmdb-portal', tipo: 'depende_de' })).toContain('ciclo');
    expect(validarRelacionamento(dados.itensCmdb, dados.relacionamentos, { deId: 'cmdb-wifi', paraId: 'cmdb-portal', tipo: 'conectado_a' })).toBeNull();
  });
});

describe('ordem de serviço em campo', () => {
  const ordem = criarOrdem([], {
    chamadoId: 'c1', chamadoCodigo: 'CH-1048', titulo: 'Trocar switch',
    tecnico: 'Rafael Almeida', local: '2º andar', agendadaPara: '2026-12-24T10:00:00',
  }, AGORA);

  it('nasce agendada com checklist padrão e código sequencial', () => {
    expect(ordem.codigo).toBe('OS-301');
    expect(ordem.checklist.length).toBeGreaterThan(0);
    expect(criarOrdem([ordem], { ...ordem, chamadoId: 'c2' }, AGORA).codigo).toBe('OS-302');
  });

  it('não conclui sem checklist e assinatura; conclui offline e sincroniza depois', () => {
    const emCampo = mudarEstadoOrdem(ordem, 'em_campo', AGORA, false);
    expect(emCampo.ok).toBe(true);
    if (!emCampo.ok) return;
    expect(emCampo.ordem.pendenteSincronia).toBe(true);
    const tentativa = mudarEstadoOrdem(emCampo.ordem, 'concluida', AGORA, false);
    expect(tentativa.ok).toBe(false);
    expect(pendenciasConclusao(emCampo.ordem).join(' ')).toContain('assinatura');
    const pronta = {
      ...emCampo.ordem,
      checklist: emCampo.ordem.checklist.map((c) => ({ ...c, feito: true })),
      assinatura: 'data:image/png;base64,abc',
      assinadoPor: 'Fernanda Rocha',
    };
    const concluida = mudarEstadoOrdem(pronta, 'concluida', AGORA, false);
    expect(concluida.ok).toBe(true);
    if (!concluida.ok) return;
    expect(concluida.ordem.pendenteSincronia).toBe(true);
    const sincronizadas = sincronizarOrdens([concluida.ordem], AGORA);
    expect(sincronizadas[0].pendenteSincronia).toBe(false);
    expect(sincronizadas[0].sincronizadaEm).not.toBeNull();
    expect(mudarEstadoOrdem(concluida.ordem, 'agendada', AGORA).ok).toBe(false);
  });

  it('agenda do dia recorta técnico e dia', () => {
    const dados = dadosOnda4Exemplo(AGORA);
    const dia = `${AGORA.getFullYear()}-${String(AGORA.getMonth() + 1).padStart(2, '0')}-${String(AGORA.getDate()).padStart(2, '0')}`;
    expect(agendaDoDia(dados.ordens, 'Rafael Almeida', dia)).toHaveLength(1);
    expect(agendaDoDia(dados.ordens, 'Beatriz Santos', dia)).toHaveLength(1);
    expect(agendaDoDia(dados.ordens, 'Rafael Almeida', '2026-01-01')).toHaveLength(0);
  });
});

describe('fluxo visual das regras', () => {
  it('regra vira blocos gatilho → condição → ação', () => {
    const regra = REGRAS_PADRAO.find((r) => r.id === 'rg-impressora')!;
    const blocos = blocosDaRegra(regra);
    expect(blocos[0].tipo).toBe('gatilho');
    expect(blocos.some((b) => b.tipo === 'condicao' && b.titulo.includes('Impressora'))).toBe(true);
    expect(blocos[blocos.length - 1]).toMatchObject({ tipo: 'acao' });
    expect(blocos[blocos.length - 1].titulo).toContain('Beatriz');
  });
  it('regra sem condição ganha bloco explicando', () => {
    const regra = REGRAS_PADRAO.find((r) => r.id === 'rg-sem-resposta')!;
    expect(blocosDaRegra(regra).some((b) => b.titulo === 'Sem condição extra')).toBe(true);
  });
});

describe('importação CSV', () => {
  it('lerCsv: aspas, separador ; e vírgula dentro de aspas', () => {
    expect(lerCsv('a;b\n"x;y";2')).toEqual([['a', 'b'], ['x;y', '2']]);
    expect(lerCsv('a,b\r\n1,"diz ""oi"""')).toEqual([['a', 'b'], ['1', 'diz "oi"']]);
  });

  it('chamados: prévia valida categoria/prioridade e marca duplicado', () => {
    const csv = [
      'titulo;descricao;categoria;prioridade;solicitante;departamento',
      'Wi-Fi não conecta;Sala 3;Rede;alta;Fernanda;Financeiro',
      'Wi-Fi não conecta;De novo;Rede;alta;Fernanda;Financeiro',
      'Problema X;desc;CategoriaQueNaoExiste;urgentissima;Ana;TI',
    ].join('\n');
    const a = analisarImportacao('chamados', csv);
    expect(a.erroGeral).toBeNull();
    expect(a.validas).toHaveLength(1);
    expect(a.linhas[1].duplicado).toBe(true);
    expect(a.linhas[2].erros.join(' ')).toContain('Categoria');
    expect(a.linhas[2].erros.join(' ')).toContain('Prioridade');
    expect(chamadoDaLinha(a.validas[0])).toMatchObject({ categoria: 'Rede', prioridade: 'alta' });
  });

  it('ativos: patrimônio duplicado contra cadastro e dentro do arquivo', () => {
    const csv = [
      'patrimonio;tipo;modelo;responsavel',
      'PAT-1;Notebook;Dell;Ana',
      'PAT-1;Notebook;Dell;Ana',
      'PAT-2;Geladeira;X;Ana',
    ].join('\n');
    const a = analisarImportacao('ativos', csv, {
      ativos: [{ id: 'x', patrimonio: 'PAT-9', tipo: 'Notebook', modelo: 'Dell', numeroSerie: '', responsavel: 'Ana', departamento: '', garantiaAte: '', situacao: 'em_uso', observacao: '' }],
    });
    expect(a.validas).toHaveLength(1);
    expect(a.linhas[1].duplicado).toBe(true);
    expect(a.linhas[2].erros.join(' ')).toContain('Tipo');
    const contraCadastro = analisarImportacao('ativos', 'patrimonio;tipo;modelo;responsavel\nPAT-9;Notebook;Dell;Ana', {
      ativos: [{ id: 'x', patrimonio: 'PAT-9', tipo: 'Notebook', modelo: 'Dell', numeroSerie: '', responsavel: 'Ana', departamento: '', garantiaAte: '', situacao: 'em_uso', observacao: '' }],
    });
    expect(contraCadastro.validas).toHaveLength(0);
  });

  it('solicitantes: e-mail duplicado/inválido; cabeçalho faltando é erro geral', () => {
    const a = analisarImportacao('solicitantes', 'nome;email\nAna;ana@empresa.com\nAna Dois;ana@empresa.com\nBob;bob@');
    expect(a.validas).toHaveLength(1);
    expect(a.linhas[1].duplicado).toBe(true);
    expect(a.linhas[2].erros.join(' ')).toContain('E-mail');
    expect(analisarImportacao('chamados', 'descricao\nx').erroGeral).toContain('titulo');
    expect(analisarImportacao('chamados', 'titulo').erroGeral).toContain('vazio');
  });
});
