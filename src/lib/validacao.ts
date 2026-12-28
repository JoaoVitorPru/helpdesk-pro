// Validação profunda de dados vindos de fora (backup restaurado, localStorage
// adulterado/corrompido). Schema por parte da operação + chamados: tipos de
// todos os campos conhecidos, enums, datas reais, contadores ≥ 0, ids únicos,
// tetos TOTAIS de strings/arrays (incl. aninhados), profundidade máxima e
// descarte de campos desconhecidos. A mesma validação roda ao ler o storage
// (operacao.valido) e ao restaurar backup — nada entra sem passar por aqui.

import { CATEGORIAS, PRIORIDADES, STATUS_LIST, dataCalendarioValida, dataIsoValida } from './domain';
import { textoDeCampo } from './texto';
import { validarWebhook } from './webhooks';
const validarWebhookImportado = (w: { nome: string; url: string; eventos: string[] }) =>
  validarWebhook(w as Parameters<typeof validarWebhook>[0]);

export const MAX_PROFUNDIDADE = 12;
export const MAX_NOS_TOTAL = 400_000;
export const MAX_STRING = 60_000;
export const MAX_ARRAY = 5_000;

type Spec =
  | 's' // string (teto MAX_STRING; dataURL de anexo tem teto próprio via 'url')
  | 'url'
  | 'urln' // dataURL ou null (assinatura da ordem de campo)
  | 'n' // número finito
  | 'n0' // número finito ≥ 0
  | 'ni' // inteiro ≥ 0
  | 'b'
  | 'd' // data ISO válida
  | 'dc' // AAAA-MM-DD real (aceita '' quando opcional tratado fora)
  | 'sn' // string | null
  | 'nn' // número | null
  | 'dn' // data ISO | null
  | { e: readonly string[]; anulavel?: boolean }
  | { faixa: readonly [number, number]; inteiro?: boolean; anulavel?: boolean }
  | { arr: Spec }
  | { mapa: Spec }
  | { obj: Record<string, Spec>; obrigatorios?: string[]; anulavel?: boolean };

interface Ctx {
  nos: number;
  erro: string | null;
}

/** Orçamento de nós compartilhado entre partes (backup: teto global, não por parte). */
export interface OrcamentoValidacao {
  nos: number;
}

/**
 * Tetos por nome de campo, alinhados aos maxLength da UI (rodada 3 nº 21/23):
 * título de 60.000 chars vindo de backup era matéria-prima de DoS em
 * macro/CSV/render. Campo acima do teto é TRUNCADO (não recusado): dado
 * antigo do usuário nunca quarentena a lista inteira por excesso.
 */
const TETO_CAMPO: Record<string, number> = {
  id: 100, codigo: 30, titulo: 200, descricao: 20_000, solicitante: 120,
  solicitanteId: 100, departamento: 200, tecnico: 120, tecnicoId: 100,
  autor: 120, texto: 20_000, nome: 200, email: 254, emailRemetente: 254,
  assunto: 300, corpo: 50_000, servicoId: 100, servicoNome: 200, ativoId: 100,
  rotulo: 200, valor: 2_000, ajuda: 500, icone: 100, patrimonio: 200,
  modelo: 200, numeroSerie: 200, responsavel: 120, observacao: 5_000,
  palavra: 200, mensagem: 1_000, macroId: 100, regraId: 100, regraNome: 200,
  chamadoId: 100, chamadoCodigo: 30, webhookId: 100, webhookNome: 200,
  url: 2_048, alvo: 500, detalhe: 2_000, ator: 120, cliente: 200,
  segmento: 100, cidade: 100, visitante: 120, origemArquivo: 255,
  arquivo: 255, por: 120, porQuem: 120, integracaoId: 100, equipeId: 100,
  contratoId: 100, empresaId: 100, causaRaiz: 5_000, solucaoContorno: 5_000,
  solucaoDefinitiva: 5_000, planoRetorno: 5_000, comentarioAprovacao: 2_000,
  resultado: 5_000, janelaInicio: 64, janelaFim: 64, tipo: 100,
  trocadoCom: 120, usuarioId: 100, motivo: 500, de: 120, para: 120,
  aprovadaPor: 120, origem: 100, dono: 120, termo: 120, comentario: 2000, conteudo: 20000,
};

