import { describe, expect, it } from 'vitest';
import { chamadoTeste, comentarioTeste } from './fabricaTeste';
import {
  DADOS_ONDA5_PADRAO,
  PASSOS_TECNICO,
  EQUIPES_ESM,
  SERVICOS_ESM,
  alternarAssistente,
  aplicarRetencaoEm,
  assistenteLigado,
  atualizarOnboarding,
  correlacionarChamados,
  estadoOnboarding,
  mascararPii,
  passosVisiveis,
  previaRetencao,
  servicosDaArea,
  semelhanca,
} from './onda5';
import { codigoTotpValido, limparCodigoTotp, precisaDesafioMfa, traduzirErroMfa } from './mfa';
import { montarPedido } from './catalogo';
import { equipeDoChamado } from './equipes';

const AGORA = new Date('2026-12-24T12:00:00.000Z');
const haDias = (d: number) => new Date(AGORA.getTime() - d * 86_400_000).toISOString();

describe('mascaramento de PII do assistente', () => {
  it('mascara CPF, CNPJ, e-mail e telefone formatados', () => {
    const r = mascararPii(
      'Meu CPF é 123.456.789-09, CNPJ 12.345.678/0001-90, e-mail ana.souza@empresa.com.br e celular (47) 99780-4907.',
    );
    expect(r.texto).not.toContain('123.456.789-09');
    expect(r.texto).not.toContain('12.345.678/0001-90');
    expect(r.texto).not.toContain('ana.souza@empresa.com.br');
    expect(r.texto).not.toContain('99780-4907');
    expect(r.tipos).toEqual(expect.arrayContaining(['cpf', 'cnpj', 'email', 'telefone']));
  });

  it('mascara 11 dígitos colados e número longo tipo cartão, mas não código de chamado', () => {
    expect(mascararPii('documento 12345678909').texto).toContain('[número mascarado]');
    expect(mascararPii('protocolo 123456789012345').texto).toContain('[cartão mascarado]'); // 15 dígitos colados = cartão (onda 3)
    expect(mascararPii('chamado CH-1042 vencido').texto).toBe('chamado CH-1042 vencido');
  });

  it('telefone com +55 e fixo também mascaram', () => {
    expect(mascararPii('liga +55 47 99780-4907').texto).not.toContain('99780');
    expect(mascararPii('ramal (47) 3433-2211').texto).not.toContain('3433-2211');
  });
});

describe('governança do assistente por empresa', () => {
  it('liga/desliga por empresa e para chamados sem empresa', () => {
    let d = DADOS_ONDA5_PADRAO;
    expect(assistenteLigado(d, 'emp-1')).toBe(true);
    d = alternarAssistente(d, 'emp-1');
    expect(assistenteLigado(d, 'emp-1')).toBe(false);
    expect(assistenteLigado(d, 'emp-2')).toBe(true);
    expect(assistenteLigado(d, null)).toBe(true);
    d = alternarAssistente(d, null);
    expect(assistenteLigado(d, null)).toBe(false);
    d = alternarAssistente(d, 'emp-1');
    expect(assistenteLigado(d, 'emp-1')).toBe(true);
  });
});

