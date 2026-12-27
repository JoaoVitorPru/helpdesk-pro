// Regressões da rodada 2 de auditoria (10 varreduras, 23/12/2026).
import { describe, expect, it } from 'vitest';
import { buscarArtigosAproximado, medirQualidadeParecidos, preverVolume } from './assistente';
import { ARTIGOS } from './artigos';
import { montarBackup, validarBackup, idadeBackupDias } from './backup';
import { idDoRotulo, validarFormulario, camposPreenchidos, SERVICOS_PADRAO } from './catalogo';
import { tipoAprovacaoDoServico } from './aprovacoes';
import { chamadosParaCsv, rankingTecnicos } from './domain';
import { htmlParaTexto, montarEmailSaida } from './email';
import { chamadoTeste } from './fabricaTeste';
import { apagarDadosDoTitular, montarPacoteDados } from './lgpd';
import { carregarOperacao } from './operacao';
import { cargoEfetivo } from './permissoes';
import { jaAplicada, type Regra } from './regras';
import { caminhoDoAnexo, comTimeout, validarCamposServicoJson, validarTriagemJson } from './repositorioSupabase';
import { limparParteOperacao } from './validacao';
import { validarWebhook } from './webhooks';

const AGORA = new Date('2026-12-23T13:00:00.000Z');

describe('rodada 2 — adversarial/performance', () => {
  it("removerTags: '<a'×500k termina rápido (janela limitada)", () => {
    const inicio = performance.now();
    const texto = htmlParaTexto('<a'.repeat(500_000));
    expect(performance.now() - inicio).toBeLessThan(2000);
    expect(texto.length).toBeGreaterThan(0);
  });

  it('medirQualidadeParecidos com 400 resolvidos não trava (amostra + TF-IDF único)', () => {
    const muitos = Array.from({ length: 400 }, (_, i) =>
      chamadoTeste({
        id: `c${i}`, codigo: `CH-${2000 + i}`, status: 'resolvido',
        titulo: `Impressora offline setor ${i % 7}`, descricao: 'impressora não imprime fila travada',
        resolvidoEm: AGORA.toISOString(),
      }));
    const inicio = performance.now();
    const r = medirQualidadeParecidos(muitos);
    expect(performance.now() - inicio).toBeLessThan(2000);
    expect(r.avaliados).toBeGreaterThan(0);
    expect(r.avaliados).toBeLessThanOrEqual(120);
  });

  it("busca 'constructor' não derruba a central de ajuda", () => {
    expect(() => buscarArtigosAproximado(ARTIGOS, 'constructor')).not.toThrow();
    expect(() => buscarArtigosAproximado(ARTIGOS, '__proto__')).not.toThrow();
  });

  it("catálogo: campo 'Constructor' ganha id seguro e valores não quebram", () => {
    expect(idDoRotulo('Constructor')).toBe('constructor_campo');
    const servico = { ...SERVICOS_PADRAO[0], campos: [{ id: 'constructor', rotulo: 'Constructor', tipo: 'texto' as const, obrigatorio: true }] };
    expect(() => validarFormulario(servico, {})).not.toThrow();
    expect(validarFormulario(servico, {})).toEqual({ constructor: 'Preencha “Constructor”.' });
    expect(camposPreenchidos(servico, {})).toEqual([]);
  });

  it("serviço id 'constructor' sem aprovação não retorna função do protótipo", () => {
    expect(tipoAprovacaoDoServico({ id: 'constructor' })).toBeNull();
  });

  it('webhook recusa destinos internos e backup valida na restauração', () => {
    for (const url of [
      'https://localhost./x', 'https://sub.localhost/x', 'https://metadata.google.internal/x',
      'https://instance-data/x', 'https://127.0.0.1.nip.io/x', 'https://exemplo.com:22/x',
      'javascript:alert(1)', 'https://169.254.169.254/latest/meta-data/',
    ]) expect(validarWebhook({ nome: 'Teste', url, eventos: ['chamado.criado'] }), url).not.toBeNull();
    expect(limparParteOperacao('webhooks', [
      { id: 'w1', nome: 'Mau', url: 'javascript:alert(1)', ativo: true, eventos: ['chamado.criado'] },
    ]).ok).toBe(false);
  });

  it('e-mail de saída sem CRLF em cabeçalho', () => {
    const s = montarEmailSaida(
      { codigo: 'CH-1', titulo: 'oi\r\nBcc: vitima@x.y', solicitante: 'Ana', emailRemetente: 'a@b.c\r\nBcc: vitima@x.y' },
      'texto', 'Técnico',
    );
    expect(s.para).not.toMatch(/[\r\n]/);
    expect(s.assunto).not.toMatch(/[\r\n]/);
  });
});