/** Tetos de cardinalidade por nome de campo (excesso trunca, não recusa). */
const TETO_LISTA: Record<string, { max: number; ultimos?: boolean }> = {
  comentarios: { max: 1_000, ultimos: true },
  historico: { max: 2_000, ultimos: true },
  anexos: { max: 50 },
  mensagens: { max: 1_000, ultimos: true },
  feriados: { max: 500 },
  campos: { max: 50 }, camposServico: { max: 50 }, opcoes: { max: 50 },
  membros: { max: 200 }, seguidores: { max: 50 }, mencoes: { max: 20 }, habilidades: { max: 200 }, etapas: { max: 20 }, efeitos: { max: 50 },
  tags: { max: 20 }, pausasSla: { max: 100 }, olaHorasPorEquipe: { max: 50 }, camposPersonalizados: { max: 30 }, slaPorEmpresa: { max: 100 },
  ignoradas: { max: 50 }, motivos: { max: 20 }, permissoes: { max: 50 },
  blocos: { max: 20 }, vinculos: { max: 500 }, categorias: { max: 20 },
  dias: { max: 7 }, acoes: { max: 20 }, artigos: { max: 500 }, buscasSemResultado: { max: 200 },
  avaliacoes: { max: 2000 }, tarefasLoop: { max: 500 }, palavrasChave: { max: 30 },
  servicos: { max: 100 }, incidentes: { max: 500 },
  itensCmdb: { max: 1000 }, relacionamentos: { max: 3000 }, vinculosCmdb: { max: 2000 },
  ordens: { max: 1000 }, solicitantes: { max: 5000 }, checklist: { max: 50 },
  evidencias: { max: 20 }, servicoIds: { max: 100 },
};

function nomeDoCampo(onde: string): string {
  const ultimo = onde.split('.').pop() ?? '';
  return ultimo.replace(/\[\d+\]$/, '');
}

function falhar(ctx: Ctx, onde: string): null {
  if (!ctx.erro) ctx.erro = onde;
  return null;
}

function validar(valor: unknown, spec: Spec, ctx: Ctx, onde: string, profundidade: number): unknown {
  if (ctx.erro) return null;
  if (profundidade > MAX_PROFUNDIDADE) return falhar(ctx, `${onde}: profundidade demais`);
  if (++ctx.nos > MAX_NOS_TOTAL) return falhar(ctx, 'dados demais (teto total)');
  if (spec === 'url') {
    // dataURL de anexo: truncar corromperia a imagem — acima do teto recusa.
    return typeof valor === 'string' && valor.length <= 2_000_000 ? valor : falhar(ctx, onde);
  }
  if (spec === 'urln') {
    return valor === null || (typeof valor === 'string' && valor.length <= 2_000_000) ? valor : falhar(ctx, onde);
  }
  if (spec === 's') {
    if (typeof valor !== 'string') return falhar(ctx, onde);
    // Limpeza bidi/zero-width em TODO caminho de entrada + teto do campo.
    return textoDeCampo(valor, TETO_CAMPO[nomeDoCampo(onde)] ?? MAX_STRING);
  }
  if (spec === 'n') return typeof valor === 'number' && Number.isFinite(valor) ? valor : falhar(ctx, onde);
  if (spec === 'n0')
    return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 ? valor : falhar(ctx, onde);
  if (spec === 'ni')
    return typeof valor === 'number' && Number.isInteger(valor) && valor >= 0 ? valor : falhar(ctx, onde);
  if (spec === 'b') return typeof valor === 'boolean' ? valor : falhar(ctx, onde);
  if (spec === 'd') return dataIsoValida(valor) && valor.length <= 64 ? valor : falhar(ctx, onde);
  if (spec === 'dc')
    return valor === '' || (dataCalendarioValida(valor) && valor.length === 10) ? valor : falhar(ctx, onde);
  if (spec === 'sn')
    return valor === null
      ? null
      : typeof valor === 'string'
        ? textoDeCampo(valor, TETO_CAMPO[nomeDoCampo(onde)] ?? MAX_STRING)
        : falhar(ctx, onde);
  if (spec === 'nn')
    return valor === null || (typeof valor === 'number' && Number.isFinite(valor)) ? valor : falhar(ctx, onde);
  if (spec === 'dn') return valor === null || dataIsoValida(valor) ? valor : falhar(ctx, onde);
  if ('faixa' in spec) {
    if (valor === null && spec.anulavel) return null;
    const [min, max] = spec.faixa;
    return typeof valor === 'number' && Number.isFinite(valor) && valor >= min && valor <= max && (!spec.inteiro || Number.isInteger(valor))
      ? valor : falhar(ctx, onde);
  }
  if ('e' in spec) {
    if (valor === null && spec.anulavel) return null;
    return typeof valor === 'string' && spec.e.includes(valor) ? valor : falhar(ctx, onde);
  }
  if ('arr' in spec) {
    if (!Array.isArray(valor)) return falhar(ctx, onde);
    // Leitura tolerante a excesso: lista acima do teto trunca (mantém os
    // mais recentes onde faz sentido) em vez de recusar tudo e quarentenar
    // — criar o item 5.001 não pode apagar a lista no próximo load.
    const tetoLista = TETO_LISTA[nomeDoCampo(onde)] ?? { max: MAX_ARRAY };
    const itens = valor.length > tetoLista.max
      ? (tetoLista.ultimos ? valor.slice(-tetoLista.max) : valor.slice(0, tetoLista.max))
      : valor;
    const saida: unknown[] = [];
    for (let i = 0; i < itens.length; i++) {
      const v = validar(itens[i], spec.arr, ctx, `${onde}[${i}]`, profundidade + 1);
      if (ctx.erro) return null;
      saida.push(v);
    }
    return saida;
  }
  if ('mapa' in spec) {
    if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return falhar(ctx, onde);
    const saidaMapa: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(valor as Record<string, unknown>).slice(0, 30)) {
      if (['__proto__', 'constructor', 'prototype'].includes(k) || k.length > 100) continue;
      const limpoMapa = validar(v, spec.mapa, ctx, `${onde}.${k}`, profundidade + 1);
      if (ctx.erro) return null;
      saidaMapa[k] = limpoMapa;
    }
    return saidaMapa;
  }
  // objeto: só campos conhecidos sobrevivem; obrigatórios precisam existir
  if (valor === null && spec.anulavel) return null;
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return falhar(ctx, onde);
  const entrada = valor as Record<string, unknown>;
  const saida: Record<string, unknown> = {};
  for (const [campo, campoSpec] of Object.entries(spec.obj)) {
    const v = entrada[campo];
    if (v === undefined) {
      if (spec.obrigatorios?.includes(campo)) return falhar(ctx, `${onde}.${campo} (faltando)`);
      continue;
    }
    const limpo = validar(v, campoSpec, ctx, `${onde}.${campo}`, profundidade + 1);
    if (ctx.erro) return null;
    saida[campo] = limpo;
  }
  return saida;
}