describe('correlação explicável', () => {
  const wifi1 = chamadoTeste({
    id: 'w1', codigo: 'CH-1', titulo: 'Wi-Fi caindo na sala de reuniões',
    descricao: 'A rede sem fio cai toda hora na sala de reuniões do segundo andar.',
    categoria: 'Rede', departamento: 'Comercial', criadoEm: haDias(1),
  });
  const wifi2 = chamadoTeste({
    id: 'w2', codigo: 'CH-2', titulo: 'Rede sem fio instável na sala de reuniões',
    descricao: 'Wi-Fi da sala de reuniões cai e volta, atrapalhando a reunião.',
    categoria: 'Rede', departamento: 'Comercial', criadoEm: haDias(0.5),
  });
  const outro = chamadoTeste({
    id: 'x1', codigo: 'CH-3', titulo: 'Mouse sem fio parou',
    descricao: 'Troquei a pilha do mouse e continua sem responder.',
    categoria: 'Hardware', departamento: 'Financeiro', criadoEm: haDias(1),
  });

  it('agrupa parecidos recentes com motivos visíveis', () => {
    const grupos = correlacionarChamados([wifi1, wifi2, outro], AGORA);
    expect(grupos).toHaveLength(1);
    expect(grupos[0].chamados.map((c) => c.codigo)).toEqual(['CH-1', 'CH-2']);
    expect(grupos[0].motivos.join(' ')).toMatch(/palavras em comum/);
    expect(grupos[0].motivos.join(' ')).toMatch(/mesma categoria/);
    expect(grupos[0].tituloSugerido).toMatch(/causa comum/);
  });

  it('mesma categoria sozinha não vira correlação; antigo e fechado ficam fora', () => {
    const a = chamadoTeste({ id: 'a', titulo: 'Impressora atolando', descricao: 'Papel preso na bandeja.', categoria: 'Impressora', criadoEm: haDias(1) });
    const b = chamadoTeste({ id: 'b', titulo: 'Toner acabou', descricao: 'Trocar o cartucho preto.', categoria: 'Impressora', criadoEm: haDias(1) });
    expect(correlacionarChamados([a, b], AGORA)).toEqual([]);
    const velho = { ...wifi2, id: 'w9', criadoEm: haDias(30) };
    expect(correlacionarChamados([wifi1, velho], AGORA)).toEqual([]);
    const fechado = { ...wifi2, id: 'w8', status: 'fechado' as const };
    expect(correlacionarChamados([wifi1, fechado], AGORA)).toEqual([]);
  });

  it('recusado não volta a ser sugerido', () => {
    const [grupo] = correlacionarChamados([wifi1, wifi2], AGORA);
    expect(correlacionarChamados([wifi1, wifi2], AGORA, [grupo.assinatura])).toEqual([]);
  });

  it('semelhança explica equipamento e empresa', () => {
    const s = semelhanca(
      chamadoTeste({ ativoId: 'at-1', empresaId: 'emp-1' }),
      chamadoTeste({ ativoId: 'at-1', empresaId: 'emp-1' }),
    );
    expect(s.motivos).toContain('mesmo equipamento vinculado');
    expect(s.motivos).toContain('mesma empresa');
  });
});

describe('ESM além de TI', () => {
  it('serviços de RH/Facilities/Financeiro têm área e fila próprias', () => {
    for (const area of ['RH', 'Facilities', 'Financeiro'] as const) {
      const lista = servicosDaArea(SERVICOS_ESM, area);
      expect(lista.length).toBeGreaterThanOrEqual(2);
      expect(lista.every((s) => s.equipeId && EQUIPES_ESM.some((e) => e.id === s.equipeId))).toBe(true);
    }
  });

  it('pedido do catálogo carrega área/fila e cai na fila da área', () => {
    const ferias = SERVICOS_ESM.find((s) => s.id === 'sv-rh-ferias')!;
    const pedido = montarPedido(ferias, { tipo: 'Programar férias' });
    expect(pedido.area).toBe('RH');
    expect(pedido.equipeId).toBe('eq-rh');
    const chamado = chamadoTeste({ id: 'esm1', categoria: 'Outro' });
    const equipe = equipeDoChamado(chamado, EQUIPES_ESM, [
      { chamadoId: 'esm1', equipeId: 'eq-rh', historico: [] },
    ]);
    expect(equipe?.nome).toBe('Recursos Humanos');
  });
});

