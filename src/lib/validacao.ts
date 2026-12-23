// Validação profunda de dados vindos de fora (backup restaurado, localStorage
// adulterado/corrompido). Schema por parte da operação + chamados: tipos de
// todos os campos conhecidos, enums, datas reais, contadores ≥ 0, ids únicos,
// tetos TOTAIS de strings/arrays (incl. aninhados), profundidade máxima e
// descarte de campos desconhecidos. A mesma validação roda ao ler o storage
// (operacao.valido) e ao restaurar backup — nada entra sem passar por aqui.

import { CATEGORIAS, PRIORIDADES, STATUS_LIST, dataCalendarioValida, dataIsoValida } from './domain';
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
  | { obj: Record<string, Spec>; obrigatorios?: string[]; anulavel?: boolean };

interface Ctx {
  nos: number;
  erro: string | null;
}

function falhar(ctx: Ctx, onde: string): null {
  if (!ctx.erro) ctx.erro = onde;
  return null;
}

function validar(valor: unknown, spec: Spec, ctx: Ctx, onde: string, profundidade: number): unknown {
  if (ctx.erro) return null;
  if (profundidade > MAX_PROFUNDIDADE) return falhar(ctx, `${onde}: profundidade demais`);
  if (++ctx.nos > MAX_NOS_TOTAL) return falhar(ctx, 'dados demais (teto total)');
  if (spec === 's' || spec === 'url') {
    const teto = spec === 'url' ? 2_000_000 : MAX_STRING;
    return typeof valor === 'string' && valor.length <= teto ? valor : falhar(ctx, onde);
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
    return valor === null || (typeof valor === 'string' && valor.length <= MAX_STRING) ? valor : falhar(ctx, onde);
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
    if (!Array.isArray(valor) || valor.length > MAX_ARRAY) return falhar(ctx, onde);
    const saida: unknown[] = [];
    for (let i = 0; i < valor.length; i++) {
      const v = validar(valor[i], spec.arr, ctx, `${onde}[${i}]`, profundidade + 1);
      if (ctx.erro) return null;
      saida.push(v);
    }
    return saida;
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

const ANEXO = obj({ id: 's', nome: 's', url: 'url' });
const COMENTARIO = obj(
  {
    id: 's', autor: 's', papel: en(['solicitante', 'tecnico']), texto: 's', criadoEm: 'd',
    anexos: arr(ANEXO), canal: en(['portal', 'email']), automatico: 'b',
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
    reaberturas: 'ni', resolucoes: 'ni',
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
    empresaId: 'sn',
  },
  ['id', 'codigo', 'titulo', 'descricao', 'categoria', 'prioridade', 'status', 'solicitante', 'departamento', 'tecnico', 'criadoEm', 'atualizadoEm', 'resolvidoEm', 'reaberturas', 'resolucoes', 'comentarios', 'historico'],
);

const FERIADO = obj({ data: 'dc', nome: 's', tipo: en(['nacional', 'facultativo', 'personalizado']), ativo: 'b' });
export const SPEC_POLITICA: Spec = obj({
  modo: en(['corrido', 'comercial']),
  expediente: obj({ dias: arr(faixa(0, 6, true)), inicio: faixa(0, 1439, true), fim: faixa(1, 1440, true), feriados: arr(FERIADO) }),
});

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
  macros: arr(obj({ id: 's', nome: 's', texto: 's', acoes: obj({ status: enN(STATUS_LIST), prioridade: enN(PRIORIDADES), atribuirAMim: 'b' }, []) })),
  servicos: arr(obj(
    {
      id: 's', nome: 's', descricao: 's', categoria: en(CATEGORIAS), prioridade: en(PRIORIDADES),
      slaHoras: faixa(1, 720), icone: 's', ativo: 'b', aprovacao: enN(['compra', 'acesso']),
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
      resultado: en(['simulado']),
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
    acao: en(['sessao.entrar','sessao.sair','chamado.criar','chamado.alterar','chamado.comentar','chamado.avaliar','email.importar','email.responder','macro.aplicar','config.alterar','automacao.executar','lgpd.exportar','lgpd.apagar','demo.restaurar','chamado.transferir','aprovacao.decidir','tempo.apontar','chat.converter','relatorio.exportar','itil.alterar','plantao.alterar','cargos.alterar','backup.exportar','backup.restaurar']),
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
      id: 's', visitante: 's', email: 's', origem: en(['central', 'portal', 'simulada']),
      estado: en(['aguardando', 'em_atendimento', 'encerrada']), tecnico: 'sn',
      mensagens: arr(MENSAGEM_CHAT), criadaEm: 'd', atualizadaEm: 'd', encerradaEm: 'd',
      chamadoCodigo: 's', pedidoChamado: 'b', passoRoteiro: faixa(0, 50, true),
    },
    ['id', 'visitante', 'origem', 'estado', 'tecnico', 'mensagens', 'criadaEm', 'atualizadaEm'],
  )),
  visoesRelatorio: arr(obj(
    {
      id: 's', nome: 's',
      blocos: arr(en(['resumo', 'sla', 'categorias', 'prioridades', 'tecnicos', 'equipes', 'horas', 'satisfacao', 'aprovacoes', 'chat'])),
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
      permissoes: arr(en(['dashboard.ver','chamados.ver_todos','chamados.abrir','chamados.comentar','chamados.gerenciar','chat.atender','email.gerenciar','catalogo.gerenciar','ativos.gerenciar','automacao.gerenciar','itil.ver','itil.gerenciar','plantao.ver','plantao.gerenciar','aprovacoes.decidir','contratos.gerenciar','relatorios.ver','empresas.gerenciar','integracoes.gerenciar','auditoria.ver','cargos.ver','cargos.editar','backup.gerenciar','config.gerenciar'])),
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
};

export type ResultadoLimpeza<T> = { ok: true; valor: T } | { ok: false; erro: string };

/** Valida e limpa uma parte da operação; ids duplicados (quando há id) recusam. */
export function limparParteOperacao<T>(parte: string, valor: unknown): ResultadoLimpeza<T> {
  const spec = SPEC_OPERACAO[parte];
  if (!spec) return { ok: false, erro: `cadastro desconhecido (${parte})` };
  const ctx: Ctx = { nos: 0, erro: null };
  const limpo = validar(valor, spec, ctx, parte, 0);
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
export function limparChamados(valor: unknown): ResultadoLimpeza<Record<string, unknown>[]> {
  if (!Array.isArray(valor) || valor.length > MAX_ARRAY)
    return { ok: false, erro: 'chamados: lista inválida ou grande demais' };
  const ctx: Ctx = { nos: 0, erro: null };
  const limpo = validar(valor, arr(SPEC_CHAMADO), ctx, 'chamados', 0) as Record<string, unknown>[] | null;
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