const obj = (campos: Record<string, Spec>, obrigatorios?: string[]): Spec => ({
  obj: campos,
  obrigatorios: obrigatorios ?? Object.keys(campos),
});
const arr = (spec: Spec): Spec => ({ arr: spec });
const en = (valores: readonly string[]): Spec => ({ e: valores });
const enN = (valores: readonly string[]): Spec => ({ e: valores, anulavel: true });
const faixa = (min: number, max: number, inteiro = false): Spec => ({ faixa: [min, max], inteiro });
const faixaN = (min: number, max: number): Spec => ({ faixa: [min, max], anulavel: true });

// tipo/tamanho opcionais (8.23): dado antigo sem eles continua válido e
// é tratado como imagem; tipo fora da lista recusa o dado inteiro.
const ANEXO = obj(
  { id: 's', nome: 's', url: 'url', tipo: en(['imagem', 'pdf', 'texto']), tamanho: 'n0' },
  ['id', 'nome', 'url'],
);
const COMENTARIO = obj(
  {
    id: 's', autor: 's', papel: en(['solicitante', 'tecnico']), texto: 's', criadoEm: 'd',
    anexos: arr(ANEXO), canal: en(['portal', 'email']), automatico: 'b', interna: 'b', mencoes: arr('s'),
  },
  ['id', 'autor', 'papel', 'texto', 'criadoEm'],
);
const EVENTO = obj({ id: 's', descricao: 's', criadoEm: 'd' });

export const SPEC_CHAMADO: Spec = obj(
  {
    id: 's', codigo: 's', titulo: 's', descricao: 's',
    categoria: en(CATEGORIAS), prioridade: en(PRIORIDADES), status: en(STATUS_LIST),
    solicitante: 's', solicitanteId: 'sn', departamento: 's', tecnico: 'sn', tecnicoId: 'sn',
    criadoEm: 'd', atualizadoEm: 'd', resolvidoEm: 'dn',
    reaberturas: faixa(0, 100_000, true), resolucoes: faixa(0, 100_000, true),
    comentarios: arr(COMENTARIO), historico: arr(EVENTO), anexos: arr(ANEXO),
    satisfacao: 'nn', origem: en(['portal', 'email', 'catalogo']), emailRemetente: 'sn',
    servicoId: 'sn', servicoNome: 'sn',
    camposServico: arr(obj({ rotulo: 's', valor: 's' })),
    slaHoras: faixaN(1, 720), ativoId: 'sn',
    triagem: {
      obj: {
        categoria: en(CATEGORIAS), prioridade: en(PRIORIDADES),
        sentimento: en(['negativo', 'neutro', 'positivo']), urgencia: en(['alta', 'normal', 'baixa']),
        motivos: arr('s'), categoriaAceita: 'b', prioridadeAceita: 'b',
      },
      obrigatorios: ['categoria', 'prioridade', 'sentimento', 'urgencia', 'motivos', 'categoriaAceita', 'prioridadeAceita'], anulavel: true,
    },
    empresaId: 'sn', paiId: 'sn', mescladoEmId: 'sn', seguidores: arr('s'),
    pausasSla: arr(obj({ inicio: 'd', fim: 'dn' })),
    tags: arr('s'),
    camposPersonalizados: { mapa: 's' },
  },
  ['id', 'codigo', 'titulo', 'descricao', 'categoria', 'prioridade', 'status', 'solicitante', 'departamento', 'tecnico', 'criadoEm', 'atualizadoEm', 'resolvidoEm', 'reaberturas', 'resolucoes', 'comentarios', 'historico'],
);

