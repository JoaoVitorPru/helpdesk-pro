// Partes LEVES da sincronização da conta real (ficam no chunk principal):
// tipos, a matriz "quem pode enviar o quê" (espelho da RLS) e a chave
// natural dos itens. O useOperacao precisa delas no momento da EDIÇÃO —
// para enfileirar no outbox e capturar remoções explícitas — mesmo antes do
// motor de sync (./sincronizacao + ./sincronizacaoV16 + cliente Supabase,
// chunks lazy) terminar de baixar. Sem import de rede aqui.

export interface UsuarioSync {
  id: string;
  nome: string;
  papel: 'tecnico' | 'solicitante';
  /** Cargo fino do perfil (v15: a RLS escreve por cargo; auditor nunca envia). */
  cargo?: string;
}

/** Quem pode escrever cada parte no banco (espelho da RLS v15/v16). */
export const podeEnviarParte = (usuario: UsuarioSync, parte: string): boolean => {
  // Pessoal é do dono (filtro/lida/voto): vale para qualquer conta ativa,
  // inclusive auditor e solicitante — a RLS dessas tabelas é por dono.
  if (parte === 'filtros' || parte === 'lidas' || parte === 'voto') return true;
  if (usuario.cargo === 'auditor') return false;
  if (usuario.papel !== 'tecnico')
    return parte === 'onda3' || parte === 'conversas' || parte === 'auditoria';
  const gestao = usuario.cargo === 'admin' || usuario.cargo === 'tecnico_senior';
  switch (parte) {
    // Gestão (admin/sênior) conforme a matriz v15/v16.
    case 'onda5':
    case 'equipes':
    case 'servicos':
    case 'regras':
    case 'contratos':
    case 'politica':
    case 'onda2':
    case 'roteamento':
    case 'webhooks':
    case 'integracoesConectadas':
    case 'backups':
    case 'empresas':
      return gestao;
    case 'cargos':
      return usuario.cargo === 'admin';
    case 'ativos':
      return gestao || usuario.cargo === 'tecnico';
    case 'atribuicoes':
      return gestao || usuario.cargo === 'tecnico' || usuario.cargo === 'atendente';
    case 'caixa':
      // Caixa de e-mail é email.gerenciar na matriz: atendente não lê nem
      // escreve (banco idem na v18) — corpo de e-mail é dado pessoal.
      return gestao || usuario.cargo === 'tecnico';
    // macros/visões (dono ou gestão), execuções, aprovações (cria; decidir
    // é gestão, tratado no envio), apontamentos (lança o próprio), caixa
    // de auditoria do app (ator = eu): qualquer técnico não-auditor.
    default:
      return true;
  }
};

export interface EstadoBackend {
  v12: boolean;
  v13: boolean;
  v14: boolean;
  /** Tabelas dos cadastros da operação (supabase/v16-completude.sql). */
  v16: boolean;
  /**
   * A sonda não alcançou o servidor (rede/timeout), em vez de o servidor
   * responder "tabela/coluna não existe". Sem rede NÃO é "SQL não
   * executado": a tela diz que está sem conexão e o outbox só adia.
   */
  semConexao?: boolean;
}

/**
 * Classifica o erro de uma sonda: 'ausente' = o servidor respondeu que a
 * tabela/coluna não existe (migração pendente); 'rede' = não deu para
 * falar com o servidor (offline, DNS, timeout do comTimeout); 'outro' =
 * respondeu outra coisa (ex.: RLS) — a tabela existe.
 */
export function classificarErroSonda(erro: unknown): 'ausente' | 'rede' | 'outro' {
  if (!erro) return 'outro';
  const e = erro as { code?: unknown; message?: unknown; name?: unknown };
  const codigo = typeof e.code === 'string' ? e.code : '';
  const mensagem = typeof e.message === 'string' ? e.message.toLowerCase() : '';
  if (['PGRST205', 'PGRST204', '42P01', '42703'].includes(codigo)) return 'ausente';
  if (/schema cache|does not exist|não existe|relation .* does not/.test(mensagem)) return 'ausente';
  if (
    e.name === 'TypeError' || e.name === 'AbortError' ||
    /failed to fetch|network|fetch failed|load failed|demorou demais|confira a conexão|timeout|aborted/.test(mensagem)
  ) return 'rede';
  return 'outro';
}

