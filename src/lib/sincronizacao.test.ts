// Sincronização v8.6: mapeadores banco→app, mescla local×remoto e a
// tradução da chave sem-empresa. O envio em si é exercitado contra o
// Postgres real na validação das migrações (RLS); aqui fica a regra pura.
import { describe, expect, it } from 'vitest';
import { DADOS_ONDA3_VAZIO, type DadosOnda3 } from './onda3';
import { dadosOnda4Padrao } from './onda4';
import { DADOS_ONDA5_PADRAO } from './onda5';
import {
  artigoDaLinha,
  avaliacaoDaLinha,
  conversaDaLinha,
  ehUuid,
  empresaDoBanco,
  empresaParaBanco,
  juntarBuscas,
  linhaDoArtigo,
  mesclarConversas,
  mesclarOnda3,
  mesclarOnda4,
  mesclarOnda5,
  servicoDaLinha,
  tarefaDaLinha,
} from './sincronizacao';

const CH = '11111111-2222-3333-4444-555555555555';

describe('mapeadores do banco', () => {
  it('artigo governado ida e volta, empresa vira não-público', () => {
    const a = artigoDaLinha({
      id: CH, titulo: 'Wi-Fi caindo', categoria: 'Rede', conteudo: 'passo a passo',
      palavras_chave: ['wifi'], dono: 'Marina', validade_em: '2027-06-01',
      estado: 'rascunho', empresa_id: 'emp-a', origem_chamado_codigo: 'CH-1',
      atualizado_em: '2026-12-24T10:00:00Z',
    });
    expect(a).toMatchObject({ estado: 'rascunho', empresaId: 'emp-a', validadeEm: '2027-06-01' });
    const linha = linhaDoArtigo(a!);
    expect(linha.publico).toBe(false);
    expect(linha.empresa_id).toBe('emp-a');
    expect(artigoDaLinha({ id: 1 })).toBeNull();
  });

  it('avaliação traz código/empresa do chamado e sentimento do comentário', () => {
    const av = avaliacaoDaLinha({
      chamado_id: CH, nps: 4, ces: 2, comentario: 'Demorou demais, um absurdo, ninguém resolveu!!',
      criado_em: '2026-12-24T10:00:00Z', chamados: { codigo: 'CH-1049', empresa_id: 'emp-a' },
    });
    expect(av).toMatchObject({ codigo: 'CH-1049', empresaId: 'emp-a', nps: 4, sentimento: 'negativo' });
  });

  it('tarefa, serviço e conversa validam enums e ids', () => {
    expect(tarefaDaLinha({ id: 'loop-1', chamado_id: CH, estado: 'aberta', chamados: { codigo: 'CH-1' } })?.codigo).toBe('CH-1');
    expect(servicoDaLinha({ id: 'svc-1', nome: 'E-mail', estado: 'quebrado' })?.estado).toBe('operando');
    const c = conversaDaLinha(
      { id: 'cv-1', visitante: 'Ana', origem: 'portal', estado: 'aguardando', criada_em: '', atualizada_em: '' },
      [],
    );
    expect(c?.origem).toBe('portal');
    expect(ehUuid(CH)).toBe(true);
    expect(ehUuid('kb-wifi')).toBe(false);
  });

  it('buscas juntam caixa/acento somando vezes', () => {
    const juntas = juntarBuscas([
      { termo: 'Wi-Fi não conecta', origem: 'publica', vezes: 2, ultimaEm: '2026-12-24T10:00:00Z' },
      { termo: 'wi-fi nao conecta', origem: 'publica', vezes: 3, ultimaEm: '2026-12-24T11:00:00Z' },
      { termo: 'wi-fi nao conecta', origem: 'interna', vezes: 1, ultimaEm: '2026-12-24T11:00:00Z' },
    ]);
    expect(juntas).toHaveLength(2);
    expect(juntas[0].vezes).toBe(5);
  });

  it('sem-empresa ⇄ chave vazia no banco', () => {
    expect(empresaParaBanco('sem-empresa')).toBe('');
    expect(empresaDoBanco('')).toBe('sem-empresa');
    expect(empresaParaBanco('emp-a')).toBe('emp-a');
  });
});