const FERIADO = obj({ data: 'dc', nome: 's', tipo: en(['nacional', 'facultativo', 'personalizado']), ativo: 'b' });
export const SPEC_POLITICA: Spec = obj(
  {
    modo: en(['corrido', 'comercial']),
    expediente: obj({ dias: arr(faixa(0, 6, true)), inicio: faixa(0, 1439, true), fim: faixa(1, 1440, true), feriados: arr(FERIADO) }),
    slaPorEmpresa: arr(obj(
      {
        empresaId: 's',
        horas: obj(
          { baixa: faixa(1, 720), media: faixa(1, 720), alta: faixa(1, 720), critica: faixa(1, 720) },
          [],
        ),
      },
      ['empresaId', 'horas'],
    )),
  },
  ['modo', 'expediente'],
);

const ACAO_REGRA: Spec = obj(
  {
    tipo: en(['prioridade', 'atribuir', 'macro', 'notificar']),
    valor: en(PRIORIDADES), tecnico: 's', macroId: 's', mensagem: 's',
  },
  ['tipo'],
);
const MENSAGEM_CHAT = obj(
  { id: 's', autor: en(['visitante', 'tecnico', 'sistema']), nome: 's', texto: 's', em: 'd', simulada: 'b' },
  ['id', 'autor', 'nome', 'texto', 'em'],
);