describe('rodada 2 — schema do backup espelha domínio', () => {
  it('faixas: slaHoras, horasMes, minutos, regras.horas, politica.dias', () => {
    const servico = { id: 's1', nome: 'X', descricao: 'Y', categoria: 'Windows', prioridade: 'media', slaHoras: 10000, icone: 'x', ativo: true, campos: [] };
    expect(limparParteOperacao('servicos', [servico]).ok).toBe(false);
    expect(limparParteOperacao('servicos', [{ ...servico, slaHoras: 24 }]).ok).toBe(true);
    expect(limparParteOperacao('contratos', [{ id: 'c1', cliente: 'X', horasMes: 1e308 }]).ok).toBe(false);
    expect(limparParteOperacao('apontamentos', [
      { id: 'a1', chamadoCodigo: 'CH-1', departamento: 'TI', minutos: 9e15, tecnico: 'Ana', em: AGORA.toISOString(), descricao: 'x' },
    ]).ok).toBe(false);
    expect(limparParteOperacao('politica', {
      modo: 'comercial',
      expediente: { dias: [], inicio: 480, fim: 1080, feriados: [] },
    }).ok).toBe(false);
    expect(limparParteOperacao('politica', {
      modo: 'comercial',
      expediente: { dias: [1, 1, 2], inicio: 480, fim: 1080, feriados: [] },
    }).ok).toBe(false);
  });

  it('etapas vazias, campo duplicado, auditoria/cargo fora do enum recusam', () => {
    expect(limparParteOperacao('aprovacoes', [
      { chamadoCodigo: 'CH-1', tipo: 'compra', etapas: [], criadaEm: AGORA.toISOString(), origem: 'catálogo' },
    ]).ok).toBe(false);
    expect(limparParteOperacao('auditoria', [
      { id: 'a1', em: AGORA.toISOString(), ator: 'Ana', papel: 'tecnico', acao: 'constructor', alvo: 'x', detalhe: '' },
    ]).ok).toBe(false);
    expect(limparParteOperacao('cargos', [
      { id: 'solicitante', nome: 'S', descricao: '', papel: 'solicitante', permissoes: ['backup.gerenciar'] },
    ]).ok).toBe(false);
  });

  it('checksum detecta adulteração e idade é calculada', () => {
    const pacote = montarBackup([chamadoTeste()], carregarOperacao('demo', AGORA), 'Ana', 'demo', '7.2.0', AGORA);
    expect(validarBackup(JSON.parse(JSON.stringify(pacote))).ok).toBe(true);
    const adulterado = JSON.parse(JSON.stringify(pacote)) as { chamados: { titulo: string }[] };
    adulterado.chamados[0]!.titulo = 'título trocado';
    expect(validarBackup(adulterado).ok).toBe(false);
    expect(idadeBackupDias('2026-12-13T13:00:00.000Z', AGORA)).toBe(10);
  });
});