describe('mescla local × remoto', () => {
  const local3: DadosOnda3 = {
    ...DADOS_ONDA3_VAZIO,
    buscasSemResultado: [{ termo: 'toner', origem: 'interna', vezes: 2, ultimaEm: '2026-12-24T10:00:00Z' }],
    avaliacoes: [{
      chamadoId: CH, codigo: 'CH-1', nps: 9, ces: 5, comentario: '', sentimento: 'neutro',
      em: '2026-12-24T10:00:00Z', empresaId: '',
    }],
  };

  it('técnico: banco vazio + local com dado = primeira migração (enviar)', () => {
    const m = mesclarOnda3(local3, { artigos: [], buscasSemResultado: [], avaliacoes: [], tarefasLoop: [] }, 'tecnico');
    expect(m.enviar).toBe(true);
    expect(m.dados.buscasSemResultado).toHaveLength(1);
  });

  it('técnico: banco com dado manda nas coleções da equipe', () => {
    const m = mesclarOnda3(local3, {
      artigos: [], tarefasLoop: [],
      buscasSemResultado: [{ termo: 'vpn', origem: 'interna', vezes: 7, ultimaEm: '2026-12-24T12:00:00Z' }],
      avaliacoes: [],
    }, 'tecnico');
    expect(m.dados.buscasSemResultado[0].termo).toBe('vpn');
    // Avaliação local que o banco não tem não some da tela do técnico.
    expect(m.dados.avaliacoes).toHaveLength(1);
  });

  it('solicitante: avaliação local sobe, artigos/buscas locais ficam', () => {
    const m = mesclarOnda3(local3, { avaliacoes: [], tarefasLoop: [] }, 'solicitante');
    expect(m.enviar).toBe(true);
    expect(m.dados.buscasSemResultado).toHaveLength(1);
  });

  it('onda4 solicitante: status remoto substitui, CMDB local fica', () => {
    const local = dadosOnda4Padrao(new Date('2026-12-24T10:00:00Z'));
    const m = mesclarOnda4(local, {
      servicos: [{ id: 'svc-9', nome: 'Portal', descricao: '', estado: 'fora', empresaId: null, atualizadoEm: '', atualizadoPor: 'TI' }],
      incidentes: [], historico: [],
    }, 'solicitante');
    expect(m.dados.servicos).toHaveLength(1);
    expect(m.enviar).toBe(false);
  });

  it('onda4 técnico: serviços padrão locais sobem na primeira vez', () => {
    const local = dadosOnda4Padrao(new Date('2026-12-24T10:00:00Z'));
    const m = mesclarOnda4(local, {
      servicos: [], incidentes: [], historico: [], itensCmdb: [], relacionamentos: [],
      vinculosCmdb: [], ordens: [], solicitantes: [],
    }, 'tecnico');
    expect(m.enviar).toBe(true);
    expect(m.dados.servicos.length).toBeGreaterThan(0);
  });

  it('onda5: retenção local mexida sobe se o banco só tem o padrão semeado', () => {
    const local = { ...DADOS_ONDA5_PADRAO, retencao: { ativa: true, meses: 12, acao: 'arquivar' as const } };
    const m = mesclarOnda5(local, {
      assistenteDesligadoEm: [],
      retencao: { ativa: false, meses: 24, acao: 'anonimizar' },
      retencaoTocada: false,
    }, 'tecnico');
    expect(m.enviar).toBe(true);
    expect(m.dados.retencao.meses).toBe(12);
    const m2 = mesclarOnda5(local, {
      assistenteDesligadoEm: ['sem-empresa'],
      retencao: { ativa: false, meses: 24, acao: 'anonimizar' },
      retencaoTocada: true,
    }, 'tecnico');
    expect(m2.dados.retencao.meses).toBe(24);
    expect(m2.dados.assistenteDesligadoEm).toEqual(['sem-empresa']);
  });

  it('conversas: remoto manda, local nova fica e sobe, simulada não', () => {
    const base = {
      visitante: 'Ana', origem: 'portal' as const, estado: 'aguardando' as const, tecnico: null,
      mensagens: [], criadaEm: '', atualizadaEm: '',
    };
    const m = mesclarConversas(
      [{ ...base, id: 'cv-local' }, { ...base, id: 'cv-sim', origem: 'simulada' as const }],
      [{ ...base, id: 'cv-remota' }],
    );
    expect(m.dados.map((c) => c.id)).toEqual(['cv-remota', 'cv-local']);
    expect(m.enviar).toBe(true);
  });
});