/** Schema de cada parte da operação (lista de itens, exceto política). */
export const SPEC_OPERACAO: Record<string, Spec> = {
  macros: arr(obj({ id: 's', nome: 's', texto: 's', pessoal: 'b', donoId: 'sn', acoes: obj({ status: enN(STATUS_LIST), prioridade: enN(PRIORIDADES), atribuirAMim: 'b', equipeId: 'sn' }, []) }, ['id', 'nome', 'texto', 'acoes'])),
  servicos: arr(obj(
    {
      id: 's', nome: 's', descricao: 's', categoria: en(CATEGORIAS), prioridade: en(PRIORIDADES),
      slaHoras: faixa(1, 720), icone: 's', ativo: 'b', aprovacao: enN(['compra', 'acesso']),
      area: en(['TI', 'RH', 'Facilities', 'Financeiro']), equipeId: 's',
      campos: arr(obj(
        { id: 's', rotulo: 's', tipo: en(['texto', 'texto_longo', 'selecao', 'data', 'sim_nao']), obrigatorio: 'b', opcoes: arr('s'), ajuda: 's' },
        ['id', 'rotulo', 'tipo', 'obrigatorio'],
      )),
    },
    ['id', 'nome', 'descricao', 'categoria', 'prioridade', 'slaHoras', 'icone', 'campos', 'ativo'],
  )),
  ativos: arr(obj(
    {
      id: 's', patrimonio: 's', tipo: 's', modelo: 's', numeroSerie: 's', responsavel: 's',
      departamento: 's', garantiaAte: 'dc', situacao: en(['em_uso', 'estoque', 'manutencao', 'baixado']),
      observacao: 's', empresaId: 'sn',
    },
    ['id', 'patrimonio', 'tipo', 'modelo', 'numeroSerie', 'responsavel', 'departamento', 'garantiaAte', 'situacao', 'observacao'],
  )),
  regras: arr(obj(
    {
      id: 's', nome: 's', ativa: 'b',
      gatilho: en(['chamado_criado', 'comentario_adicionado', 'status_alterado', 'sem_resposta']),
      horas: faixa(1, 720),
      condicoes: obj(
        { categoria: enN(CATEGORIAS), prioridade: enN(PRIORIDADES), status: enN(STATUS_LIST), palavra: 's' },
        [],
      ),
      acoes: arr(ACAO_REGRA), sistema: en(['escalonamento']),
    },
    ['id', 'nome', 'ativa', 'gatilho', 'condicoes', 'acoes'],
  )),
  execucoes: arr(obj({
    id: 's', regraId: 's', regraNome: 's',
    gatilho: en(['chamado_criado', 'comentario_adicionado', 'status_alterado', 'sem_resposta']),
    chamadoId: 's', chamadoCodigo: 's', em: 'd', efeitos: arr('s'), ignoradas: arr('s'),
  })),
  webhooks: arr(obj({
    id: 's', nome: 's', url: 's', ativo: 'b',
    eventos: arr(en(['chamado.criado', 'chamado.status_alterado', 'chamado.atribuido', 'chamado.prioridade_alterada', 'chamado.comentado'])),
  })),
  disparos: arr(obj(
    {
      id: 's', webhookId: 's', webhookNome: 's', url: 's', evento: 's', chamadoCodigo: 's', em: 'd',
      resultado: en(['simulado']), teste: 'b',
      payload: obj(
        {
          evento: 's', enviado_em: 'd',
          chamado: obj({ id: 's', codigo: 's', titulo: 's', status: en(STATUS_LIST), prioridade: en(PRIORIDADES), categoria: en(CATEGORIAS), solicitante: 's', tecnico: 'sn', atualizado_em: 'd' }),
          anterior: obj({ status: 'sn', prioridade: 'sn', tecnico: 'sn' }, []),
          comentario: obj({ autor: 's', texto: 's' }),
        },
        ['evento', 'enviado_em', 'chamado'],
      ),
    },
    ['id', 'webhookId', 'webhookNome', 'url', 'evento', 'chamadoCodigo', 'em', 'resultado', 'payload'],
  )),
  auditoria: arr(obj({
    id: 's', em: 'd', ator: 's', papel: en(['tecnico', 'solicitante', 'sistema']),
    acao: en(['sessao.entrar','sessao.sair','chamado.criar','chamado.alterar','chamado.comentar','chamado.avaliar','email.importar','email.responder','macro.aplicar','config.alterar','automacao.executar','lgpd.exportar','lgpd.apagar','demo.restaurar','chamado.transferir','aprovacao.decidir','tempo.apontar','chat.converter','relatorio.exportar','itil.alterar','plantao.alterar','cargos.alterar','backup.exportar','backup.restaurar','assistente.usar','assistente.alterar','mfa.alterar','correlacao.decidir','retencao.aplicar']),
    alvo: 's', detalhe: 's',
  })),
  caixa: arr(obj(
    {
      id: 's', nome: 's', email: 's', assunto: 's', corpo: 's', recebidoEm: 'd',
      estado: en(['novo', 'convertido', 'anexado', 'descartado']),
      chamadoCodigo: 's', origemArquivo: 's',
    },
    ['id', 'nome', 'email', 'assunto', 'corpo', 'recebidoEm', 'estado'],
  )),
  politica: SPEC_POLITICA,
  roteamento: obj(
    {
      ativo: 'b',
      estrategia: en(['carga', 'rodizio', 'habilidade']),
      limitePorTecnico: faixaN(1, 200),
      ultimoAtribuido: 'sn',
      habilidades: arr(obj({ tecnico: 's', categorias: arr(en(CATEGORIAS)) })),
    },
    ['ativo', 'estrategia', 'habilidades'],
  ),
  equipes: arr(obj({ id: 's', nome: 's', descricao: 's', categorias: arr(en(CATEGORIAS)), membros: arr('s') })),
  atribuicoes: arr(obj({
    chamadoId: 's', equipeId: 's',
    historico: arr(obj({ de: 'sn', para: 's', por: 's', em: 'd', motivo: 's' })),
  })),
  contratos: arr(obj(
    { id: 's', cliente: 's', horasMes: faixa(0.5, 744), observacao: 's', empresaId: 'sn' },
    ['id', 'cliente', 'horasMes'],
  )),
  apontamentos: arr(obj(
    {
      id: 's', contratoId: 'sn', empresaId: 'sn', chamadoCodigo: 's', departamento: 's',
      minutos: faixa(1, 720, true), tecnico: 's', em: 'd', descricao: 's',
    },
    ['id', 'chamadoCodigo', 'departamento', 'minutos', 'tecnico', 'em', 'descricao'],
  )),
  aprovacoes: arr(obj(
    {
      chamadoCodigo: 's', tipo: en(['compra', 'acesso']),
      etapas: arr(obj(
        { nome: 's', estado: en(['pendente', 'aprovada', 'recusada']), por: 's', em: 'd', comentario: 's' },
        ['nome', 'estado'],
      )),
      criadaEm: 'd', origem: 's', solicitante: 's', solicitanteId: 'sn',
    },
    ['chamadoCodigo', 'tipo', 'etapas', 'criadaEm', 'origem'],
  )),
  conversas: arr(obj(
    {
      id: 's', visitante: 's', email: 's', origem: en(['central', 'portal', 'simulada', 'widget']),
      estado: en(['aguardando', 'em_atendimento', 'encerrada']), tecnico: 'sn',
      mensagens: arr(MENSAGEM_CHAT), criadaEm: 'd', atualizadaEm: 'd', encerradaEm: 'd',
      chamadoCodigo: 's', pedidoChamado: 'b', passoRoteiro: faixa(0, 50, true),
    },
    ['id', 'visitante', 'origem', 'estado', 'tecnico', 'mensagens', 'criadaEm', 'atualizadaEm'],
  )),
  visoesRelatorio: arr(obj(
    {
      id: 's', nome: 's',
      blocos: arr(en(['resumo', 'sla', 'categorias', 'prioridades', 'tecnicos', 'equipes', 'horas', 'satisfacao', 'aprovacoes', 'chat', 'vencidos'])),
      periodo: en(['hoje', 'semana', 'mes', 'tudo', 'personalizado']), de: 'dc', ate: 'dc',
    },
    ['id', 'nome', 'blocos', 'periodo'],
  )),
  empresas: arr(obj({
    id: 's', nome: 's', segmento: 's', cidade: 's',
    plano: en(['Essencial', 'Profissional', 'Enterprise']), ativa: 'b',
  })),
  integracoesConectadas: arr(obj({ integracaoId: 's', conectadaEm: 'd', porQuem: 's' })),
  problemas: arr(obj({
    id: 's', codigo: 's', titulo: 's', descricao: 's',
    status: en(['investigando', 'causa_identificada', 'contorno_aplicado', 'resolvido', 'fechado']),
    prioridade: en(PRIORIDADES), responsavel: 's', chamados: arr('s'),
    causaRaiz: 's', solucaoContorno: 's', solucaoDefinitiva: 's',
    criadoEm: 'd', atualizadoEm: 'd', fechadoEm: 'dn',
  })),
  mudancas: arr(obj({
    id: 's', codigo: 's', titulo: 's', descricao: 's', planoRetorno: 's',
    risco: en(['baixo', 'medio', 'alto']), impacto: en(['baixo', 'medio', 'alto']),
    status: en(['rascunho', 'aguardando_aprovacao', 'aprovada', 'recusada', 'em_execucao', 'concluida', 'falhou', 'cancelada']),
    responsavel: 's', janelaInicio: 's', janelaFim: 's', vinculos: arr('s'),
    aprovadaPor: 'sn', aprovadaEm: 'dn', comentarioAprovacao: 's', resultado: 's',
    criadoEm: 'd', atualizadoEm: 'd',
  })),
  plantoes: arr(obj(
    { id: 's', tecnico: 's', equipeId: 's', inicio: 'd', fim: 'd', observacao: 's', trocadoCom: 'sn' },
    ['id', 'tecnico', 'equipeId', 'inicio', 'fim', 'observacao'],
  )),
  cargos: arr(obj(
    {
      id: en(['admin', 'tecnico_senior', 'tecnico', 'atendente', 'solicitante', 'auditor']),
      nome: 's', descricao: 's', papel: en(['tecnico', 'solicitante']),
      permissoes: arr(en(['dashboard.ver','chamados.ver_todos','chamados.abrir','chamados.comentar','chamados.gerenciar','chat.atender','email.gerenciar','catalogo.gerenciar','conhecimento.gerenciar','ativos.gerenciar','automacao.gerenciar','itil.ver','itil.gerenciar','plantao.ver','plantao.gerenciar','aprovacoes.decidir','contratos.gerenciar','relatorios.ver','empresas.gerenciar','integracoes.gerenciar','auditoria.ver','cargos.ver','cargos.editar','backup.gerenciar','config.gerenciar','status.gerenciar','campo.gerenciar','cmdb.gerenciar','importacao.gerenciar','assistente.gerenciar','retencao.gerenciar'])),
      sistema: 'b',
    },
    ['id', 'nome', 'descricao', 'papel', 'permissoes'],
  )),
  atribuicoesCargo: arr(obj(
    {
      nome: 's', usuarioId: 's',
      cargoId: en(['admin', 'tecnico_senior', 'tecnico', 'atendente', 'solicitante', 'auditor']),
    },
    ['nome', 'cargoId'],
  )),
  backups: arr(obj({
    id: 's', em: 'd', por: 's', tipo: en(['exportado', 'restaurado']),
    arquivo: 's', chamados: 'ni', tamanhoKb: 'n0',
  })),
  onda3: obj({
    artigos: arr(obj({
      id: 's', titulo: 's', categoria: en(CATEGORIAS), palavrasChave: arr('s'), conteudo: 's',
      dono: 's', validadeEm: 'dc', estado: en(['rascunho', 'publicado', 'arquivado']),
      empresaId: 'sn', origemChamadoCodigo: 'sn', atualizadoEm: 'd',
    })),
    buscasSemResultado: arr(obj({
      termo: 's', origem: en(['publica', 'interna']), vezes: faixa(1, 1000000, true), ultimaEm: 'd',
    })),
    avaliacoes: arr(obj({
      chamadoId: 's', codigo: 's', nps: faixaN(0, 10), ces: faixaN(1, 5),
      comentario: 's', sentimento: en(['negativo', 'neutro', 'positivo']), em: 'd', empresaId: 's',
    })),
    tarefasLoop: arr(obj({
      id: 's', chamadoId: 's', codigo: 's', responsavel: 's', prazoEm: 'd', motivo: 's',
      estado: en(['aberta', 'concluida']), criadaEm: 'd', concluidaEm: 'dn',
    })),
    permissaoConhecimentoAplicada: 'b',
  }),
  onda4: obj({
    servicos: arr(obj({
      id: 's', nome: 's', descricao: 's', estado: en(['operando', 'degradado', 'fora']),
      empresaId: 'sn', atualizadoEm: 'd', atualizadoPor: 's',
    })),
    incidentes: arr(obj({
      id: 's', titulo: 's', mensagem: 's',
      estado: en(['investigando', 'identificado', 'monitorando', 'resolvido']),
      maior: 'b', servicoIds: arr('s'), vinculoCodigo: 'sn', empresaId: 'sn',
      criadoEm: 'd', atualizadoEm: 'd', resolvidoEm: 'dn', atualizadoPor: 's',
    })),
    historico: arr(obj({
      id: 's', servicoId: 's', servicoNome: 's',
      de: en(['operando', 'degradado', 'fora']), para: en(['operando', 'degradado', 'fora']),
      motivo: 's', em: 'd', por: 's',
    })),
    itensCmdb: arr(obj({
      id: 's', nome: 's', tipo: en(['servico', 'sistema', 'ativo']), descricao: 's',
      responsavel: 's', criticidade: en(['baixa', 'media', 'alta']),
      empresaId: 'sn', ativoId: 'sn',
    })),
    relacionamentos: arr(obj({
      id: 's', deId: 's', paraId: 's', tipo: en(['depende_de', 'roda_em', 'conectado_a']),
    })),
    vinculosCmdb: arr(obj({
      id: 's', itemId: 's', tipo: en(['chamado', 'problema', 'mudanca']), codigo: 's',
    })),
    ordens: arr(obj({
      id: 's', codigo: 's', chamadoId: 's', chamadoCodigo: 's', titulo: 's',
      tecnico: 's', local: 's', agendadaPara: 'd',
      estado: en(['agendada', 'em_campo', 'concluida', 'cancelada']),
      checklist: arr(obj({ id: 's', texto: 's', feito: 'b' })),
      evidencias: arr(obj({ id: 's', nome: 's', url: 'url', em: 'd' })),
      assinatura: 'urln', assinadoPor: 's', observacao: 's',
      criadaEm: 'd', atualizadaEm: 'd', concluidaEm: 'dn',
      pendenteSincronia: 'b', sincronizadaEm: 'dn',
    })),
    solicitantes: arr(obj({
      id: 's', nome: 's', email: 's', departamento: 's', empresaId: 'sn', importadoEm: 'd',
    })),
    permissoesAplicadas: 'b',
  }),
  onda5: obj({
    assistenteDesligadoEm: arr('s'),
    onboarding: { mapa: obj({ dispensado: 'b', concluidos: arr('s') }) },
    correlacoesRecusadas: arr('s'),
    retencao: obj({ ativa: 'b', meses: faixa(1, 240, true), acao: en(['arquivar', 'anonimizar']) }),
    migracaoAplicada: 'b',
  }),
  onda2: obj({
    lembreteDias: faixa(0, 90, true),
    autoFecharDias: faixa(0, 365, true),
    olaHorasPorEquipe: arr(obj({ equipeId: 's', horas: faixa(1, 720) })),
    camposPersonalizados: arr(obj({
      id: 's', rotulo: 's', tipo: en(['texto', 'selecao']), opcoes: arr('s'), ativo: 'b',
    })),
  }),
};