describe('rodada 2 — cargo, automação forjável, LGPD', () => {
  it('cargo do servidor vence atribuição local; desconhecido vira auditor', () => {
    const atribuicoes = [{ nome: 'Ana', usuarioId: 'u1', cargoId: 'admin' as const }];
    expect(cargoEfetivo({ id: 'u1', nome: 'Ana', papel: 'tecnico', cargo: 'atendente' }, atribuicoes)).toBe('atendente');
    expect(cargoEfetivo(
      { id: 'u2', nome: 'Bia', papel: 'tecnico', cargo: 'inventado' as never }, [],
    )).toBe('auditor');
    expect(cargoEfetivo({ id: 'u3', nome: 'Caio', papel: 'tecnico' }, [])).toBe('tecnico');
  });

  it("marcador [regra:] forjado fora de evento de automação não conta", () => {
    const regra = { id: 'r1', nome: 'Regra X' } as Regra;
    const forjado = chamadoTeste({ historico: [{ id: 'h1', descricao: 'oi [regra:r1]', criadoEm: AGORA.toISOString() }] });
    const legitimo = chamadoTeste({ historico: [{ id: 'h1', descricao: 'Automação “Regra X” [regra:r1]: feito', criadoEm: AGORA.toISOString() }] });
    expect(jaAplicada(forjado, regra)).toBe(false);
    expect(jaAplicada(legitimo, regra)).toBe(true);
  });

  it('LGPD por id, sem mutilar substring, limpa tecnicoId e resíduos', () => {
    const chamados = [
      chamadoTeste({ codigo: 'CH-1', solicitante: 'Ana', solicitanteId: 'u1' }),
      chamadoTeste({ codigo: 'CH-2', solicitante: 'Anabela', solicitanteId: 'u2', tecnico: 'Ana', tecnicoId: 'u1',
        historico: [{ id: 'h1', descricao: 'Anabela e Ana conversaram', criadoEm: AGORA.toISOString() }] }),
    ];
    const r = apagarDadosDoTitular({ id: 'u1', nome: 'Ana' }, {
      chamados, ativos: [], auditoria: [],
      residuos: {
        caixa: [{ id: 'e1', nome: 'Ana', email: 'ana@x' }, { id: 'e2', nome: 'Anabela', email: 'b@x' }],
        plantoes: [{ id: 'p1', tecnico: 'Ana' }],
        equipes: [{ id: 'eq1', membros: ['Ana', 'Bia'] }],
        atribuicoesCargo: [{ nome: 'Ana', usuarioId: 'u1' }],
      },
    });
    expect(r.chamados.map((c) => c.codigo)).toEqual(['CH-2']);
    expect(r.chamados[0].tecnico).toBeNull();
    expect(r.chamados[0].tecnicoId).toBeNull();
    expect(r.chamados[0].historico[0].descricao).toBe('Anabela e Titular removido conversaram');
    expect(r.residuos.caixa?.map((x) => x.id)).toEqual(['e2']);
    expect(r.residuos.plantoes).toEqual([]);
    expect(r.residuos.equipes?.[0].membros).toEqual(['Bia']);
    const pacote = montarPacoteDados(
      { id: 'u1', nome: 'Ana', papel: 'solicitante', departamento: 'TI' },
      { chamados, ativos: [], auditoria: [], modo: 'demo', residuos: { plantoes: [{ id: 'p1', tecnico: 'Ana' }] } },
      AGORA,
    );
    expect(pacote.chamadosAbertos.map((c) => c.codigo)).toEqual(['CH-1']);
    expect(pacote.residuos.plantoes).toHaveLength(1);
  });
});

describe('rodada 2 — conta real e datas', () => {
  it('caminho de anexo só aceita uid/arquivo', () => {
    expect(caminhoDoAnexo('uid-1/foto.jpg')).toBe('uid-1/foto.jpg');
    for (const mau of ['../../outro/foto.png', '/etc/passwd', 'javascript:alert(1)', 'blob:x', 'uid/../outro/foto.png'])
      expect(caminhoDoAnexo(mau), mau).toBeNull();
  });

  it('jsonb validado no mapear', () => {
    expect(validarCamposServicoJson([{ rotulo: 'A', valor: 'B' }, { rotulo: 1 }, 'x'])).toEqual([{ rotulo: 'A', valor: 'B' }]);
    expect(validarCamposServicoJson('constructor')).toEqual([]);
    expect(validarTriagemJson({ categoria: 'constructor' })).toBeNull();
    expect(validarTriagemJson({
      categoria: 'Windows', prioridade: 'alta', sentimento: 'neutro', urgencia: 'normal',
      motivos: ['x', 3], categoriaAceita: true, prioridadeAceita: false,
    })?.motivos).toEqual(['x']);
  });

  it('timeout vira erro tratável', async () => {
    await expect(comTimeout(new Promise(() => undefined), 10)).rejects.toThrow(/demorou/);
    await expect(comTimeout(Promise.resolve(42), 1000)).resolves.toBe(42);
  });

  it('previsão inclui hoje; ranking ignora futuro; CSV legível com empresa', () => {
    const hoje = chamadoTeste({ criadoEm: AGORA.toISOString() });
    const previsao = preverVolume([hoje], AGORA);
    expect(previsao.porDia[0].data).toBe('2026-12-23');
    const futuro = chamadoTeste({
      tecnico: 'Ana', status: 'resolvido',
      criadoEm: '2026-12-20T10:00:00.000Z', resolvidoEm: '2027-01-05T10:00:00.000Z',
    });
    expect(rankingTecnicos([futuro], 'tudo', AGORA)).toEqual([]);
    const csv = chamadosParaCsv([hoje], AGORA, () => 'Empresa Exemplo');
    expect(csv).toContain('Empresa Exemplo');
    expect(csv).toMatch(/\d{2}\/\d{2}\/\d{4}/);
    expect(csv).not.toContain(hoje.criadoEm);
  });
});
