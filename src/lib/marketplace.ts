// Marketplace de integrações (onda 3): catálogo do que conecta com o
// HelpDesk Pro, com estado honesto de cada item.
//
// - 'nativa': faz parte do produto (API, webhooks, e-mail, chat), mas o selo
//   é honesto por modo: na demonstração, API/webhooks são simulados aqui;
//   e-mail é parcial (falta provedor) nos dois modos; só o chat funciona
//   de verdade na demo. Nada de "Conectada" inflando a vitrine.
// - 'simulada': conectar/desconectar é demonstrável aqui, mas nenhuma chamada
//   real sai do navegador; o que falta para valer está escrito no item.
// - 'custo': exige conta/custo externo (ex.: WhatsApp oficial) — só com
//   aprovação de quem paga, nunca ligado por conta própria.

export type NaturezaIntegracao = 'nativa' | 'simulada' | 'custo';

export interface IntegracaoCatalogo {
  id: string;
  nome: string;
  categoria: 'Comunicação' | 'Produtividade' | 'Dados' | 'Identidade' | 'Desenvolvimento';
  descricao: string;
  natureza: NaturezaIntegracao;
  /** O que acontece ao conectar / o que falta para ser real. */
  comoFunciona: string;
}

export const CATALOGO_INTEGRACOES: IntegracaoCatalogo[] = [
  {
    id: 'api-rest',
    nome: 'API REST (Supabase/PostgREST)',
    categoria: 'Desenvolvimento',
    descricao: 'Ler e criar chamados por HTTP, com as mesmas permissões do app.',
    natureza: 'nativa',
    comoFunciona: 'Na conta real, já funciona. Na demonstração é só documentação com endereço de exemplo — nenhuma chamada sai daqui. Exemplos na aba API REST.',
  },
  {
    id: 'webhooks',
    nome: 'Webhooks de status',
    categoria: 'Desenvolvimento',
    descricao: 'Avisa outro sistema quando um chamado é criado ou muda de status.',
    natureza: 'nativa',
    comoFunciona: 'Configurável na aba Webhooks. Os disparos dentro do app são simulados e registrados no log nos dois modos; o envio de verdade, na conta real, é feito pelos Database Webhooks do Supabase, fora do app.',
  },
  {
    id: 'email',
    nome: 'E-mail que vira chamado',
    categoria: 'Comunicação',
    descricao: 'Mensagem na caixa de suporte abre chamado; resposta volta por e-mail.',
    natureza: 'nativa',
    comoFunciona: 'Parcial: a Caixa de e-mail é simulada (exemplos e importação .eml) e nenhum e-mail sai. Receber e enviar de verdade exige ligar um provedor de e-mail.',
  },
  {
    id: 'chat',
    nome: 'Chat ao vivo',
    categoria: 'Comunicação',
    descricao: 'Conversa em tempo real que vira chamado com transcrição.',
    natureza: 'nativa',
    comoFunciona: 'Funciona dentro do app e na central de ajuda pública. Na demonstração, neste navegador; na conta real, entre aparelhos.',
  },
  {
    id: 'sso-google',
    nome: 'Login com Google Workspace',
    categoria: 'Identidade',
    descricao: 'A equipe entra com a conta Google da empresa, sem senha nova.',
    natureza: 'simulada',
    comoFunciona: 'O botão só aparece na tela de login quando o provedor está habilitado no Supabase Auth — hoje não está, então não aparece. Para valer: habilitar o provedor Google no painel (README); o botão surge sozinho, sem novo deploy.',
  },
  {
    id: 'sso-microsoft',
    nome: 'Login com Microsoft 365',
    categoria: 'Identidade',
    descricao: 'A equipe entra com a conta Microsoft da empresa (Entra ID).',
    natureza: 'simulada',
    comoFunciona: 'O botão só aparece na tela de login quando o provedor está habilitado no Supabase Auth — hoje não está, então não aparece. Para valer: registrar o app no Entra ID e habilitar o provedor Azure no painel (README); o botão surge sozinho, sem novo deploy.',
  },
  {
    id: 'slack',
    nome: 'Slack',
    categoria: 'Comunicação',
    descricao: 'Abrir chamado por comando e receber avisos de SLA no canal da equipe.',
    natureza: 'simulada',
    comoFunciona: 'Conectar aqui só registra a intenção. Para valer: app no Slack apontando para a API/webhooks deste produto.',
  },
  {
    id: 'teams',
    nome: 'Microsoft Teams',
    categoria: 'Comunicação',
    descricao: 'Avisos de chamado novo e SLA em risco direto no canal do Teams.',
    natureza: 'simulada',
    comoFunciona: 'Conectar aqui só registra a intenção. Para valer: webhook de entrada do Teams recebendo os disparos da aba Webhooks.',
  },
  {
    id: 'whatsapp',
    nome: 'WhatsApp oficial',
    categoria: 'Comunicação',
    descricao: 'Cliente abre e acompanha chamado pelo WhatsApp da empresa.',
    natureza: 'custo',
    comoFunciona: 'Exige número oficial e provedor (BSP) com custo por conversa. Só ligar com orçamento aprovado.',
  },
  {
    id: 'jira',
    nome: 'Jira',
    categoria: 'Produtividade',
    descricao: 'Chamado que vira tarefa de desenvolvimento, com status sincronizado.',
    natureza: 'simulada',
    comoFunciona: 'Conectar aqui só registra a intenção. Para valer: token da API do Jira + regra de automação chamando a API REST.',
  },
  {
    id: 'zapier-make',
    nome: 'Zapier / Make',
    categoria: 'Produtividade',
    descricao: 'Ligar o help desk a planilhas, CRM e outros apps sem programar.',
    natureza: 'simulada',
    comoFunciona: 'Os webhooks deste produto já servem de gatilho; falta a conta no Zapier/Make para montar o fluxo.',
  },
  {
    id: 'power-bi',
    nome: 'Power BI / planilhas',
    categoria: 'Dados',
    descricao: 'Indicadores do suporte no relatório que a gestão já usa.',
    natureza: 'simulada',
    comoFunciona: 'Hoje dá para exportar CSV nos relatórios. Conexão direta usaria a API REST com token de leitura.',
  },
];