export const ehUuid = (v: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export type ParteV16 =
  | 'equipes' | 'atribuicoes' | 'ativos' | 'servicos' | 'macros' | 'regras'
  | 'execucoes' | 'aprovacoes' | 'contratos' | 'apontamentos' | 'caixa'
  | 'politica' | 'onda2' | 'roteamento' | 'cargos' | 'visoesRelatorio'
  | 'webhooks' | 'integracoesConectadas' | 'backups' | 'auditoria' | 'empresas';

export const PARTES_V16: ParteV16[] = [
  'empresas', 'equipes', 'atribuicoes', 'ativos', 'servicos', 'macros',
  'regras', 'execucoes', 'aprovacoes', 'contratos', 'apontamentos', 'caixa',
  'politica', 'onda2', 'roteamento', 'cargos', 'visoesRelatorio', 'webhooks',
  'integracoesConectadas', 'backups', 'auditoria',
];

/** Partes que o solicitante lê no banco (o resto é interno da equipe). */
export const PARTES_V16_SOLICITANTE: ParteV16[] = ['empresas', 'servicos', 'politica', 'cargos', 'aprovacoes'];

/** Tabela de remoção explícita por parte (null = trilha/sem delete na RLS). */
export const TABELA_APAGAR_V16: Partial<Record<ParteV16, { tabela: string; coluna?: string; rotulo: string }>> = {
  equipes: { tabela: 'equipes', rotulo: 'equipes' },
  atribuicoes: { tabela: 'chamado_equipe', coluna: 'chamado_id', rotulo: 'fila do chamado' },
  ativos: { tabela: 'ativos', rotulo: 'ativos' },
  servicos: { tabela: 'servicos_catalogo', rotulo: 'catálogo de serviços' },
  macros: { tabela: 'macros', rotulo: 'macros' },
  regras: { tabela: 'regras_automacao', rotulo: 'regras de automação' },
  contratos: { tabela: 'contratos', rotulo: 'contratos' },
  visoesRelatorio: { tabela: 'visoes_relatorio', rotulo: 'visões de relatório' },
  webhooks: { tabela: 'webhooks_saida', rotulo: 'webhooks' },
  integracoesConectadas: { tabela: 'integracoes_conectadas', coluna: 'integracao_id', rotulo: 'integrações' },
};

/** Instante normalizado (banco '+00:00' e local 'Z' viram o mesmo número). */
export const instanteSync = (v: unknown): string => {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? String(t) : String(v ?? '');
};

export function chaveItemV16(parte: ParteV16, item: unknown): string {
  const o = (item ?? {}) as Record<string, unknown>;
  switch (parte) {
    case 'execucoes': return `${o.regraNome}|${o.chamadoCodigo}|${instanteSync(o.em)}`;
    case 'apontamentos': return `${o.tecnico}|${instanteSync(o.em)}|${o.minutos}|${o.descricao}`;
    case 'caixa': return `${o.email}|${o.assunto}|${instanteSync(o.recebidoEm)}`;
    case 'backups': return `${instanteSync(o.em)}|${o.arquivo}|${o.tipo}`;
    case 'auditoria': return `${instanteSync(o.em)}|${o.ator}|${o.acao}|${o.alvo}|${o.detalhe}`;
    case 'aprovacoes': return `${o.chamadoCodigo}|${o.tipo}|${instanteSync(o.criadaEm)}`;
    case 'atribuicoes': return String(o.chamadoId ?? '');
    case 'integracoesConectadas': return String(o.integracaoId ?? '');
    case 'politica': case 'onda2': case 'roteamento': return 'config';
    default: return String(o.id ?? '');
  }
}