export type ResultadoLimpeza<T> = { ok: true; valor: T } | { ok: false; erro: string };

/** Valida e limpa uma parte da operação; ids duplicados (quando há id) recusam. */
export function limparParteOperacao<T>(parte: string, valor: unknown, orcamento?: OrcamentoValidacao): ResultadoLimpeza<T> {
  const spec = SPEC_OPERACAO[parte];
  if (!spec) return { ok: false, erro: `cadastro desconhecido (${parte})` };
  try {
    return limparParteInterno<T>(parte, valor, spec, orcamento);
  } catch {
    // Getter hostil/objeto exótico: recusa amigável, nunca lança.
    return { ok: false, erro: `${parte}: dados ilegíveis` };
  }
}

function limparParteInterno<T>(parte: string, valor: unknown, spec: Spec, orcamento?: OrcamentoValidacao): ResultadoLimpeza<T> {
  const ctx: Ctx = { nos: orcamento?.nos ?? 0, erro: null };
  const limpo = validar(valor, spec, ctx, parte, 0);
  if (orcamento) orcamento.nos = ctx.nos;
  if (ctx.erro) return { ok: false, erro: ctx.erro };
  if (Array.isArray(limpo)) {
    const ids = new Set<string>();
    for (const item of limpo as Record<string, unknown>[]) {
      const id = item?.id;
      if (typeof id === 'string') {
        if (ids.has(id)) return { ok: false, erro: `${parte}: id duplicado (${id})` };
        ids.add(id);
      }
    }
    // Política/expediente: faixas reais.
    if (parte === 'politica') return { ok: true, valor: limpo as T };
  }
  if (parte === 'politica') {
    const p = limpo as { expediente: { dias: number[]; inicio: number; fim: number } };
    if (p.expediente.dias.length === 0 || new Set(p.expediente.dias).size !== p.expediente.dias.length ||
        p.expediente.inicio >= p.expediente.fim)
      return { ok: false, erro: 'politica.expediente fora da faixa' };
  }
  if (parte === 'servicos' && Array.isArray(limpo)) {
    for (const s of limpo as { campos?: { id: string }[] }[]) {
      const ids = (s.campos ?? []).map((c) => c.id);
      if (new Set(ids).size !== ids.length) return { ok: false, erro: 'servicos: campo com id duplicado' };
      if (ids.some((id) => ['__proto__', 'constructor', 'prototype'].includes(id)))
        return { ok: false, erro: 'servicos: campo com id reservado' };
    }
  }
  if (parte === 'aprovacoes' && Array.isArray(limpo)) {
    for (const a of limpo as { etapas?: unknown[] }[])
      if (!a.etapas?.length) return { ok: false, erro: 'aprovacoes: etapas vazias' };
  }
  if (parte === 'webhooks' && Array.isArray(limpo)) {
    for (const w of limpo as { nome: string; url: string; eventos: string[] }[]) {
      const erro = validarWebhookImportado(w);
      if (erro) return { ok: false, erro: `webhooks: ${erro}` };
    }
  }
  if (parte === 'cargos' && Array.isArray(limpo)) {
    for (const c of limpo as { id: string; papel: string; permissoes: string[] }[]) {
      if (new Set(c.permissoes).size !== c.permissoes.length)
        return { ok: false, erro: 'cargos: permissão duplicada' };
      if (c.papel === 'solicitante' && c.permissoes.some((x) => x !== 'chamados.abrir' && x !== 'chamados.comentar'))
        return { ok: false, erro: 'cargos: solicitante com permissão de gestão' };
    }
  }
  return { ok: true, valor: limpo as T };
}