describe('retenção LGPD', () => {
  const fechadoAntigo = chamadoTeste({
    id: 'r1', codigo: 'CH-10', status: 'fechado', solicitante: 'Ana Souza',
    descricao: 'Meu CPF 123.456.789-09 e e-mail ana@empresa.com.br',
    resolvidoEm: '2024-01-10T10:00:00.000Z', atualizadoEm: '2024-01-10T10:00:00.000Z',
    comentarios: [comentarioTeste({ autor: 'Ana Souza', texto: 'liga (47) 99780-4907' })],
  });
  const fechadoRecente = chamadoTeste({
    id: 'r2', codigo: 'CH-11', status: 'fechado',
    resolvidoEm: haDias(10), atualizadoEm: haDias(10),
  });
  const abertoAntigo = chamadoTeste({
    id: 'r3', codigo: 'CH-12', status: 'aberto',
    resolvidoEm: null, atualizadoEm: '2024-01-10T10:00:00.000Z',
  });
  const config = { ativa: true, meses: 24, acao: 'anonimizar' as const };

  it('prévia só pega fechado antigo, e só com a política ativa', () => {
    expect(previaRetencao([fechadoAntigo, fechadoRecente, abertoAntigo], config, AGORA).map((c) => c.codigo)).toEqual(['CH-10']);
    expect(previaRetencao([fechadoAntigo], { ...config, ativa: false }, AGORA)).toEqual([]);
  });

  it('anonimizar troca quem pediu, mascara PII e mantém código/categoria', () => {
    const r = aplicarRetencaoEm(fechadoAntigo, 'anonimizar', AGORA);
    expect(r.solicitante).toBe('Solicitante anonimizado');
    expect(r.descricao).not.toContain('123.456.789-09');
    expect(r.descricao).not.toContain('ana@empresa.com.br');
    expect(r.comentarios[0].autor).toBe('Solicitante anonimizado');
    expect(r.comentarios[0].texto).not.toContain('99780-4907');
    expect(r.codigo).toBe('CH-10');
    expect(r.tags).toContain('anonimizado-retencao');
    expect(r.historico.at(-1)?.descricao).toMatch(/retenção/);
    // Já anonimizado não volta para a prévia.
    expect(previaRetencao([r], config, AGORA)).toEqual([]);
  });

  it('arquivar só marca, sem apagar conteúdo', () => {
    const r = aplicarRetencaoEm(fechadoAntigo, 'arquivar', AGORA);
    expect(r.tags).toContain('arquivado-retencao');
    expect(r.solicitante).toBe('Ana Souza');
    expect(previaRetencao([r], { ...config, acao: 'arquivar' }, AGORA)).toEqual([]);
  });
});

describe('onboarding guiado', () => {
  it('estado por pessoa+papel, dispensável e com progresso', () => {
    let d = DADOS_ONDA5_PADRAO;
    expect(estadoOnboarding(d, 'solicitante', 'Ana')).toEqual({ dispensado: false, concluidos: [] });
    d = atualizarOnboarding(d, 'solicitante', 'Ana', { concluidos: ['sol-abrir'] });
    expect(estadoOnboarding(d, 'solicitante', 'Ana').concluidos).toEqual(['sol-abrir']);
    expect(estadoOnboarding(d, 'tecnico', 'Ana').concluidos).toEqual([]);
    d = atualizarOnboarding(d, 'solicitante', 'Ana', { dispensado: true });
    expect(estadoOnboarding(d, 'solicitante', 'Ana').dispensado).toBe(true);
  });

  it('passo da Entrada some para cargo sem email.gerenciar (não cai no Hoje marcando feito)', () => {
    const semEmail = passosVisiveis('tecnico', () => false).map((p) => p.id);
    expect(semEmail).not.toContain('tec-entrada');
    expect(semEmail).toContain('tec-fila');
    const comEmail = passosVisiveis('tecnico', (p) => p === 'email.gerenciar').map((p) => p.id);
    expect(comEmail).toContain('tec-entrada');
    expect(passosVisiveis('solicitante', () => false).length).toBeGreaterThan(0);
  });

  it('passo do Hoje não promete aprovações pendentes (não há essa seção lá)', () => {
    const hoje = PASSOS_TECNICO.find((p) => p.id === 'tec-hoje')!;
    expect(hoje.texto).not.toMatch(/aprovaç/i);
  });
});

describe('MFA TOTP (regras puras)', () => {
  it('código de 6 dígitos, com limpeza ao colar', () => {
    expect(codigoTotpValido('123456')).toBe(true);
    expect(codigoTotpValido('123 456')).toBe(true);
    expect(codigoTotpValido('12345')).toBe(false);
    expect(codigoTotpValido('abcdef')).toBe(false);
    expect(limparCodigoTotp(' 12-34-56 ')).toBe('123456');
  });

  it('desafio só quando a sessão pode subir de aal1 para aal2', () => {
    expect(precisaDesafioMfa('aal1', 'aal2')).toBe(true);
    expect(precisaDesafioMfa('aal2', 'aal2')).toBe(false);
    expect(precisaDesafioMfa('aal1', 'aal1')).toBe(false);
    expect(precisaDesafioMfa(null, null)).toBe(false);
  });

  it('erro do painel sem MFA vira explicação honesta', () => {
    expect(traduzirErroMfa('MFA is disabled for this project')).toMatch(/Authentication → MFA/);
    expect(traduzirErroMfa('Invalid TOTP code')).toMatch(/não confere/);
  });
});