export interface ConexaoIntegracao {
  integracaoId: string;
  conectadaEm: string;
  porQuem: string;
}

export type EstadoIntegracao =
  | 'funciona-no-app'
  | 'simulado-aqui'
  | 'parcial'
  | 'conectada-simulada'
  | 'disponivel'
  | 'requer-custo';

/** Modo em que a vitrine está sendo vista: demonstração ou conta real. */
export type ModoIntegracao = 'demo' | 'real';

/**
 * Estado honesto por modo. Nativa não é "conectada" automática: na demo,
 * API e webhooks são simulados; e-mail é parcial nos dois modos (falta
 * provedor); webhooks na conta real são parciais (envio fora do app).
 */
export function estadoIntegracao(
  item: IntegracaoCatalogo,
  conexoes: ConexaoIntegracao[],
  modo: ModoIntegracao = 'demo',
): EstadoIntegracao {
  if (item.natureza === 'nativa') {
    if (item.id === 'chat') return 'funciona-no-app';
    if (item.id === 'email') return 'parcial';
    if (modo === 'demo') return 'simulado-aqui';
    return item.id === 'webhooks' ? 'parcial' : 'funciona-no-app';
  }
  if (item.natureza === 'custo') return 'requer-custo';
  return conexoes.some((c) => c.integracaoId === item.id) ? 'conectada-simulada' : 'disponivel';
}

export const ROTULO_ESTADO_INTEGRACAO: Record<EstadoIntegracao, string> = {
  'funciona-no-app': 'Funciona no app',
  'simulado-aqui': 'Simulado aqui',
  parcial: 'Parcial',
  'conectada-simulada': 'Conectada (simulação)',
  disponivel: 'Disponível',
  'requer-custo': 'Exige custo aprovado',
};

/** Rótulo do selo com o motivo, quando "Parcial" sozinho não diz o que falta. */
export function rotuloIntegracao(item: IntegracaoCatalogo, estado: EstadoIntegracao): string {
  if (estado === 'parcial' && item.id === 'email') return 'Parcial — falta provedor';
  if (estado === 'parcial' && item.id === 'webhooks') return 'Parcial — envio fora do app';
  return ROTULO_ESTADO_INTEGRACAO[estado];
}

/** Conecta ou desconecta uma integração simulada. Nativa/custo não mudam aqui. */
export function alternarConexao(
  conexoes: ConexaoIntegracao[],
  item: IntegracaoCatalogo,
  usuario: string,
  agora: Date = new Date(),
): ConexaoIntegracao[] {
  if (item.natureza !== 'simulada') return conexoes;
  if (conexoes.some((c) => c.integracaoId === item.id))
    return conexoes.filter((c) => c.integracaoId !== item.id);
  return [...conexoes, { integracaoId: item.id, conectadaEm: agora.toISOString(), porQuem: usuario }];
}

export function resumoMarketplace(
  conexoes: ConexaoIntegracao[],
  modo: ModoIntegracao = 'demo',
): {
  total: number;
  /** Itens que funcionam de verdade neste modo (não infla o contador da aba). */
  funcionando: number;
  simuladasConectadas: number;
  /** Itens que a pessoa pode conectar aqui (simuladas) — base do contador. */
  conectaveis: number;
} {
  let funcionando = 0;
  let simuladasConectadas = 0;
  let conectaveis = 0;
  for (const item of CATALOGO_INTEGRACOES) {
    const estado = estadoIntegracao(item, conexoes, modo);
    if (estado === 'funciona-no-app') funcionando += 1;
    if (estado === 'conectada-simulada') simuladasConectadas += 1;
    if (item.natureza === 'simulada') conectaveis += 1;
  }
  return { total: CATALOGO_INTEGRACOES.length, funcionando, simuladasConectadas, conectaveis };
}