/** Valida e limpa a lista de chamados do backup/storage. */
export function limparChamados(valor: unknown, orcamento?: OrcamentoValidacao): ResultadoLimpeza<Record<string, unknown>[]> {
  if (!Array.isArray(valor))
    return { ok: false, erro: 'chamados: lista inválida' };
  try {
    return limparChamadosInterno(valor, orcamento);
  } catch {
    return { ok: false, erro: 'chamados: dados ilegíveis' };
  }
}

function limparChamadosInterno(valor: unknown[], orcamento?: OrcamentoValidacao): ResultadoLimpeza<Record<string, unknown>[]> {
  // Excesso trunca mantendo os mais recentes (fim da lista), sem quarentena.
  const itens = valor.length > MAX_ARRAY ? valor.slice(-MAX_ARRAY) : valor;
  const ctx: Ctx = { nos: orcamento?.nos ?? 0, erro: null };
  const limpo = validar(itens, arr(SPEC_CHAMADO), ctx, 'chamados', 0) as Record<string, unknown>[] | null;
  if (orcamento) orcamento.nos = ctx.nos;
  if (ctx.erro || !limpo) return { ok: false, erro: ctx.erro ?? 'chamados inválidos' };
  const ids = new Set<string>();
  const codigos = new Set<string>();
  for (const c of limpo) {
    if (ids.has(c.id as string)) return { ok: false, erro: `chamados: id duplicado (${String(c.id)})` };
    if (codigos.has(c.codigo as string)) return { ok: false, erro: `chamados: código duplicado (${String(c.codigo)})` };
    ids.add(c.id as string);
    codigos.add(c.codigo as string);
    const nota = c.satisfacao;
    if (nota !== null && nota !== undefined && !(typeof nota === 'number' && Number.isInteger(nota) && nota >= 1 && nota <= 5))
      return { ok: false, erro: 'chamados: satisfação fora de 1–5' };
    const sla = c.slaHoras;
    if (sla !== null && sla !== undefined && !(typeof sla === 'number' && sla >= 1 && sla <= 720))
      return { ok: false, erro: 'chamados: slaHoras fora da faixa 1–720' };
    // triagem null é válido (campo opcional anulável)
    if ((c as Record<string, unknown>).triagem === null) delete (c as Record<string, unknown>).triagem;
  }
  return { ok: true, valor: limpo };
}
