import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  Building2,
  ClipboardCheck,
  Clock3,
  DatabaseBackup,
  GitBranch,
  MoonStar,
  Smartphone,
  FileBarChart,
  MessageCircle,
  MessagesSquare,
  Users,
  Boxes,
  CalendarClock,
  ChevronDown,
  Archive,
  ListChecks,
  Sparkles,
  Ellipsis,
  House,
  Inbox,
  Keyboard,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  MessageSquareText,
  Activity,
  CircleUserRound,
  ClipboardList,
  FileUp,
  Network,
  RotateCcw,
  ScrollText,
  Search,
  ShieldCheck,
  SquarePlus,
  Ticket,
  Webhook,
  Workflow,
  Laptop,
  type LucideIcon,
} from 'lucide-react';
import {
  ROTULO_PRIORIDADE,
  aplicarTransicao,
  ordenarChamados,
  type Anexo,
  type Artigo,
  type Categoria,
  type Chamado,
  type Filtros,
  type Prioridade,
  type ResultadoBusca,
  type Usuario,
} from './lib/domain';
import {
  aoMudarSessao,
  aplicarRetornoImplicit,
  definirCargoPessoa,
  definirNovaSenha,
  enviarFotoPerfil,
  listarFotosPerfis,
  listarPessoasCargo,
  type PessoaCargo,
  obterSessao,
  removerFotoPerfil,
  sair as sairSupabase,
  salvarNomePerfil,
  trocarSenha,
  usuarioDaSessao,
} from './lib/contaReal';
import { dataUrlParaBlob } from './lib/perfil';
import { MENSAGEM_SEM_CONEXAO, ehErroDeRede } from './lib/erros';
import {
  atalhosTeclaAtivos,
  avisosQuarentena,
  carregarVisao,
  salvarAtalhosTecla,
  salvarTema,
  salvarVisao,
  temaInicial,
  type Tema,
  type VisaoChamados,
} from './lib/armazenamento';
import { gerarNotificacoes } from './lib/notificacoes';
import {
  CONTA_SOLICITANTE,
  CONTA_TECNICO,
  HUBS_TECNICO,
  TELAS_COM_FILTRO_EMPRESA,
  TELAS_ENTRADA,
  chamadoAtivo,
  chamadosVisiveisPara,
  ehSolicitanteDoChamado,
  hubDaTela,
  type IdHub,
  podeGerenciar as podeGerenciarPapel,
  telaInicial,
  telasPermitidas,
  type TelaApp,
} from './lib/papeis';
import { aplicarEscalonamento, avaliarEscalonamento } from './lib/completude';
import {
  avisarGravacoesParciais,
  repositorioLocal,
  repositorioSupabase,
  type NovoChamadoDados,
  type Repositorio,
  type Tecnico,
} from './lib/repositorio';
import {
  chaveSessaoSupabase,
  haSessaoRealGuardada,
  limparRetornoEmailGuardado,
  retornoEmailErro,
  retornoEmailImplicit,
  retornoPkceNaUrl,
  supabaseConfigurado,
} from './lib/supabaseConfig';
import { descreverMudancas } from './lib/auditoria';
import { executarMacro, macrosVisiveisPara, type Macro } from './lib/macros';
import {
  ID_REGRA_ESCALONAMENTO,
  avaliarRegras,
  avaliarRegrasPorTempo,
  type ExecucaoRegra,
  type GatilhoRegra,
  type ResultadoRegras,
} from './lib/regras';
import { simularDisparos } from './lib/webhooks';
import type { ItemCaixa } from './lib/email'; // funções entram por import() no uso (fora do login)
import { ROTA_AJUDA, lerRotaAjuda } from './lib/helpcenter';
import { chamadoDaLinha, lerRotaPublicaOnda4, type DadosOnda4, type LinhaImportacao } from './lib/onda4';
import { hashDaRota, lerRotaApp } from './lib/rotas';
import {
  avisoPosLink,
  avaliarSenha,
  ehRotaConfirmar,
  identidadeDoToken,
  lerRetornoAuth,
  lerRotaConfirmar,
  linkPedeSenha,
  type RetornoAuth,
  type TipoLinkEmail,
} from './lib/fluxo-auth';
import { LIMITE_LOG, chavesDaDemo, definirAvisoQuota, escopoDaConta, limparEscopo, apagarEstatisticasAjuda, type Escopo } from './lib/operacao';
import { triar, registrarTriagem } from './lib/triagem';
import {
  cadastrosDaEmpresa,
  mesclarFiltrados,
  chamadosDaEmpresa,
  empresaDeChamado,
  empresaDoSolicitante,
  isolarPorEmpresa,
  nomeEmpresa,
  type FiltroEmpresa,
} from './lib/empresas';
import { equipeDoChamado, transferirChamado } from './lib/equipes';
import {
  aprovacaoDoChamado,
  bloqueioPorAprovacao,
  criarAprovacao,
  decidirEtapa,
  estadoAprovacao,
  resumoAprovacao,
  statusBloqueados,
  tipoAprovacaoDoServico,
  ROTULO_TIPO_APROVACAO,
  type Aprovacao,
  type TipoAprovacao,
} from './lib/aprovacoes';
import { alertaAoApontar, contratoDoCliente, formatarMinutos, novoApontamento } from './lib/contratos';
import { contarAguardando, conversaParaChamado, vincularChamado, type Conversa } from './lib/chat';
import { pendentesDeAprovacao } from './lib/aprovacoes';
import { ArtigoModal, Avatar, ConfirmarModal, Esqueleto, FotosPerfilProvider, MarcaIcone, Modal, SecaoRecolhivel } from './componentes';
import { baixarArquivo, focarQuandoExistir, focarTituloDaTela, pilhaEsc, prefereMenosMovimento } from './lib/util';
import { useRolouAlem } from './hooks';
import type { CentralNotificacoes as CentralNotificacoesTipo } from './telas/Notificacoes';
import { SeloSincronizacao } from './telas/SeloSincronizacao';
import { ListaContaFolha, MenuConta, type ItemConta } from './telas/MenuConta';
import { ProvedorToast, useToast } from './toast';
import { definirAvisoTeto, ehConflitoEdicao, textoListagemLimitada, type ListagemLimitada } from './lib/integridade';
import { ErroTela } from './ErroFatal';
import { TelaConfirmarEmail, TelaLogin, TelaTrocaConta, type ModoLogin } from './telas/Login';
import { TelaApresentacao, type DestinoApresentacao } from './telas/Apresentacao';
import { deveMostrarApresentacao, jaViuApresentacao, marcarApresentacaoVista } from './lib/apresentacao';
import { useOperacao } from './useOperacao';
import { ErroCampo, ResumoErros } from './formErros';
import { itensDoResumo, propsDeErro, useErrosFormulario } from './formErrosEstado';
import { agoraDoRelogio, comRelogio, useAgora, useEfeitoPorMinuto } from './relogio';
import {
  cargoEfetivo,
  cargoPorId,
  pode as podePermissao,
  podeVerTela,
  telasDoCargo,
  type CargoId,
  type Permissao,
} from './lib/permissoes';
import type { Problema } from './lib/itil'; // idem: import() no uso
import {
  aplicarRetencaoEm,
  assistenteLigado,
  atualizarOnboarding,
  correlacionarChamados,
  estadoOnboarding,
  passosVisiveis,
  type AcaoRetencao,
  type ConfigRetencao,
  type DadosOnda5,
  type GrupoCorrelacao,
} from './lib/onda5';
import { confirmarCodigoTotp, contaRealCarregada, desafioPendente, quandoContaRealCarregar } from './lib/contaReal';
import { tecnicoDoPlantaoPara } from './lib/plantao';
import {
  escolherTecnico,
  extrairMencoes,
  mesclarChamados,
  normalizarSeguidores,
  prepararDivisao,
  vincularPai,
} from './lib/fila';
import {
  acaoAguardando,
  aplicarAutoFechamento,
  aplicarLembrete,
  executarLote,
  validarSolucaoLote,
  type AcaoLote,
} from './lib/onda2';
import { carimbarAutor } from './lib/fluxo';
import { usePresenca } from './usePresenca';
import {
  artigosEfetivos,
  rascunhoDeChamado,
  registrarBuscaSemResultado,
  sentimentoDoTexto,
  registrarTarefaLoop,
  type DadosOnda3,
} from './lib/onda3';
// backup/LGPD só rodam por ação explícita: entram por import() no clique
// (fora do chunk principal).
import type { PacoteBackup } from './lib/backup';
import { deveNotificarLocal, notificarLocal, permissaoNotificacaoAtual, telaDoAtalho } from './lib/aplicativo';
import { ehHorarioUtil } from './lib/expediente';
import { apagarRascunhosLegados, donoDoRascunho, limparRascunhos } from './lib/rascunho';
import { contarAtencaoSolicitante } from './lib/solicitante';
import { PERFIS_DEMO, VERSAO_APP } from './lib/constantes';

// Telas fora do bundle inicial (code-splitting): a primeira pintura é o login.
const BaseConhecimento = lazy(() =>
  import('./telas/BaseConhecimento').then((m) => ({ default: m.BaseConhecimento })),
);
const BuscaGlobal = lazy(() =>
  import('./telas/BuscaGlobal').then((m) => ({ default: m.BuscaGlobal })),
);
// Sino e painel da fila só existem logado: fora do chunk do login/demo.
const CentralNotificacoes = lazy(() =>
  import('./telas/Notificacoes').then((m) => ({ default: m.CentralNotificacoes })),
);
const PainelFila = lazy(() => import('./telas/Fila').then((m) => ({ default: m.PainelFila })));
const Dashboard = lazy(() => import('./telas/Dashboard').then((m) => ({ default: m.Dashboard })));
const DetalheChamado = lazy(() =>
  import('./telas/DetalheChamado').then((m) => ({ default: m.DetalheChamado })),
);
const ListaChamados = lazy(() =>
  import('./telas/ListaChamados').then((m) => ({ default: m.ListaChamados })),
);
const NovoChamado = lazy(() =>
  import('./telas/NovoChamado').then((m) => ({ default: m.NovoChamado })),
);
const InicioSolicitante = lazy(() =>
  import('./telas/InicioSolicitante').then((m) => ({ default: m.InicioSolicitante })),
);
const CaixaEmail = lazy(() => import('./telas/CaixaEmail').then((m) => ({ default: m.CaixaEmail })));
const TelaMacros = lazy(() => import('./telas/Macros').then((m) => ({ default: m.TelaMacros })));
const Catalogo = lazy(() => import('./telas/Catalogo').then((m) => ({ default: m.Catalogo })));
const TelaAtivos = lazy(() => import('./telas/Ativos').then((m) => ({ default: m.TelaAtivos })));
const MeusEquipamentos = lazy(() => import('./telas/Ativos').then((m) => ({ default: m.MeusEquipamentos })));
const Automacao = lazy(() => import('./telas/Automacao').then((m) => ({ default: m.Automacao })));
const TelaExpediente = lazy(() => import('./telas/Expediente').then((m) => ({ default: m.TelaExpediente })));
const Integracoes = lazy(() => import('./telas/Integracoes').then((m) => ({ default: m.Integracoes })));
const TelaAuditoria = lazy(() => import('./telas/Auditoria').then((m) => ({ default: m.TelaAuditoria })));
const Privacidade = lazy(() => import('./telas/Privacidade').then((m) => ({ default: m.Privacidade })));
const CentralAjuda = lazy(() => import('./telas/CentralAjuda').then((m) => ({ default: m.CentralAjuda })));
// 5.0 — Onda 2
const TelaChat = lazy(() => import('./telas/Chat').then((m) => ({ default: m.TelaChat })));
const ChatSolicitante = lazy(() => import('./telas/Chat').then((m) => ({ default: m.ChatSolicitante })));
const TelaEquipes = lazy(() => import('./telas/Equipes').then((m) => ({ default: m.TelaEquipes })));
const TransferirEquipe = lazy(() => import('./telas/Equipes').then((m) => ({ default: m.TransferirEquipe })));
const TelaContratos = lazy(() => import('./telas/Contratos').then((m) => ({ default: m.TelaContratos })));
const PainelTempo = lazy(() => import('./telas/Contratos').then((m) => ({ default: m.PainelTempo })));
const TelaAprovacoes = lazy(() => import('./telas/Aprovacoes').then((m) => ({ default: m.TelaAprovacoes })));
const PainelAprovacao = lazy(() => import('./telas/Aprovacoes').then((m) => ({ default: m.PainelAprovacao })));
const TelaRelatorios = lazy(() => import('./telas/Relatorios').then((m) => ({ default: m.TelaRelatorios })));
// 6.0 — Onda 3
const TelaEmpresas = lazy(() => import('./telas/Empresas').then((m) => ({ default: m.TelaEmpresas })));
// 7.0 — Onda 4
const TelaItil = lazy(() => import('./telas/Itil').then((m) => ({ default: m.TelaItil })));
const TelaPlantao = lazy(() => import('./telas/Plantao').then((m) => ({ default: m.TelaPlantao })));
const TelaPermissoes = lazy(() => import('./telas/Permissoes').then((m) => ({ default: m.TelaPermissoes })));
const TelaBackup = lazy(() => import('./telas/Backup').then((m) => ({ default: m.TelaBackup })));
const TelaAplicativo = lazy(() => import('./telas/Aplicativo').then((m) => ({ default: m.TelaAplicativo })));
// 8.4 — Onda 4 (status/widget/CMDB/campo/importação)
const TelaStatus = lazy(() => import('./telas/Onda4').then((m) => ({ default: m.TelaStatus })));
const TelaCmdb = lazy(() => import('./telas/Onda4').then((m) => ({ default: m.TelaCmdb })));
const TelaCampo = lazy(() => import('./telas/Onda4').then((m) => ({ default: m.TelaCampo })));
const TelaImportar = lazy(() => import('./telas/Onda4').then((m) => ({ default: m.TelaImportar })));
const PaginaStatusPublica = lazy(() => import('./telas/Onda4').then((m) => ({ default: m.PaginaStatusPublica })));
const PaginaWidget = lazy(() => import('./telas/WidgetPublico').then((m) => ({ default: m.PaginaWidget })));
const AvisoIncidente = lazy(() => import('./telas/Onda4').then((m) => ({ default: m.AvisoIncidente })));
// 8.5 — Onda 5 (segurança/MFA, primeiros passos)
const TelaSeguranca = lazy(() => import('./telas/Onda5').then((m) => ({ default: m.TelaSeguranca })));
const PrimeirosPassos = lazy(() => import('./telas/Onda5').then((m) => ({ default: m.PrimeirosPassos })));
// 8.14 — perfil e configurações da conta
const TelaPerfil = lazy(() => import('./telas/Perfil').then((m) => ({ default: m.Perfil })));
const TelaCampos = lazy(() => import('./telas/Onda2').then((m) => ({ default: m.TelaCamposPersonalizados })));
const TelaRetencao = lazy(() => import('./telas/Onda5').then((m) => ({ default: m.TelaRetencao })));
const TelaAssistente = lazy(() => import('./telas/Empresas').then((m) => ({ default: m.TelaAssistente })));

// Telas que mostram prazo/SLA assinam o relógio sozinhas (relogio.tsx):
// o tique de 60 s re-renderiza só a tela aberta, não a raiz.
const AutomacaoR = comRelogio(Automacao);
const BaseConhecimentoR = comRelogio(BaseConhecimento);
const DashboardR = comRelogio(Dashboard);
const DetalheChamadoR = comRelogio(DetalheChamado);
const InicioSolicitanteR = comRelogio(InicioSolicitante);
const ListaChamadosR = comRelogio(ListaChamados);
const MeusEquipamentosR = comRelogio(MeusEquipamentos);
const PainelTempoR = comRelogio(PainelTempo);
const TelaAtivosR = comRelogio(TelaAtivos);
const TelaChatR = comRelogio(TelaChat);
const TelaContratosR = comRelogio(TelaContratos);
const TelaEmpresasR = comRelogio(TelaEmpresas);
const TelaEquipesR = comRelogio(TelaEquipes);
const TelaExpedienteR = comRelogio(TelaExpediente);
const TelaPlantaoR = comRelogio(TelaPlantao);
const TelaRelatoriosR = comRelogio(TelaRelatorios);

/** Sino: gera as notificações com a hora do relógio (SLA em risco/vencido muda com o tempo) sem re-renderizar a raiz. */
function SinoNotificacoes({
  chamados,
  tarefasLoop,
  politica,
  ...props
}: Omit<Parameters<typeof CentralNotificacoesTipo>[0], 'notificacoes' | 'agora'> & {
  chamados: Chamado[];
  tarefasLoop: DadosOnda3['tarefasLoop'];
  /** A política de SLA vale via definirPoliticaSla; entra aqui só para recalcular quando muda. */
  politica: unknown;
}) {
  const agora = useAgora();
  const notificacoes = useMemo(
    () => gerarNotificacoes(chamados, props.usuario, agora, tarefasLoop),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chamados, props.usuario, agora, politica, tarefasLoop],
  );
  return (
    <Suspense fallback={null}>
      <CentralNotificacoes {...props} notificacoes={notificacoes} agora={agora} />
    </Suspense>
  );
}

const CHAVE_USUARIO = 'helpdesk-pro-usuario';
const CHAVE_DEMO_NESTA_ABA = 'helpdesk-pro-demo-nesta-aba';
/** v8: acordeões por hub. Chave nova: quem tinha o grupo antigo aberto começa fechado. */
const CHAVE_HUBS_NAV = 'helpdesk-pro-nav-hubs-v8';
const CHAVE_EMPRESA_FILTRO = 'helpdesk-pro-empresa-filtro';
/** Perfil editado na demonstração (nome/foto por perfil de exemplo), só neste navegador. */
const CHAVE_PERFIL_DEMO = 'helpdesk-pro-perfil-demo';

interface PerfilDemoSalvo {
  nome?: string;
  fotoUrl?: string;
}

function lerPerfisDemo(): Record<string, PerfilDemoSalvo> {
  try {
    const bruto = localStorage.getItem(CHAVE_PERFIL_DEMO);
    const parsed = bruto ? (JSON.parse(bruto) as unknown) : null;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, PerfilDemoSalvo>) : {};
  } catch {
    return {};
  }
}

function salvarPerfilDemo(nomeOriginal: string, perfil: PerfilDemoSalvo) {
  try {
    const todos = lerPerfisDemo();
    if (!perfil.nome && !perfil.fotoUrl) delete todos[nomeOriginal];
    else todos[nomeOriginal] = perfil;
    localStorage.setItem(CHAVE_PERFIL_DEMO, JSON.stringify(todos));
  } catch {
    /* armazenamento cheio/bloqueado: o perfil demo vale só nesta sessão */
  }
}
const DESTAQUE_MS = 3000;

/** Autor dos comentários de automação na demonstração (no Supabase, o técnico logado assina). */
const AUTOMACAO: Usuario = { nome: 'Automação HelpDesk', papel: 'tecnico' };

type Tela = TelaApp;
type ModoAcesso = 'demo' | 'supabase';
type GatilhoEvento = Exclude<GatilhoRegra, 'sem_resposta'>;

interface ItemNav {
  tela: Tela;
  rotulo: string;
  curto?: string;
  icone: LucideIcon;
  atalho?: string;
  descricao?: string;
  /** Outras telas em que o item fica marcado (ex.: Entrada em e-mail e chat). */
  ativoEm?: Tela[];
  /** Exceção acionável (e-mail novo, chat aguardando, aprovação pendente). */
  contador?: number;
  /** Explica o contador no título (ex.: "2 chamados pedem sua atenção"). */
  dicaContador?: string;
  classe?: string;
}

function lerHubsSalvos(): Partial<Record<IdHub, boolean>> {
  try {
    const bruto: unknown = JSON.parse(localStorage.getItem(CHAVE_HUBS_NAV) ?? '{}');
    if (!bruto || typeof bruto !== 'object') return {};
    const saida: Partial<Record<IdHub, boolean>> = {};
    for (const h of HUBS_TECNICO) {
      const v = (bruto as Record<string, unknown>)[h.id];
      if (typeof v === 'boolean') saida[h.id] = v;
    }
    return saida;
  } catch {
    return {};
  }
}

function salvarHub(id: IdHub, aberto: boolean): void {
  try {
    localStorage.setItem(CHAVE_HUBS_NAV, JSON.stringify({ ...lerHubsSalvos(), [id]: aberto }));
  } catch {
    /* armazenamento cheio ou bloqueado: o acordeão só não lembra */
  }
}

/** Ferramentas: rótulo, ícone e uma linha do que fazem (menu "Mais" no celular). */
const META_TELA: Record<Tela, Omit<ItemNav, 'tela'>> = {
  inicio: { rotulo: 'Início', icone: House, descricao: 'Seus pedidos' },
  dashboard: { rotulo: 'Hoje', icone: LayoutDashboard, descricao: 'Precisa de você' },
  chamados: { rotulo: 'Chamados', icone: Ticket, descricao: 'Fila' },
  novo: { rotulo: 'Novo chamado', curto: 'Novo', icone: SquarePlus, descricao: 'Pedir ajuda' },
  conhecimento: { rotulo: 'Base de conhecimento', curto: 'Base', icone: BookOpen, descricao: 'Artigos' },
  chat: { rotulo: 'Chat ao vivo', curto: 'Chat', icone: MessagesSquare, descricao: 'Conversas' },
  equipes: { rotulo: 'Equipes e filas', curto: 'Equipes', icone: Users, descricao: 'Filas e carga' },
  aprovacoes: { rotulo: 'Aprovações', icone: ClipboardCheck, descricao: 'Em etapas' },
  contratos: { rotulo: 'Contratos e horas', curto: 'Horas', icone: Clock3, descricao: 'Saldo e alertas' },
  relatorios: { rotulo: 'Relatórios personalizados', curto: 'Relatórios', icone: FileBarChart, descricao: 'CSV e PDF' },
  conversa: { rotulo: 'Chat com a TI', curto: 'Chat', icone: MessageCircle, descricao: 'Fale com a equipe' },
  caixa: { rotulo: 'Caixa de e-mail', curto: 'E-mail', icone: Inbox, descricao: 'Viram chamados' },
  macros: { rotulo: 'Macros', icone: MessageSquareText, descricao: 'Respostas prontas' },
  catalogo: { rotulo: 'Catálogo de serviços', curto: 'Serviços', icone: LayoutGrid, descricao: 'Pedidos prontos' },
  ativos: { rotulo: 'Ativos', icone: Boxes, descricao: 'Patrimônio' },
  automacao: { rotulo: 'Automação e triagem', curto: 'Automação', icone: Workflow, descricao: 'Regras e triagem' },
  expediente: { rotulo: 'Expediente e SLA', curto: 'SLA', icone: CalendarClock, descricao: 'Horário e feriados' },
  integracoes: { rotulo: 'API e webhooks', curto: 'API', icone: Webhook, descricao: 'Integrações' },
  empresas: { rotulo: 'Empresas', icone: Building2, descricao: 'Clientes separados' },
  itil: { rotulo: 'Problemas e mudanças', curto: 'ITIL', icone: GitBranch, descricao: 'Causa e mudanças' },
  plantao: { rotulo: 'Escala de plantão', curto: 'Plantão', icone: MoonStar, descricao: 'Fora do expediente' },
  permissoes: { rotulo: 'Cargos e permissões', curto: 'Cargos', icone: ShieldCheck, descricao: 'Quem pode o quê' },
  backup: { rotulo: 'Backup e restauração', curto: 'Backup', icone: DatabaseBackup, descricao: 'Arquivo e histórico' },
  aplicativo: { rotulo: 'Aplicativo', icone: Smartphone, descricao: 'Instalar e avisos' },
  auditoria: { rotulo: 'Auditoria', icone: ScrollText, descricao: 'Quem fez o quê' },
  equipamentos: { rotulo: 'Meus equipamentos', curto: 'Equipamentos', icone: Laptop, descricao: 'O que está com você' },
  privacidade: { rotulo: 'Meus dados', icone: ShieldCheck, descricao: 'Levar ou apagar' },
  status: { rotulo: 'Página de status', curto: 'Status', icone: Activity, descricao: 'Serviços e incidentes' },
  campo: { rotulo: 'Serviço em campo', curto: 'Campo', icone: ClipboardList, descricao: 'Ordens e agenda' },
  cmdb: { rotulo: 'CMDB e impacto', curto: 'CMDB', icone: Network, descricao: 'Dependências' },
  importar: { rotulo: 'Importar por CSV', curto: 'Importar', icone: FileUp, descricao: 'Com prévia' },
  seguranca: { rotulo: 'Segurança da conta', curto: 'Segurança', icone: ShieldCheck, descricao: 'Duas etapas' },
  perfil: { rotulo: 'Meu perfil', curto: 'Perfil', icone: CircleUserRound, descricao: 'Foto, nome e senha' },
  campos: { rotulo: 'Campos do chamado', curto: 'Campos', icone: ListChecks, descricao: 'Informações extras' },
  retencao: { rotulo: 'Retenção de dados', curto: 'Retenção', icone: Archive, descricao: 'Fechados antigos' },
  assistente: { rotulo: 'Assistente local', curto: 'Assistente', icone: Sparkles, descricao: 'Por empresa' },
};

const ATALHOS_TECNICO: [string, string][] = [
  ['/', 'Focar a busca da fila de chamados'],
  ['n', 'Novo chamado'],
  ['d', 'Hoje (painel do dia)'],
  ['c', 'Chamados'],
  ['e', 'Entrada (e-mail e chat)'],
  ['k', 'Base de conhecimento'],
  ['1', 'Chamados em lista'],
  ['2', 'Chamados em quadro (kanban)'],
  ['Ctrl + K', 'Busca rápida (chamados e artigos)'],
  ['?', 'Abrir esta ajuda'],
  ['Esc', 'Fechar janela / voltar'],
];

const ATALHOS_SOLICITANTE: [string, string][] = [
  ['n', 'Novo chamado'],
  ['m', 'Início (meus chamados)'],
  ['k', 'Ajuda (base de conhecimento)'],
  ['Ctrl + K', 'Busca rápida (meus chamados e artigos)'],
  ['?', 'Abrir esta ajuda'],
  ['Esc', 'Fechar janela / voltar'],
];

function ehCampoDeTexto(alvo: EventTarget | null): boolean {
  return alvo instanceof HTMLElement && Boolean(alvo.closest('input, textarea, select, [contenteditable="true"]'));
}

function mensagemErro(e: unknown, simples = true): string {
  // Rede caiu: nem técnico nem solicitante ganham com "Load failed" cru.
  if (ehErroDeRede(e)) return MENSAGEM_SEM_CONEXAO;
  const texto = e instanceof Error ? e.message : 'Ocorreu um erro inesperado.';
  // Técnico precisa do detalhe (ex.: qual SQL rodar); solicitante, não.
  if (!simples) return texto;
  console.error(e);
  if (/supabase|\.sql/i.test(texto)) return 'Este recurso ainda não está ativado. Nada foi alterado; fale com a equipe de suporte.';
  if (/sessão inválida/i.test(texto)) return 'Sua entrada expirou. Entre de novo.';
  if (/dados inválidos/i.test(texto)) return 'Não deu para salvar. Nada foi alterado; confira e tente de novo.';
  if (/assinar arquivo|url assinada/i.test(texto)) return 'Não deu para preparar o arquivo. Tente de novo.';
  return texto;
}

/** Substitui (ou insere no topo) o chamado na lista. */
function inserirOuSubstituir(lista: Chamado[], c: Chamado): Chamado[] {
  return lista.some((x) => x.id === c.id) ? lista.map((x) => (x.id === c.id ? c : x)) : [c, ...lista];
}

/** Acrescenta um evento ao histórico do chamado. */
function comEvento(c: Chamado, descricao: string): Chamado {
  const agora = new Date();
  const iso = agora.toISOString();
  return {
    ...c,
    atualizadoEm: iso,
    historico: [...c.historico, { id: `ev-${agora.getTime()}-${c.historico.length}-o2`, descricao, criadoEm: iso }],
  };
}

function baixarJson(nome: string, dados: unknown): void {
  baixarArquivo(nome, JSON.stringify(dados, null, 2), 'application/json');
}

export default function App() {
  return (
    <ProvedorToast>
      <Roteador />
    </ProvedorToast>
  );
}

/** Rota pública da central de ajuda (#/ajuda) antes de qualquer login. */
function Roteador() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const aoMudar = () => setHash(window.location.hash);
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);
  const rotaPublica = lerRotaPublicaOnda4(hash);
  if (rotaPublica) {
    return (
      <Suspense
        fallback={
          <div className="carregando-tela" role="status">
            <MarcaIcone />
            Carregando…
          </div>
        }
      >
        {rotaPublica === 'status' ? <PaginaStatusPublica /> : <PaginaWidget />}
      </Suspense>
    );
  }
  const rota = lerRotaAjuda(hash);
  if (rota) {
    return (
      <Suspense
        fallback={
          <div className="carregando-tela" role="status">
            <MarcaIcone />
            Carregando…
          </div>
        }
      >
        <CentralAjuda artigoId={rota.artigoId} />
      </Suspense>
    );
  }
  return <Aplicacao />;
}

/**
 * Criar/definir senha pelo link do e-mail (convite ou recuperação), no
 * padrão único de erro: resumo focável + erro junto ao campo, some ao
 * corrigir, nada apagado. Erro do servidor (link expirado) fica abaixo.
 */
function FormularioNovaSenha({
  convite,
  salvando,
  erroServidor,
  onSalvar,
  onCancelar,
}: {
  convite: boolean;
  salvando: boolean;
  erroServidor: string;
  onSalvar: (novaSenha: string) => void;
  onCancelar: () => void;
}) {
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const forca = avaliarSenha(novaSenha);
  const regras = useMemo(
    () => ({
      nova: (v: string) => (avaliarSenha(v).nivel === 0 ? avaliarSenha(v).rotulo : null),
      confirmar: (v: string) => (v !== novaSenha ? 'As duas senhas não são iguais. Confira e tente de novo.' : null),
    }),
    [novaSenha],
  );
  const { erros, validarTodos, aoMudar, aoSair } = useErrosFormulario(regras);
  const [sinalResumo, setSinalResumo] = useState(0);
  return (
    <form
      className="login-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const problemas = validarTodos({ nova: novaSenha, confirmar: confirmarSenha });
        if (problemas.nova || problemas.confirmar) {
          setSinalResumo((n) => n + 1);
          return;
        }
        onSalvar(novaSenha);
      }}
    >
      <ResumoErros
        itens={itensDoResumo(erros, [
          { campo: 'nova', idCampo: 'nova-senha' },
          { campo: 'confirmar', idCampo: 'confirmar-senha' },
        ])}
        focarSinal={sinalResumo}
      />
      <label>
        Nova senha
        <input
          maxLength={128}
          type="password"
          value={novaSenha}
          {...propsDeErro('nova-senha', erros.nova)}
          onChange={(e) => { setNovaSenha(e.target.value); aoMudar('nova', e.target.value); }}
          onBlur={(e) => aoSair('nova', e.target.value)}
          autoComplete="new-password"
          autoFocus
        />
        <span className="forca-senha" aria-live="polite">
          <span className="forca-senha-trilha"><span className={`forca-senha-barra nivel-${forca.nivel}`} /></span>
          <small className="texto-suave">{novaSenha ? forca.rotulo : 'Mínimo de 8 caracteres.'}</small>
        </span>
        <ErroCampo idCampo="nova-senha" erro={erros.nova} />
      </label>
      <label>
        Repita a nova senha
        <input
          maxLength={128}
          type="password"
          value={confirmarSenha}
          {...propsDeErro('confirmar-senha', erros.confirmar)}
          onChange={(e) => { setConfirmarSenha(e.target.value); aoMudar('confirmar', e.target.value); }}
          onBlur={(e) => aoSair('confirmar', e.target.value)}
          autoComplete="new-password"
        />
        <ErroCampo idCampo="confirmar-senha" erro={erros.confirmar} />
      </label>
      {erroServidor && <p className="erro" role="alert">{erroServidor}</p>}
      <button type="submit" className="botao-primario" disabled={salvando}>{salvando ? 'Salvando…' : convite ? 'Criar senha e entrar' : 'Salvar nova senha'}</button>
      <button type="button" className="link-discreto" onClick={onCancelar}>
        Cancelar e sair
      </button>
    </form>
  );
}

function Aplicacao() {
  const notificar = useToast();
  const [tema, setTema] = useState<Tema>(temaInicial);
  const [usuarioDemoInicial] = useState<Usuario | null>(() => {
    try {
      const salvo = localStorage.getItem(CHAVE_USUARIO);
      return salvo ? (JSON.parse(salvo) as Usuario) : null;
    } catch {
      return null;
    }
  });
  const [usuario, setUsuario] = useState<Usuario | null>(usuarioDemoInicial);
  const erroDe = useCallback((e: unknown) => mensagemErro(e, usuario?.papel !== 'tecnico'), [usuario?.papel]);
  const [modoAcesso, setModoAcesso] = useState<ModoAcesso | null>(
    usuarioDemoInicial ? 'demo' : null,
  );
  // Mesmo com demo salva, espera a leitura da sessão real: evita mostrar a
  // demo por um instante e trocar para a conta real logo em seguida.
  // Sem sessão real guardada (nem retorno de link/PKCE na URL), o login
  // aparece na hora: o cliente Supabase só é baixado quando a conta real
  // for usada (lib/contaReal.ts).
  const [verificandoSessao, setVerificandoSessao] = useState(
    () => supabaseConfigurado && (haSessaoRealGuardada() || Boolean(retornoEmailImplicit) || retornoPkceNaUrl()),
  );
  /** Criar senha pelo link do e-mail: convite (sem senha) ou recuperação. */
  const [definirSenha, setDefinirSenha] = useState<'convite' | 'recuperacao' | null>(null);
  /** Link de e-mail de outra conta que a sessão aberta: escolha explícita. */
  const [trocaConta, setTrocaConta] = useState<{ emailAtual: string; emailLink: string | null } | null>(null);
  const [carregandoTroca, setCarregandoTroca] = useState(false);
  const [erroTroca, setErroTroca] = useState('');
  /** Como a tela de login abre depois de um link que não concluiu. */
  const [entradaLogin, setEntradaLogin] = useState<{ erro: RetornoAuth; email: string; modo: ModoLogin } | null>(
    retornoEmailErro
      ? { erro: retornoEmailErro, email: '', modo: retornoEmailErro.acao === 'recuperar-senha' ? 'recuperar' : 'entrar' }
      : null,
  );
  /**
   * Apresentação de boas-vindas (8.19): três slides antes do cadastro,
   * só na primeira visita à raiz e sem fluxo de e-mail no meio. Quem já
   * viu, quem tem sessão guardada (verificandoSessao segura a tela) e
   * quem chega por link direto nunca fica preso nela.
   */
  const [apresentacaoPendente, setApresentacaoPendente] = useState(() =>
    deveMostrarApresentacao({
      // Sessão real guardada também conta como "já tem conta": mesmo se
      // ela tiver expirado, quem volta vai direto ao login, sem slides.
      logado: Boolean(usuarioDemoInicial) || haSessaoRealGuardada(),
      jaViu: jaViuApresentacao(localStorage),
      hash: window.location.hash,
      fluxoEmail: Boolean(retornoEmailErro || retornoEmailImplicit || retornoPkceNaUrl()),
    }),
  );
  /** Para onde a apresentação leva ao concluir/pular (cadastro, login ou demo aberta). */
  const [destinoApresentacao, setDestinoApresentacao] = useState<DestinoApresentacao | null>(null);
  // Entrou (demo ou conta real) sem passar pelos slides — ex.: link de
  // e-mail: a apresentação não aparece depois, ao sair (a marca é relida
  // na renderização da tela de entrada, abaixo).
  useEffect(() => {
    if (usuario) marcarApresentacaoVista(localStorage);
  }, [usuario]);
  /**
   * Enquanto um link de e-mail não conclui (implícito capturado ou rota
   * #/confirmar), a sessão NÃO entra sozinha: convite/recuperação precisam
   * criar a senha antes, e outra conta aberta exige escolha explícita.
   */
  const segurandoRetornoRef = useRef(
    Boolean(retornoEmailImplicit) || ehRotaConfirmar(window.location.hash),
  );
  const [hashAtual, setHashAtual] = useState(() => window.location.hash);
  useEffect(() => {
    const aoMudar = () => {
      // Link de confirmação colado com o app já aberto também segura a sessão.
      if (ehRotaConfirmar(window.location.hash)) segurandoRetornoRef.current = true;
      setHashAtual(window.location.hash);
    };
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);
  /** Desafio MFA pendente: sessão real com autenticador, ainda sem o código. */
  const [desafioMfa, setDesafioMfa] = useState<{ factorId: string; nome: string } | null>(null);
  const [codigoMfa, setCodigoMfa] = useState('');
  const [erroMfa, setErroMfa] = useState('');
  const [confirmandoMfa, setConfirmandoMfa] = useState(false);
  /** Checagem MFA falhou (rede/timeout): fail-closed, tela de tentar de novo. */
  const [erroVerificacaoMfa, setErroVerificacaoMfa] = useState(false);
  /** Conta real desativada: não carrega dado nenhum, só a tela de bloqueio. */
  const [contaDesativada, setContaDesativada] = useState(false);
  const sessaoPendenteMfa = useRef<Awaited<ReturnType<typeof obterSessao>>>(null);
  const aplicarSessaoRef = useRef<((s: Awaited<ReturnType<typeof obterSessao>>, evento?: string) => Promise<void>) | null>(null);
  const concluirLinkEmailRef = useRef<
    ((sessao: NonNullable<Awaited<ReturnType<typeof obterSessao>>>, tipoLink: TipoLinkEmail) => void) | null
  >(null);
  const processarRetornoRef = useRef<
    ((sessaoAtual: Awaited<ReturnType<typeof obterSessao>>, forcar?: boolean) => Promise<void>) | null
  >(null);
  const [erroNovaSenha, setErroNovaSenha] = useState('');
  const [salvandoSenha, setSalvandoSenha] = useState(false);
  const repositorioBase: Repositorio =
    modoAcesso === 'supabase' && repositorioSupabase ? repositorioSupabase : repositorioLocal;
  // "Salvo, mas X falhou" (conta real, depois do ponto de não-retorno) vira
  // aviso visível em qualquer gravação — nunca erro que convide a repetir.
  const repositorio: Repositorio = useMemo(
    () => avisarGravacoesParciais(repositorioBase, (aviso) => notificar(aviso, 'erro')),
    [repositorioBase, notificar],
  );
  const modoAcessoRef = useRef(modoAcesso);
  useEffect(() => { modoAcessoRef.current = modoAcesso; }, [modoAcesso]);
  /** Invalida aplicações de sessão antigas quando a pessoa sai ou escolhe demo. */
  const geracaoSessao = useRef(0);
  const [chamados, setChamados] = useState<Chamado[]>([]);
  const chamadosRef = useRef(chamados);
  useEffect(() => { chamadosRef.current = chamados; }, [chamados]);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [tentativaCarga, setTentativaCarga] = useState(0);
  /** Conta real com mais chamados que o teto da listagem: aviso permanente enquanto durar. */
  const [listagemLimitada, setListagemLimitada] = useState<ListagemLimitada | null>(null);
  const [tecnicos, setTecnicos] = useState<Tecnico[]>([]);
  /** Fotos de perfil por nome vindas do servidor (conta real), com o dono da busca. */
  const [fotosServidor, setFotosServidor] = useState<{ uid: string; fotos: Record<string, string> } | null>(null);
  /** Pessoas e cargos do servidor (tela de permissões, conta real). */
  const [pessoasServidor, setPessoasServidor] = useState<{ uid: string; lista: PessoaCargo[] } | null>(null);
  const [erroPessoasServidor, setErroPessoasServidor] = useState<string | null>(null);
  const [recargaPessoas, setRecargaPessoas] = useState(0);
  const [artigos, setArtigos] = useState<Artigo[]>([]);
  const [tela, setTela] = useState<Tela>(() => {
    const destino = usuarioDemoInicial ? telaDoAtalho(window.location.hash, usuarioDemoInicial.papel) : null;
    if (destino) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      return destino;
    }
    // Rota persistente: recarregar/link direto mantém a tela (rodada 3 nº 37).
    const rota = lerRotaApp(window.location.hash);
    if (rota?.tela && usuarioDemoInicial) return rota.tela;
    return usuarioDemoInicial ? telaInicial(usuarioDemoInicial.papel) : 'dashboard';
  });
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  /** Código do detalhe pedido pela rota, resolvido quando os chamados carregam. */
  const [codigoRota, setCodigoRota] = useState<string | null>(() => lerRotaApp(window.location.hash)?.chamadoCodigo ?? null);
  /** true enquanto aplicamos uma rota vinda do hash (não empurra histórico de novo). */
  const aplicandoRota = useRef(false);
  const [artigoAbertoId, setArtigoAbertoId] = useState<string | null>(null);
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [atalhosAbertos, setAtalhosAbertos] = useState(false);
  const [atalhosTecla, setAtalhosTecla] = useState(atalhosTeclaAtivos);
  const [maisAberto, setMaisAberto] = useState(false);
  const [confirmarExemplos, setConfirmarExemplos] = useState(false);
  /** Serviço pré-escolhido ao entrar no catálogo por um atalho (ex.: tela inicial do solicitante). */
  const [servicoInicial, setServicoInicial] = useState<string | null>(null);
  /** Equipamento pré-selecionado no Novo chamado (Meus equipamentos → "sobre ele"). */
  const [ativoInicial, setAtivoInicial] = useState<string | null>(null);
  /** Acordeões da barra lateral: fechados por padrão; o hub da tela ativa abre sozinho. */
  const [hubsAbertos, setHubsAbertos] = useState<Partial<Record<IdHub, boolean>>>(lerHubsSalvos);
  const [hubAutoAberto, setHubAutoAberto] = useState<IdHub | null>(null);
  /** Multi-empresa: empresa selecionada pelo técnico ('todas' = operação inteira). */
  const [empresaFiltro, setEmpresaFiltro] = useState<FiltroEmpresa>(
    () => localStorage.getItem(CHAVE_EMPRESA_FILTRO) || 'todas',
  );
  const filtrarEmpresa = useCallback((filtro: FiltroEmpresa) => {
    setEmpresaFiltro(filtro);
    localStorage.setItem(CHAVE_EMPRESA_FILTRO, filtro);
    setSelecionadoId(null);
  }, []);
  const [visao, setVisao] = useState<VisaoChamados>(carregarVisao);
  /** Recorte vindo de outra tela (ex.: "Ver os outros N" de Hoje); a fila consome e limpa. */
  const [filtroFilaInicial, setFiltroFilaInicial] = useState<Filtros | null>(null);
  /** Chamado recém-criado/atualizado nesta aba, destacado por alguns segundos na fila. */
  const [destacadoId, setDestacadoId] = useState<string | null>(null);
  const timerDestaque = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const rolou = useRolouAlem(600);
  /** Chamados que esta aba acabou de alterar (evita toast do eco do Realtime). */
  const meusIds = useRef(new Map<string, number>());
  /** Uso do assistente já auditado nesta sessão (onda 5, sem repetir). */
  const assistenteUsadoRef = useRef(new Set<string>());

  const escopo: Escopo = modoAcesso === 'supabase' ? escopoDaConta(usuario?.id ?? 'anon') : 'demo';
  /** Chamados com aviso não lido (vem do sininho) — contador do Início do solicitante. */
  const [chamadosComAvisoNovo, setChamadosComAvisoNovo] = useState<string[]>([]);
  /** Dono dos rascunhos desta aba (escopo + pessoa). */
  const donoRascunho = usuario ? donoDoRascunho(escopo, usuario) : '';
  // Migração (até 8.15.1): rascunho antigo sem dono não aparece para ninguém.
  useEffect(() => apagarRascunhosLegados(), []);
  const { op, opRef, atualizar: atualizarOp, auditar, restaurar: restaurarOp, estadoBackend, tentarAgora: tentarSyncAgora } = useOperacao(escopo, usuario, {
    contaReal: modoAcesso === 'supabase',
    aoAvisar: (mensagem) => notificar(mensagem, 'info'),
  });

  // Lista de pessoas no teto de segurança (20.000) avisa — nunca some calada.
  useEffect(() => {
    definirAvisoTeto((mensagem) => notificar(mensagem, 'info'));
    return () => definirAvisoTeto(null);
  }, [notificar]);

  // Storage cheio avisa (não falha em silêncio).
  useEffect(() => {
    definirAvisoQuota(() =>
      notificar('Armazenamento do navegador cheio: a última alteração ficou só nesta sessão. Exporte um backup e libere espaço.', 'erro'),
    );
    return () => definirAvisoQuota(null);
  }, [notificar]);

  useEffect(() => {
    const avisar = () =>
      notificar('Nova versão do HelpDesk Pro disponível. Recarregue a página para atualizar.', 'info', {
        rotulo: 'Recarregar',
        onClick: () => window.location.reload(),
      });
    window.addEventListener('helpdesk-nova-versao', avisar);
    return () => window.removeEventListener('helpdesk-nova-versao', avisar);
  }, [notificar]);

  // Tema
  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    salvarTema(tema);
  }, [tema]);

  // Relógio (SLA ao vivo): fora da raiz (relogio.tsx). Só as telas que
  // mostram prazo assinam o tique; os motores por tempo usam useEfeitoPorMinuto.

  // Sessão real (Supabase). Se a pessoa escolheu a demonstração nesta aba,
  // um login feito em outra aba não troca o modo no meio do uso. Sem essa
  // escolha explícita (ex.: link de confirmação de e-mail), a sessão real entra.
  useEffect(() => {
    if (!supabaseConfigurado) return;
    let ativo = true;
    const limparDados = () => {
      setChamados([]);
      setTecnicos([]);
      setArtigos([]);
      setSelecionadoId(null);
      setArtigoAbertoId(null);
      setBuscaAberta(false);
      setTela('dashboard');
    };
    // Dedupe: refresh de token / sessão inicial do MESMO usuário não reaplica
    // (antes zerava chamados/tela a cada ~1h e nada recarregava, porque
    // idUsuario não mudava). Só troca de usuário ou login novo reaplica.
    let usuarioAplicado: string | null = null;
    const aplicar = async (sessao: Awaited<ReturnType<typeof obterSessao>>, evento?: string) => {
      if (segurandoRetornoRef.current) {
        if (sessao) sessaoPendenteMfa.current = sessao;
        return;
      }
      const geracao = geracaoSessao.current;
      if (sessao && usuarioAplicado === sessao.user.id && modoAcessoRef.current === 'supabase' &&
          (evento === 'TOKEN_REFRESHED' || evento === 'INITIAL_SESSION' || evento === undefined)) {
        return;
      }
      if (!sessao) {
        usuarioAplicado = null;
        if (ativo && modoAcessoRef.current === 'supabase') {
          limparDados();
          setDestinoApresentacao(null);
          setModoAcesso(null);
          setUsuario(null);
        }
        return;
      }
      if (
        modoAcessoRef.current === 'demo' &&
        sessionStorage.getItem(CHAVE_DEMO_NESTA_ABA) === '1'
      ) {
        return;
      }
      // Recuperação de senha: guarda a sessão e NÃO carrega dado nenhum;
      // depois de definir a senha, a sessão passa pela checagem MFA normal
      // (antes, recovery pulava o MFA e entrava direto — auditoria onda 3).
      if (evento === 'PASSWORD_RECOVERY') {
        sessaoPendenteMfa.current = sessao;
        setDefinirSenha('recuperacao');
        return;
      }
      // MFA: conta com autenticador verificado só entra depois do código.
      // A sessão fica guardada e o app não carrega dado nenhum antes disso.
      // Falha na checagem é fail-closed: tela de tentar de novo, sem entrar.
      let desafio: Awaited<ReturnType<typeof desafioPendente>>;
      try {
        desafio = await desafioPendente();
      } catch {
        if (!ativo || geracao !== geracaoSessao.current) return;
        sessaoPendenteMfa.current = sessao;
        setErroVerificacaoMfa(true);
        return;
      }
      if (!ativo || geracao !== geracaoSessao.current) return;
      if (desafio) {
        sessaoPendenteMfa.current = sessao;
        setDesafioMfa(desafio);
        return;
      }
      setErroVerificacaoMfa(false);
      setDesafioMfa(null);
      sessaoPendenteMfa.current = null;
      const u = await usuarioDaSessao(sessao);
      if (!ativo || geracao !== geracaoSessao.current) return;
      if (
        modoAcessoRef.current === 'demo' &&
        sessionStorage.getItem(CHAVE_DEMO_NESTA_ABA) === '1'
      ) {
        return;
      }
      if (u.ativo === false) {
        // Desativada não entra: sem usuário aplicado, sem carga de dados e
        // sem sincronizar o espelho local desta conta.
        limparDados();
        setContaDesativada(true);
        return;
      }
      setContaDesativada(false);
      usuarioAplicado = sessao.user.id;
      localStorage.removeItem(CHAVE_USUARIO);
      sessionStorage.removeItem(CHAVE_DEMO_NESTA_ABA);
      limparEscopo(escopoDaConta('legado')); // apaga chaves genéricas antigas
      limparDados();
      const rota = lerRotaApp(window.location.hash);
      if (rota?.chamadoCodigo) setCodigoRota(rota.chamadoCodigo);
      setTela(telaDoAtalho(window.location.hash, u.papel) ?? rota?.tela ?? telaInicial(u.papel));
      setModoAcesso('supabase');
      setUsuario(u);
    };
    aplicarSessaoRef.current = aplicar;

    // Link de e-mail concluiu (implícito ou token_hash): convite e
    // recuperação criam a senha antes de entrar; os demais entram direto
    // com o aviso do que foi confirmado.
    const concluirLinkEmail = (sessao: NonNullable<Awaited<ReturnType<typeof obterSessao>>>, tipoLink: TipoLinkEmail) => {
      sessionStorage.removeItem(CHAVE_DEMO_NESTA_ABA);
      localStorage.removeItem(CHAVE_USUARIO);
      if (linkPedeSenha(tipoLink)) {
        sessaoPendenteMfa.current = sessao;
        setDefinirSenha(tipoLink === 'invite' ? 'convite' : 'recuperacao');
        return;
      }
      segurandoRetornoRef.current = false;
      notificar(avisoPosLink(tipoLink));
      void aplicar(sessao).catch(() => undefined);
    };
    concluirLinkEmailRef.current = concluirLinkEmail;

    const processarRetornoImplicit = async (
      sessaoAtual: Awaited<ReturnType<typeof obterSessao>>,
      forcar = false,
    ) => {
      const retorno = retornoEmailImplicit;
      if (!retorno) return;
      const identidade = identidadeDoToken(retorno.accessToken);
      if (!forcar && sessaoAtual && identidade.id && sessaoAtual.user.id !== identidade.id) {
        // Outra conta aberta neste navegador: nunca troca em silêncio.
        sessaoPendenteMfa.current = sessaoAtual;
        setTrocaConta({
          emailAtual: sessaoAtual.user.email ?? 'conta atual',
          emailLink: identidade.email,
        });
        return;
      }
      try {
        const sessao = await aplicarRetornoImplicit(retorno);
        limparRetornoEmailGuardado();
        setTrocaConta(null);
        concluirLinkEmail(sessao, retorno.tipoLink);
      } catch {
        limparRetornoEmailGuardado();
        setTrocaConta(null);
        segurandoRetornoRef.current = false;
        setEntradaLogin({
          erro: lerRetornoAuth('#error=access_denied&error_code=otp_expired'),
          email: identidade.email ?? '',
          modo: 'entrar',
        });
        // A sessão que já estava aberta continua valendo.
        if (sessaoAtual) void aplicar(sessaoAtual).catch(() => undefined);
      }
    };
    processarRetornoRef.current = processarRetornoImplicit;

    // Liga a conta real: lê a sessão guardada e assina as mudanças. Roda na
    // abertura só se há o que restaurar (sessão guardada, retorno de link ou
    // PKCE); senão, espera o chunk da conta real chegar (login real
    // começado nesta aba) ou outra aba gravar uma sessão — a demo e o login
    // não baixam o cliente Supabase à toa.
    let cancelar: (() => void) | null = null;
    const iniciar = () => {
      if (cancelar || !ativo) return;
      cancelar = () => undefined;
      obterSessao()
        .then(async (sessaoAtual) => {
          if (retornoEmailImplicit) await processarRetornoImplicit(sessaoAtual);
          else await aplicar(sessaoAtual);
        })
        .catch(() => undefined)
        .finally(() => ativo && setVerificandoSessao(false));
      cancelar = aoMudarSessao((s, evento) => {
        if (evento === 'PASSWORD_RECOVERY' && !segurandoRetornoRef.current) setDefinirSenha('recuperacao');
        // Fora do callback do Supabase para evitar deadlock com chamadas ao cliente.
        setTimeout(() => void aplicar(s, evento).catch(() => undefined), 0);
      });
    };
    const chaveSessao = chaveSessaoSupabase();
    const aoGravarOutraAba = (e: StorageEvent) => {
      if (chaveSessao && e.key === chaveSessao && e.newValue) iniciar();
    };
    let pararDeEsperar: (() => void) | null = null;
    if (contaRealCarregada() || haSessaoRealGuardada() || retornoEmailImplicit || retornoPkceNaUrl()) iniciar();
    else {
      pararDeEsperar = quandoContaRealCarregar(iniciar);
      window.addEventListener('storage', aoGravarOutraAba);
    }
    return () => {
      ativo = false;
      cancelar?.();
      pararDeEsperar?.();
      window.removeEventListener('storage', aoGravarOutraAba);
    };
    // notificar é estável (useCallback no ProvedorToast): roda uma vez.
  }, [notificar]);

  // Carga inicial de dados
  const idUsuario = usuario ? (usuario.id ?? usuario.nome) : null;
  useEffect(() => {
    if (!idUsuario) return;
    let ativo = true;
    setCarregando(true);
    setErroCarga(null);
    Promise.all([repositorio.listarChamados(), repositorio.listarTecnicos(), repositorio.listarArtigos()])
      .then(([c, t, a]) => {
        if (!ativo) return;
        setChamados(c);
        setListagemLimitada(repositorio.listagemLimitada?.() ?? null);
        setTecnicos(t);
        setArtigos(a);
        for (const aviso of avisosQuarentena()) notificar(aviso, 'erro');
      })
      .catch((e) => {
        if (!ativo) return;
        setErroCarga(erroDe(e));
        notificar(erroDe(e), 'erro');
      })
      .finally(() => ativo && setCarregando(false));
    return () => {
      ativo = false;
    };
  }, [idUsuario, modoAcesso, notificar, repositorio, tentativaCarga, erroDe]);

  // Fotos de perfil (v8.14): conta real busca as URLs assinadas de quem o
  // RLS deixa ver; demo usa só a foto local do perfil de exemplo. O mapa
  // exibido é derivado — troca de usuário nunca mostra foto do anterior.
  const uidReal = modoAcesso === 'supabase' ? (usuario?.id ?? null) : null;
  useEffect(() => {
    if (!uidReal) return;
    let ativo = true;
    listarFotosPerfis()
      .then((fotos) => {
        if (ativo) setFotosServidor({ uid: uidReal, fotos });
      })
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, [uidReal]);
  // Cargos do servidor só quando a tela de permissões abre na conta real:
  // a lista mostra perfis.cargo, nunca atribuição local por nome.
  useEffect(() => {
    if (!uidReal || tela !== 'permissoes') return;
    let ativo = true;
    listarPessoasCargo()
      .then((lista) => {
        if (!ativo) return;
        setPessoasServidor({ uid: uidReal, lista });
        setErroPessoasServidor(null);
      })
      .catch((e) => {
        if (!ativo) return;
        setPessoasServidor(null);
        setErroPessoasServidor(e instanceof Error ? e.message : 'Não foi possível carregar as pessoas do servidor.');
      });
    return () => {
      ativo = false;
    };
  }, [uidReal, tela, recargaPessoas]);

  async function trocarCargoServidor(pessoa: PessoaCargo, cargo: CargoId) {
    // Rejeita com a mensagem honesta (v20 pendente, não-admin etc.) para a
    // tela mostrar sem fingir sucesso nem gravar atribuição local.
    const confirmada = await definirCargoPessoa(pessoa.id, cargo);
    setPessoasServidor((atual) =>
      atual
        ? { ...atual, lista: atual.lista.map((x) => (x.id === confirmada.id ? confirmada : x)) }
        : atual,
    );
    auditar('cargos.alterar', confirmada.nome, `cargo no servidor agora é ${confirmada.cargo}`);
  }

  const fotosPerfis: Record<string, string> =
    modoAcesso === 'supabase'
      ? {
          ...(fotosServidor && fotosServidor.uid === uidReal ? fotosServidor.fotos : {}),
          ...(usuario?.fotoUrl ? { [usuario.nome]: usuario.fotoUrl } : {}),
        }
      : usuario?.fotoUrl
        ? { [usuario.nome]: usuario.fotoUrl }
        : {};

  // ---- Perfil da conta (v8.14) ----
  // Nome original do perfil de exemplo (chave do perfil salvo na demo).
  function nomeOriginalDemo(u: Usuario): string {
    return PERFIS_DEMO.find((x) => x.cargo === u.cargo && x.papel === u.papel)?.nome ?? u.nome;
  }

  async function salvarNomeDoPerfil(nome: string) {
    if (!usuario) throw new Error('Sessão inválida.');
    if (modoAcesso === 'supabase') {
      await salvarNomePerfil(nome);
      setUsuario({ ...usuario, nome });
      auditar('config.alterar', 'perfil', 'alterou o nome de exibição');
      // Os chamados guardam o nome antigo até recarregar; o recorte por id
      // (ehSolicitanteDoChamado) já mantém os próprios visíveis, e a
      // recarga traz o nome novo também para solicitante/técnico nas listas.
      try {
        const [c, t] = await Promise.all([repositorio.listarChamados(), repositorio.listarTecnicos()]);
        setChamados(c);
        setListagemLimitada(repositorio.listagemLimitada?.() ?? null);
        setTecnicos(t);
      } catch { /* nome salvo vale; as listas atualizam na próxima carga */ }
      return;
    }
    // Demo: renomeia também nos chamados locais, senão a solicitante
    // perderia os próprios chamados (o recorte da demo é pelo nome).
    const antigo = usuario.nome;
    if (antigo !== nome && repositorio.substituirTodos) {
      const renomeados = chamadosRef.current.map((c) => ({
        ...c,
        solicitante: c.solicitante === antigo ? nome : c.solicitante,
        tecnico: c.tecnico === antigo ? nome : c.tecnico,
        comentarios: c.comentarios.map((cm) => (cm.autor === antigo ? { ...cm, autor: nome } : cm)),
      }));
      setChamados(await repositorio.substituirTodos(renomeados));
    }
    const atualizado = { ...usuario, nome };
    setUsuario(atualizado);
    localStorage.setItem(CHAVE_USUARIO, JSON.stringify(atualizado));
    salvarPerfilDemo(nomeOriginalDemo(usuario), {
      nome: nome === nomeOriginalDemo(usuario) ? undefined : nome,
      fotoUrl: usuario.fotoUrl,
    });
  }

  async function salvarFotoDoPerfil(dataUrl: string) {
    if (!usuario) throw new Error('Sessão inválida.');
    if (modoAcesso === 'supabase') {
      const url = await enviarFotoPerfil(dataUrlParaBlob(dataUrl));
      setUsuario({ ...usuario, fotoUrl: url });
      auditar('config.alterar', 'perfil', 'alterou a foto de perfil');
      return;
    }
    const atualizado = { ...usuario, fotoUrl: dataUrl };
    setUsuario(atualizado);
    localStorage.setItem(CHAVE_USUARIO, JSON.stringify(atualizado));
    salvarPerfilDemo(nomeOriginalDemo(usuario), {
      nome: usuario.nome === nomeOriginalDemo(usuario) ? undefined : usuario.nome,
      fotoUrl: dataUrl,
    });
  }

  async function removerFotoDoPerfil() {
    if (!usuario) throw new Error('Sessão inválida.');
    if (modoAcesso === 'supabase') {
      await removerFotoPerfil();
      auditar('config.alterar', 'perfil', 'removeu a foto de perfil');
    } else {
      salvarPerfilDemo(nomeOriginalDemo(usuario), {
        nome: usuario.nome === nomeOriginalDemo(usuario) ? undefined : usuario.nome,
      });
    }
    const atualizado = { ...usuario, fotoUrl: undefined };
    setUsuario(atualizado);
    if (modoAcesso !== 'supabase') localStorage.setItem(CHAVE_USUARIO, JSON.stringify(atualizado));
    // A foto do servidor some do mapa derivado ao limpar usuario.fotoUrl;
    // a lista completa recarrega no próximo login.
    if (modoAcesso === 'supabase')
      setFotosServidor((atual) => {
        if (!atual) return atual;
        const copia = { ...atual.fotos };
        delete copia[usuario.nome];
        return { ...atual, fotos: copia };
      });
  }

  // Tempo real: Supabase Realtime ou evento 'storage' entre abas (demo)
  useEffect(() => {
    if (!idUsuario) return;
    return repositorio.assinar((ev) => {
      if (ev.tipo === 'recarregar') {
        repositorio
          .listarChamados()
          .then((c) => {
            setChamados(c);
            setListagemLimitada(repositorio.listagemLimitada?.() ?? null);
          })
          .catch(() => undefined);
        return;
      }
      setChamados((l) => inserirOuSubstituir(l, ev.chamado));
      // Solicitante só é avisado dos próprios chamados.
      if (usuario && usuario.papel !== 'tecnico' && !ehSolicitanteDoChamado(ev.chamado, usuario)) return;
      const meu = (meusIds.current.get(ev.chamado.id) ?? 0) > Date.now() - 5000;
      if (!meu) {
        const texto = `${ev.tipo === 'criado' ? 'Novo chamado' : 'Chamado atualizado'}: ${ev.chamado.codigo} · ${ev.chamado.titulo}`;
        notificar(texto, 'info');
        if (deveNotificarLocal(permissaoNotificacaoAtual(), document.visibilityState === 'visible')) {
          void notificarLocal('HelpDesk Pro', texto);
        }
      }
    });
  }, [idUsuario, modoAcesso, notificar, repositorio, usuario]);

  // Experiência por papel vale em qualquer modo (demo ou conta real):
  // técnico gerencia a operação; solicitante só vê e acompanha os próprios chamados.
  // Onda 4: o cargo refina — auditor (técnico somente-leitura) não gerencia,
  // atendente não configura, e cada tela/ação consulta a matriz de permissões.
  const cargoAtual = usuario ? cargoEfetivo(usuario, op.atribuicoesCargo) : 'solicitante';
  const pode = useCallback(
    (permissao: Permissao) => !!usuario && podePermissao(op.cargos, cargoAtual, permissao),
    [usuario, op.cargos, cargoAtual],
  );
  const podeGerenciar = podeGerenciarPapel(usuario) && pode('chamados.gerenciar');
  const somenteLeitura = !!usuario && usuario.papel === 'tecnico' && !pode('chamados.comentar');
  const podeGerenciarRef = useRef(podeGerenciar);
  useEffect(() => { podeGerenciarRef.current = podeGerenciar; }, [podeGerenciar]);
  /**
   * Onde o motor de regras roda: na demo, sempre (simula o servidor); na conta
   * real, só em sessões de técnico (o RLS só deixa técnico alterar chamados).
   */
  const motorAtivo = modoAcesso === 'demo' || podeGerenciar;
  const motorAtivoRef = useRef(motorAtivo);
  useEffect(() => { motorAtivoRef.current = motorAtivo; }, [motorAtivo]);

  const marcarMeu = (id: string) => meusIds.current.set(id, Date.now());

  /** Fila única das gravações do motor: uma por vez, sempre sobre o estado mais novo. */
  const filaMotor = useRef<Promise<unknown>>(Promise.resolve());
  /** Recarrega a lista sem esqueleto (tempo real, "Recarregar" do conflito). */
  function recarregarListaEmSilencio() {
    repositorio
      .listarChamados()
      .then((c) => {
        setChamados(c);
        setListagemLimitada(repositorio.listagemLimitada?.() ?? null);
      })
      .catch(() => undefined);
  }

  /** Erro de gravação na tela; conflito de edição ganha "Recarregar" (o digitado fica onde está). */
  function notificarErroGravacao(e: unknown) {
    if (ehConflitoEdicao(e)) notificar(e.message, 'erro', { rotulo: 'Recarregar', onClick: recarregarListaEmSilencio });
    else notificar(erroDe(e), 'erro');
  }

  function enfileirar<T>(fn: () => Promise<T>): Promise<T> {
    const proxima = filaMotor.current.then(fn, fn);
    filaMotor.current = proxima.catch(() => undefined);
    return proxima;
  }

  /** Webhooks inscritos nos eventos desta mudança — simulados, só registrados no log. */
  function registrarDisparos(anterior: Chamado | null, novo: Chamado) {
    const disparos = simularDisparos(opRef.current.webhooks, anterior, novo);
    if (disparos.length) atualizarOp('disparos', (l) => [...disparos, ...l].slice(0, LIMITE_LOG));
  }

  function registrarExecucoes(execucoes: ExecucaoRegra[]) {
    if (!execucoes.length) return;
    atualizarOp('execucoes', (l) => [...execucoes.slice().reverse(), ...l].slice(0, LIMITE_LOG));
    for (const ex of execucoes) auditar('automacao.executar', ex.chamadoCodigo, `${ex.regraNome}: ${ex.efeitos.join('; ')}`, 'sistema');
  }

  function autorAutomacao(): Usuario {
    return modoAcessoRef.current === 'demo' || !usuario ? AUTOMACAO : usuario;
  }

  /** Grava o resultado de regras (alterações + comentários automáticos) e registra tudo. */
  async function persistirRegras(base: Chamado, r: ResultadoRegras): Promise<Chamado> {
    marcarMeu(base.id);
    // Automação × aprovação: bloqueado = NADA é gravado (nem resolvidoEm,
    // contadores, histórico ou comentário) — tudo ou nada.
    const aprov = aprovacaoDoChamado(opRef.current.aprovacoes, base.codigo);
    const bloqueio = bloqueioPorAprovacao(aprov, base.status, r.chamado.status);
    if (bloqueio) throw new Error(bloqueio);
    let atual = await repositorio.atualizarChamado(r.chamado, base);
    for (const texto of r.comentarios) {
      atual = await repositorio.comentar(atual, { texto, anexos: [], automatico: true }, autorAutomacao());
    }
    setChamados((l) => inserirOuSubstituir(l, atual));
    registrarExecucoes(r.execucoes);
    registrarDisparos(base, atual);
    return atual;
  }

  /** Depois de cada ação: webhooks (simulados) e regras por evento. */
  async function aposMudanca(
    anterior: Chamado | null,
    salvo: Chamado,
    gatilho: GatilhoEvento | null,
    textoComentario?: string,
  ): Promise<Chamado> {
    registrarDisparos(anterior, salvo);
    if (!gatilho || !motorAtivoRef.current) return salvo;
    const r = avaliarRegras(opRef.current.regras, gatilho, salvo, {
      macros: opRef.current.macros,
      agora: new Date(),
      executor: autorAutomacao().nome,
      textoComentario,
      tecnicosValidos: tecnicos.length ? tecnicos : undefined,
    });
    for (const conflito of r.conflitos ?? []) notificar(`Automação: ${conflito}`, 'info');
    if (r.execucoes.length === 0) return salvo;
    try {
      const atual = await enfileirar(() => persistirRegras(salvo, r));
      notificar(`Automação: ${r.execucoes.map((e) => `“${e.regraNome}”`).join(', ')} em ${salvo.codigo}.`, 'info');
      return atual;
    } catch (e) {
      notificar(`Automação não aplicada: ${erroDe(e)}`, 'erro');
      return salvo;
    }
  }

  /** Vários escalonamentos no mesmo ciclo viram um aviso só (não empilha toasts sobre a tela). */
  const escalonadosPendentes = useRef<string[]>([]);
  const timerEscalonados = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function avisarEscalonamento(codigo: string) {
    escalonadosPendentes.current.push(codigo);
    clearTimeout(timerEscalonados.current);
    timerEscalonados.current = setTimeout(() => {
      const codigos = escalonadosPendentes.current;
      escalonadosPendentes.current = [];
      if (codigos.length === 0) return;
      notificar(
        codigos.length === 1
          ? `Escalonamento automático: ${codigos[0]} subiu de prioridade e a gestão foi avisada.`
          : `Escalonamento automático: ${codigos.length} chamados (${codigos.slice(0, 5).join(', ')}${codigos.length > 5 ? '…' : ''}) subiram de prioridade e a gestão foi avisada.`,
        'info',
      );
    }, 400);
  }
  useEffect(() => () => clearTimeout(timerEscalonados.current), []);

  // Motor por tempo: escalonamento de SLA (regra de sistema) + regras "sem resposta há X horas".
  // Só sessões de técnico aplicam (no modo real, o RLS exige técnico para alterar).
  // Em LOTE e fora da primeira pintura: backlog vencido de 500/1.000 chamados
  // gravava chamado a chamado (lista inteira + render por item) e travava a
  // abertura por 7–58 s (rodada 3 nº 36). Agora: teto por ciclo, uma gravação
  // e um render por lote na demo; o resto entra nos ciclos seguintes.
  const tentativasTempo = useRef(new Set<string>());
  const motorRodando = useRef(false);
  useEfeitoPorMinuto((agora) => {
    if (!usuario || carregando || !podeGerenciarRef.current || motorRodando.current) return;
    const { regras, macros } = opRef.current;
    const escalonar = regras.find((r) => r.id === ID_REGRA_ESCALONAMENTO)?.ativa !== false;
    const ctx = {
      macros,
      agora,
      executor: autorAutomacao().nome,
      tecnicosValidos: tecnicos.length ? tecnicos : undefined,
    };
    // Varredura única (antes: avaliarRegrasPorTempo por chamado).
    const regrasPorChamado = new Map<string, string[]>();
    for (const r of avaliarRegrasPorTempo(regras, chamados, ctx))
      regrasPorChamado.set(r.chamado.id, r.execucoes.map((ex) => ex.regraId));
    const devidos: { chamado: Chamado; esc: boolean; regraIds: string[] }[] = [];
    for (const c of chamados) {
      const esc = Boolean(escalonar && !tentativasTempo.current.has(`${c.id}|esc`) && avaliarEscalonamento(c, agora));
      const regraIds = (regrasPorChamado.get(c.id) ?? []).filter((id) => !tentativasTempo.current.has(`${c.id}|${id}`));
      if (esc || regraIds.length) devidos.push({ chamado: c, esc, regraIds });
    }
    if (devidos.length === 0) return;
    const TETO_CICLO = repositorio.substituirTodos ? 100 : 25;
    const lote = devidos.slice(0, TETO_CICLO);
    for (const d of lote) {
      if (d.esc) tentativasTempo.current.add(`${d.chamado.id}|esc`);
      for (const id of d.regraIds) tentativasTempo.current.add(`${d.chamado.id}|${id}`);
    }
    const desmarcar = (d: (typeof lote)[number]) => {
      if (d.esc) tentativasTempo.current.delete(`${d.chamado.id}|esc`);
      for (const id of d.regraIds) tentativasTempo.current.delete(`${d.chamado.id}|${id}`);
    };
    const montarResultado = (base: Chamado, devido: (typeof lote)[number], agoraExec: Date) => {
      let novo = base;
      const execucoes: ExecucaoRegra[] = [];
      const escalonado = devido.esc && escalonar && avaliarEscalonamento(base, agoraExec);
      if (escalonado) {
        novo = aplicarEscalonamento(base, agoraExec);
        execucoes.push({
          id: `ex-${agoraExec.getTime().toString(36)}-esc-${base.id}`,
          regraId: ID_REGRA_ESCALONAMENTO,
          regraNome: 'Escalonamento de SLA',
          gatilho: 'sem_resposta',
          chamadoId: base.id,
          chamadoCodigo: base.codigo,
          em: agoraExec.toISOString(),
          efeitos: [
            escalonado.de === escalonado.para
              ? 'gestão notificada (já era crítica)'
              : `prioridade ${ROTULO_PRIORIDADE[escalonado.de]} → ${ROTULO_PRIORIDADE[escalonado.para]}`,
            'gestão notificada',
          ],
          ignoradas: [],
        });
      }
      const regrasDevidas = regras.filter((r) => devido.regraIds.includes(r.id));
      const [porTempo] = avaliarRegrasPorTempo(regrasDevidas, [novo], { ...ctx, agora: agoraExec });
      const resultado: ResultadoRegras = {
        chamado: porTempo?.chamado ?? novo,
        comentarios: porTempo?.comentarios ?? [],
        execucoes: [...execucoes, ...(porTempo?.execucoes ?? [])],
      };
      return { resultado, escalonado: Boolean(escalonado) };
    };
    // Depois da pintura (idle), nunca no caminho da abertura da tela.
    const agendar = (fn: () => void) => {
      const ric = (window as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
      return ric ? ric(fn, { timeout: 2_000 }) : window.setTimeout(fn, 50);
    };
    const idAgendado = agendar(() => {
      if (motorRodando.current) return;
      motorRodando.current = true;
      void enfileirar(async () => {
        try {
          const agoraExec = new Date();
          if (repositorio.substituirTodos) {
            // Demo/local: aplica o lote inteiro numa gravação só.
            const porId = new Map(chamadosRef.current.map((c) => [c.id, c]));
            const execucoesTodas: ExecucaoRegra[] = [];
            const disparosTodos: ReturnType<typeof simularDisparos> = [];
            const codigosEscalonados: string[] = [];
            let mudou = false;
            for (const devido of lote) {
              const base = porId.get(devido.chamado.id) ?? devido.chamado;
              const { resultado, escalonado } = montarResultado(base, devido, agoraExec);
              if (resultado.execucoes.length === 0) continue;
              const bloqueio = bloqueioPorAprovacao(
                aprovacaoDoChamado(opRef.current.aprovacoes, base.codigo), base.status, resultado.chamado.status,
              );
              if (bloqueio) { desmarcar(devido); continue; }
              const autor = autorAutomacao();
              const comComentarios: Chamado = {
                ...resultado.chamado,
                comentarios: [
                  ...resultado.chamado.comentarios,
                  ...resultado.comentarios.map((texto, i) => ({
                    id: `cm-auto-${agoraExec.getTime().toString(36)}-${base.id}-${i}`,
                    autor: autor.nome, papel: autor.papel, texto,
                    criadoEm: agoraExec.toISOString(), anexos: [], automatico: true,
                  })),
                ],
              };
              porId.set(base.id, comComentarios);
              marcarMeu(base.id);
              execucoesTodas.push(...resultado.execucoes);
              disparosTodos.push(...simularDisparos(opRef.current.webhooks, base, comComentarios));
              if (escalonado) codigosEscalonados.push(base.codigo);
              mudou = true;
            }
            if (mudou) {
              const lista = chamadosRef.current.map((c) => porId.get(c.id) ?? c);
              const salva = await repositorio.substituirTodos(lista);
              setChamados(salva);
              registrarExecucoes(execucoesTodas);
              if (disparosTodos.length)
                atualizarOp('disparos', (l) => [...disparosTodos, ...l].slice(0, LIMITE_LOG));
              for (const codigo of codigosEscalonados) avisarEscalonamento(codigo);
            }
          } else {
            // Conta real: um UPDATE por chamado (RLS), lote menor por ciclo.
            for (const devido of lote) {
              const base = chamadosRef.current.find((x) => x.id === devido.chamado.id) ?? devido.chamado;
              const { resultado, escalonado } = montarResultado(base, devido, agoraExec);
              if (resultado.execucoes.length === 0) continue;
              try {
                const salvo = await persistirRegras(base, resultado);
                if (escalonado) avisarEscalonamento(salvo.codigo);
              } catch {
                desmarcar(devido);
              }
            }
          }
        } catch {
          for (const d of lote) desmarcar(d);
        } finally {
          motorRodando.current = false;
        }
      });
    });
    return () => {
      const cic = (window as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
      if (cic) cic(idAgendado);
      else window.clearTimeout(idAgendado);
    };
  }, [chamados, usuario, carregando, op.regras]);

  // 8.2: aguardando solicitante — lembrete e auto-fechamento configurados.
  // Roda no navegador de quem está logado (como o motor de regras); na conta
  // real, cada chamado é gravado pelo repositório com RLS.
  const aguardandoRodando = useRef(false);
  useEfeitoPorMinuto((agora) => {
    if (!usuario || carregando || aguardandoRodando.current) return;
    const devidos = chamados
      .map((c) => ({ c, ...acaoAguardando(c, opRef.current.onda2, agora) }))
      .filter((d) => d.acao !== null)
      .slice(0, 20);
    if (!devidos.length) return;
    aguardandoRodando.current = true;
    void enfileirar(async () => {
      try {
        for (const d of devidos) {
          const base = chamadosRef.current.find((x) => x.id === d.c.id);
          if (!base || base.status !== 'aguardando_solicitante') continue;
          const novo = d.acao === 'fechar'
            ? aplicarAutoFechamento(base, d.diasParado, new Date())
            : aplicarLembrete(base, opRef.current.onda2, new Date());
          try {
            marcarMeu(base.id);
            const salvo = await repositorio.atualizarChamado(novo, base);
            setChamados((l) => inserirOuSubstituir(l, salvo));
            auditar('automacao.executar', salvo.codigo,
              d.acao === 'fechar' ? `fechado após ${d.diasParado} dias aguardando o solicitante` : 'lembrete de aguardando solicitante', 'sistema');
            notificar(
              d.acao === 'fechar'
                ? `${salvo.codigo} fechado automaticamente: ${d.diasParado} dias sem resposta do solicitante.`
                : `${salvo.codigo}: lembrete enviado ao solicitante (aguardando há ${d.diasParado} dias).`,
              'info',
            );
          } catch { /* tenta de novo no próximo ciclo */ }
        }
      } finally {
        aguardandoRodando.current = false;
      }
    });
  }, [chamados, usuario, carregando]);

  // Filtro de empresa órfão (demo → conta real, empresa apagada) vale "todas".
  const empresaFiltroEfetivo: FiltroEmpresa =
    empresaFiltro !== 'todas' && op.empresas.length && !op.empresas.some((e) => e.id === empresaFiltro)
      ? 'todas'
      : empresaFiltro;

  const chamadosVisiveis = useMemo(() => {
    if (!usuario) return [];
    // Isolamento multi-empresa primeiro (solicitante só a própria empresa),
    // depois o filtro que o técnico escolheu no seletor.
    const isolados = isolarPorEmpresa(chamadosVisiveisPara(chamados, usuario), usuario);
    return usuario.papel === 'tecnico' ? chamadosDaEmpresa(isolados, empresaFiltroEfetivo) : isolados;
  }, [chamados, usuario, empresaFiltroEfetivo]);
  /** Chamados da empresa selecionada, para as telas de operação do técnico. */
  const chamadosOperacao = useMemo(
    () => (usuario?.papel === 'tecnico' ? chamadosDaEmpresa(chamados, empresaFiltroEfetivo) : chamados),
    [chamados, usuario, empresaFiltroEfetivo],
  );
  // Correlação só na tela ITIL e memoizada: inline no render, com volume,
  // congelava a tela (auditoria onda 3).
  const correlacoesItil = useMemo(
    () =>
      tela === 'itil'
        ? correlacionarChamados(
            chamadosOperacao.filter(
              (c) => !op.problemas.some((p) => p.status !== 'fechado' && p.chamados.includes(c.codigo)),
            ),
            // Janela em dias: a hora do último tique basta (sem re-render por minuto).
            agoraDoRelogio(),
            op.onda5.correlacoesRecusadas,
          )
        : [],
    [tela, chamadosOperacao, op.problemas, op.onda5.correlacoesRecusadas],
  );
  const selecionado = chamadosVisiveis.find((c) => c.id === selecionadoId) ?? null;
  // Onda 3: artigos que valem agora (publicados da camada editada por cima),
  // recortados pela empresa — solicitante só a própria + os de todas.
  const artigosValidos = useMemo(
    () =>
      artigosEfetivos(artigos, op.onda3.artigos, {
        empresaId: usuario?.papel === 'tecnico' ? empresaFiltroEfetivo : (usuario?.empresaId ?? 'todas'),
      }),
    [artigos, op.onda3.artigos, usuario, empresaFiltroEfetivo],
  );
  const [abrirGovernancaSinal, setAbrirGovernancaSinal] = useState(0);
  // Onda 1: presença/collision no chamado aberto (abas/perfis deste navegador).
  const presenca = usePresenca(selecionado?.id ?? null, usuario);
  const artigoAberto = artigosValidos.find((a) => a.id === artigoAbertoId) ?? null;

  const irPara = useCallback((nova: Tela) => {
    setTela(nova);
    setSelecionadoId(null);
    setMaisAberto(false);
    setServicoInicial(null);
    setAtivoInicial(null);
  }, []);

  const focarBuscaFila = useCallback(() => {
    irPara('chamados');
    // A fila pode estar mostrando o skeleton: foca assim que o campo existir.
    setTimeout(() => focarQuandoExistir('busca-fila'), 0);
  }, [irPara]);

  const mudarVisao = useCallback((v: VisaoChamados) => {
    setVisao(v);
    salvarVisao(v);
  }, []);


  // Tela fora do papel (ex.: solicitante caindo no dashboard) cai na inicial do papel.
  const telasPermitidasCargo = usuario
    ? telasDoCargo(op.cargos, cargoAtual, telasPermitidas(usuario.papel))
    : [];
  const telaEfetiva: Tela =
    usuario && !telasPermitidasCargo.includes(tela)
      ? (telasPermitidasCargo[0] ?? telaInicial(usuario.papel))
      : tela;

  // Link direto para tela sem permissão não some em silêncio: avisa uma vez
  // por tela e cai na primeira tela permitida (a guarda continua a mesma).
  const avisoTelaSemAcesso = useRef<string | null>(null);
  useEffect(() => {
    if (!usuario || telasPermitidasCargo.includes(tela)) { avisoTelaSemAcesso.current = null; return; }
    if (avisoTelaSemAcesso.current === tela) return;
    avisoTelaSemAcesso.current = tela;
    notificar(`Você não tem acesso a “${META_TELA[tela].rotulo}”. Abrimos a sua tela inicial.`, 'erro');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario, tela, telasPermitidasCargo.join(',')]);

  // Entrar numa tela de hub abre o acordeão dele (sem gravar: a escolha salva é a do clique).
  const hubDaTelaAtiva = usuario?.papel === 'tecnico' ? hubDaTela(telaEfetiva) : null;
  if (hubDaTelaAtiva !== hubAutoAberto) {
    setHubAutoAberto(hubDaTelaAtiva);
    if (hubDaTelaAtiva && !hubsAbertos[hubDaTelaAtiva]) setHubsAbertos((m) => ({ ...m, [hubDaTelaAtiva]: true }));
  }

  useEffect(() => () => clearTimeout(timerDestaque.current), []);

  // Título da aba e foco acompanham a troca de tela (leitor de tela/teclado).
  const codigoSelecionado = selecionado?.codigo ?? null;
  const tituloSelecionado = selecionado?.titulo ?? '';
  const primeiraTela = useRef(true);
  useEffect(() => {
    // Várias abas abertas: código + título identificam o chamado sem clicar.
    const rotulo = codigoSelecionado
      ? `${codigoSelecionado} · ${tituloSelecionado}`
      : selecionadoId
        ? 'Detalhe do chamado'
        : (META_TELA[telaEfetiva].rotulo);
    document.title = `${rotulo} · HelpDesk Pro`;
    if (primeiraTela.current) { primeiraTela.current = false; return; }
    return focarTituloDaTela();
  }, [telaEfetiva, selecionadoId, codigoSelecionado, tituloSelecionado]);

  // Rota por hash: voltar/avançar e link direto mantêm tela e chamado.
  useEffect(() => {
    if (!usuario || carregando || !codigoRota) return;
    const achado = chamadosVisiveis.find((c) => c.codigo === codigoRota);
    if (achado) {
      setSelecionadoId(achado.id);
    } else {
      notificar(`Chamado ${codigoRota} não encontrado ou sem acesso para o seu usuário.`, 'erro');
    }
    setCodigoRota(null);
  }, [usuario, carregando, codigoRota, chamadosVisiveis, notificar]);

  useEffect(() => {
    const aoMudarHash = () => {
      if (!usuario) return;
      const rota = lerRotaApp(window.location.hash);
      if (!rota) return;
      aplicandoRota.current = true;
      if (rota.chamadoCodigo) setCodigoRota(rota.chamadoCodigo);
      else if (rota.tela) {
        setSelecionadoId(null);
        setTela(rota.tela);
      }
    };
    window.addEventListener('hashchange', aoMudarHash);
    return () => window.removeEventListener('hashchange', aoMudarHash);
  }, [usuario]);

  const primeiraSyncRota = useRef(true);
  useEffect(() => {
    if (!usuario || codigoRota) return;
    const alvo = hashDaRota(telaEfetiva, codigoSelecionado);
    if (window.location.hash !== alvo) {
      if (primeiraSyncRota.current || aplicandoRota.current)
        window.history.replaceState(null, '', alvo);
      else window.history.pushState(null, '', alvo);
    }
    primeiraSyncRota.current = false;
    aplicandoRota.current = false;
  }, [usuario, telaEfetiva, codigoSelecionado, codigoRota]);

  // Atalhos de teclado
  useEffect(() => {
    if (!usuario) return;
    const papelUsuario = usuario.papel;
    function aoTeclar(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (pilhaEsc.length === 0) setBuscaAberta(true);
        return;
      }
      if (e.key === 'Escape') {
        const topo = pilhaEsc[pilhaEsc.length - 1];
        if (topo) {
          topo();
        } else if (!ehCampoDeTexto(e.target)) {
          if (selecionadoId) setSelecionadoId(null);
          else if (tela === 'novo') setTela(telaInicial(papelUsuario));
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || ehCampoDeTexto(e.target) || pilhaEsc.length > 0) return;
      if (!atalhosTeclaAtivos()) return; // WCAG 2.1.4: preferência do usuário
      const tecnico = papelUsuario === 'tecnico';
      switch (e.key) {
        case '/':
          if (!tecnico) break;
          e.preventDefault();
          focarBuscaFila();
          break;
        case 'n':
          irPara('novo');
          break;
        case 'd':
          if (tecnico) irPara('dashboard');
          break;
        case 'c':
          if (tecnico) irPara('chamados');
          break;
        case 'e':
          // Entrada: e-mail se o cargo vê; senão, o chat.
          if (tecnico) irPara(podeVerTela(op.cargos, cargoAtual, 'caixa') ? 'caixa' : 'chat');
          break;
        case 'm':
          if (!tecnico) irPara('inicio');
          break;
        case 'k':
          irPara('conhecimento');
          break;
        case '1':
        case '2':
          if (!tecnico) break;
          mudarVisao(e.key === '1' ? 'lista' : 'quadro');
          irPara('chamados');
          break;
        case '?':
          setAtalhosAbertos(true);
          break;
      }
    }
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [usuario, selecionadoId, tela, irPara, focarBuscaFila, mudarVisao, op.cargos, cargoAtual]);

  // ---- ações ---------------------------------------------------------------

  function destacar(id: string) {
    setDestacadoId(id);
    clearTimeout(timerDestaque.current);
    timerDestaque.current = setTimeout(() => setDestacadoId(null), DESTAQUE_MS);
  }

  function abrirChamado(id: string) {
    if (usuario) setTela(telaInicial(usuario.papel));
    setSelecionadoId(id);
  }

  function entrarDemo(u: Usuario) {
    geracaoSessao.current += 1;
    sessionStorage.setItem(CHAVE_DEMO_NESTA_ABA, '1');
    setChamados([]);
    setSelecionadoId(null);
    const destino = telaDoAtalho(window.location.hash, u.papel);
    if (destino) window.history.replaceState(null, '', window.location.pathname + window.location.search);
    const rota = lerRotaApp(window.location.hash);
    if (rota?.chamadoCodigo) setCodigoRota(rota.chamadoCodigo);
    setTela(destino ?? rota?.tela ?? telaInicial(u.papel));
    const salvo = lerPerfisDemo()[u.nome];
    const comPerfil: Usuario = salvo ? { ...u, nome: salvo.nome ?? u.nome, fotoUrl: salvo.fotoUrl } : u;
    setModoAcesso('demo');
    setUsuario(comPerfil);
    localStorage.setItem(CHAVE_USUARIO, JSON.stringify(comPerfil));
  }

  async function sair() {
    geracaoSessao.current += 1;
    const eraSupabase = modoAcesso === 'supabase';
    // Decisão (rodada 2): sair NÃO apaga os cadastros locais do próprio
    // usuário — o escopo já é por id (conta:<uid>), então o próximo usuário
    // não enxerga nada; apagar destruía macros/catálogo a cada logout.
    // Sessão expirada idem: limpa a tela, preserva o cadastro do dono.
    sessionStorage.removeItem(CHAVE_DEMO_NESTA_ABA);
    // Rascunhos (novo chamado, comentário, catálogo, chat) não passam para quem entrar depois.
    limparRascunhos();
    if (eraSupabase) await sairSupabase().catch(() => undefined);
    localStorage.removeItem(CHAVE_USUARIO);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setCodigoRota(null);
    // Destino da apresentação vale só para aquela chegada: quem sai
    // volta para o login normal ("Entrar"), não para o cadastro.
    setDestinoApresentacao(null);
    setModoAcesso(null);
    setUsuario(null);
    setChamados([]);
    setTecnicos([]);
    setArtigos([]);
    setSelecionadoId(null);
    setArtigoAbertoId(null);
    setMaisAberto(false);
    setTela('dashboard');
    // Se havia sessão real em outra aba enquanto esta estava na demo, ela
    // passa a valer agora que a escolha pela demo terminou.
    if (!eraSupabase && supabaseConfigurado && (contaRealCarregada() || haSessaoRealGuardada())) {
      const geracao = geracaoSessao.current;
      const sessao = await obterSessao().catch(() => null);
      if (sessao && geracao === geracaoSessao.current) {
        const u = await usuarioDaSessao(sessao).catch(() => null);
        if (u && geracao === geracaoSessao.current) {
          setTela(telaInicial(u.papel));
          setModoAcesso('supabase');
          setUsuario(u);
        }
      }
    }
  }

  /** `base`: versão de onde `novo` saiu, quando acabou de ser gravada (ex.: macro que comentou antes). */
  async function atualizarChamado(novoSemAutor: Chamado, mensagem: string, base?: Chamado): Promise<Chamado | null> {
    if (usuario?.papel === 'tecnico' && !pode('chamados.gerenciar')) {
      notificar('Seu cargo é somente leitura: não altera chamados.', 'erro');
      return null;
    }
    const anterior = base ?? chamados.find((c) => c.id === novoSemAutor.id);
    if (!anterior) return null;
    // Quem fez fica no evento (notificação não avisa a pessoa da própria ação).
    const novo = usuario ? carimbarAutor(novoSemAutor, anterior, usuario) : novoSemAutor;
    if (usuario?.papel === 'solicitante') {
      const dono = ehSolicitanteDoChamado(anterior, usuario);
      if (!dono) { notificar('Você só altera os seus próprios chamados.', 'erro'); return null; }
      if (
        novo.tecnico !== anterior.tecnico || novo.prioridade !== anterior.prioridade || novo.categoria !== anterior.categoria ||
        (novo.paiId ?? null) !== (anterior.paiId ?? null) || (novo.mescladoEmId ?? null) !== (anterior.mescladoEmId ?? null) ||
        JSON.stringify(novo.seguidores ?? []) !== JSON.stringify(anterior.seguidores ?? []) ||
        JSON.stringify(novo.tags ?? []) !== JSON.stringify(anterior.tags ?? []) ||
        JSON.stringify(novo.camposPersonalizados ?? {}) !== JSON.stringify(anterior.camposPersonalizados ?? {})
      ) {
        notificar('Solicitante não muda técnico, prioridade nem categoria.', 'erro');
        return null;
      }
    }
    // Aprovação pendente/recusada: o chamado não avança (vale para detalhe, lista, quadro e macros).
    const bloqueio = bloqueioPorAprovacao(aprovacaoDoChamado(opRef.current.aprovacoes, novo.codigo), anterior.status, novo.status);
    if (bloqueio) {
      notificar(bloqueio, 'erro');
      return null;
    }
    marcarMeu(novo.id);
    try {
      const salvo = await enfileirar(() => repositorio.atualizarChamado(novo, anterior));
      setChamados((l) => inserirOuSubstituir(l, salvo));
      destacar(salvo.id);
      // Desfazer por 10 s em mudança de status/técnico (clique errado tem volta).
      if (anterior.status !== salvo.status || anterior.tecnico !== salvo.tecnico) {
        notificar(mensagem, 'sucesso', {
          rotulo: 'Desfazer',
          onClick: () => {
            const agoraIso = new Date().toISOString();
            const revertido: Chamado = {
              ...anterior,
              atualizadoEm: agoraIso,
              historico: [
                ...salvo.historico,
                { id: `ev-${Date.now()}-desfazer`, descricao: 'Alteração desfeita pelo técnico', criadoEm: agoraIso },
              ],
            };
            void enfileirar(() => repositorio.atualizarChamado(revertido, salvo))
              .then((r) => {
                setChamados((l) => inserirOuSubstituir(l, r));
                notificar(`${r.codigo}: alteração desfeita.`, 'info');
              })
              .catch((e) => notificarErroGravacao(e));
          },
        });
      } else notificar(mensagem);
      const mudancas = descreverMudancas(anterior, salvo);
      if (mudancas.length) auditar('chamado.alterar', salvo.codigo, mudancas.join('; '));
      return await aposMudanca(anterior, salvo, anterior.status !== salvo.status ? 'status_alterado' : null);
    } catch (e) {
      notificarErroGravacao(e);
      return null;
    }
  }

  async function criarChamado(dados: NovoChamadoDados): Promise<Chamado | null> {
    if (!usuario) return null;
    if (!pode('chamados.abrir')) {
      notificar('Seu cargo não abre chamados (somente leitura).', 'erro');
      return null;
    }
    try {
      // Triagem automática sempre registrada (mesmo pedidos do catálogo/e-mail).
      const triagem =
        dados.triagem ??
        registrarTriagem(triar({ titulo: dados.titulo, descricao: dados.descricao }), {
          categoria: dados.categoria,
          prioridade: dados.prioridade,
        });
      const empresaId =
        dados.empresaId ??
        usuario.empresaId ??
        (empresaFiltroEfetivo !== 'todas'
          ? empresaFiltroEfetivo
          : empresaDoSolicitante(dados.solicitante?.trim() || usuario.nome));
      let novo = await repositorio.criarChamado({ ...dados, triagem, empresaId }, usuario);
      marcarMeu(novo.id);
      // Daqui em diante o chamado EXISTE: falha no pós-processamento avisa,
      // mas retorna o chamado (retornar null fazia o retry duplicar).
      try {
      // Serviço do catálogo que exige aprovação: nasce aguardando (antes das regras rodarem).
      const servico = dados.servicoId ? opRef.current.servicos.find((x) => x.id === dados.servicoId) : undefined;
      const tipoAprov = servico ? tipoAprovacaoDoServico(servico) : null;
      if (tipoAprov) {
        gravarAprovacoes((l) => [...l.filter((a) => a.chamadoCodigo !== novo.codigo), criarAprovacao(novo.codigo, tipoAprov, 'catálogo', new Date(), { nome: novo.solicitante, id: novo.solicitanteId ?? null })]);
        const comEv = comEvento(novo, `Aguardando aprovação de ${ROTULO_TIPO_APROVACAO[tipoAprov].toLowerCase()} (exigida pelo serviço do catálogo)`);
        const base = novo;
        novo = await enfileirar(() => repositorio.atualizarChamado(comEv, base));
      }
      // ESM (onda 5): serviço de RH/Facilities/Financeiro nasce na fila da área.
      if (servico?.equipeId && opRef.current.equipes.some((e) => e.id === servico.equipeId)) {
        const equipeId = servico.equipeId;
        atualizarOp('atribuicoes', (l) => [
          ...l.filter((a) => a.chamadoId !== novo.id),
          {
            chamadoId: novo.id,
            equipeId,
            historico: [{ de: null, para: equipeId, por: 'Catálogo de serviços', em: new Date().toISOString(), motivo: `Serviço “${servico.nome}” da área ${servico.area ?? 'TI'}` }],
          },
        ]);
      }
      setChamados((l) => inserirOuSubstituir(l, novo));
      destacar(novo.id);
      auditar(
        dados.origem === 'email' ? 'email.importar' : 'chamado.criar',
        novo.codigo,
        dados.servicoNome ? `serviço ${dados.servicoNome}` : 'chamado aberto', // sem título na trilha
      );
      novo = await aposMudanca(null, novo, 'chamado_criado');
      // Plantão (onda 4): urgente sem técnico vai para o plantonista da equipe.
      const destino = tecnicoDoPlantaoPara(novo, opRef.current.plantoes, opRef.current.equipes, opRef.current.atribuicoes);
      const plantonista = destino ? tecnicos.find((x) => x.nome === destino.tecnico) : undefined;
      if (destino && modoAcessoRef.current === 'supabase' && !plantonista) {
        notificar(`Plantonista ${destino.tecnico} não está cadastrado como técnico na conta real; o chamado ficou sem responsável.`, 'erro');
      } else if (destino) {
        const base = novo;
        const foraExpediente = !ehHorarioUtil(new Date(), opRef.current.politica.expediente);
        const comPlantao = comEvento(
          { ...novo, tecnico: destino.tecnico, tecnicoId: plantonista?.id ?? null },
          `Atribuído automaticamente ao plantonista ${destino.tecnico} (${destino.equipeNome}) por ser ${novo.prioridade === 'critica' ? 'crítico' : 'urgente'}${foraExpediente ? ' fora do expediente' : ''}`,
        );
        novo = await enfileirar(() => repositorio.atualizarChamado(comPlantao, base));
        setChamados((l) => inserirOuSubstituir(l, novo));
        auditar('plantao.alterar', novo.codigo, `urgente atribuído ao plantonista ${destino.tecnico} (${destino.equipeNome})`, 'sistema');
        notificar(`Chamado urgente: ${destino.tecnico} está de plantão (${destino.equipeNome}) e já assumiu ${novo.codigo}.`, 'info');
      }
      // Onda 1: distribuição automática (se ligada e ninguém assumiu ainda).
      if (!novo.tecnico && opRef.current.roteamento.ativo && motorAtivoRef.current) {
        const distribuido = await distribuirChamado(novo, true);
        if (distribuido) novo = distribuido;
      }
      return novo;
      } catch (ePos) {
        setChamados((l) => inserirOuSubstituir(l, novo));
        notificar(`Chamado ${novo.codigo} criado, mas uma etapa seguinte falhou: ${erroDe(ePos)} Não crie de novo.`, 'erro');
        return novo;
      }
    } catch (e) {
      notificar(erroDe(e), 'erro');
      return null;
    }
  }

  /** Abertura pelo formulário (portal ou catálogo): abre o detalhe do chamado criado. */
  /** true = criado (a tela pode limpar o rascunho); false = falhou e o erro já foi avisado. */
  async function criarEAbrir(dados: NovoChamadoDados): Promise<boolean> {
    if (!usuario) return false;
    const novo = await criarChamado(dados);
    if (!novo) return false;
    setSelecionadoId(novo.id);
    setTela(telaInicial(usuario.papel));
    notificar(`Chamado ${novo.codigo} criado com sucesso.`);
    return true;
  }

  async function comentar(
    chamado: Chamado,
    texto: string,
    anexos: Anexo[],
    canal: 'portal' | 'email' = 'portal',
    interna = false,
  ): Promise<boolean> {
    return Boolean(await comentarSalvando(chamado, texto, anexos, canal, interna));
  }

  /** Comenta e devolve o chamado gravado (null = falhou; o erro já foi avisado). */
  async function comentarSalvando(
    chamado: Chamado,
    texto: string,
    anexos: Anexo[],
    canal: 'portal' | 'email' = 'portal',
    interna = false,
  ): Promise<Chamado | null> {
    if (!usuario) return null;
    if (!pode('chamados.comentar')) {
      notificar('Seu cargo é somente leitura: não comenta em chamados.', 'erro');
      return null;
    }
    if (usuario.papel === 'solicitante') {
      const dono = ehSolicitanteDoChamado(chamado, usuario);
      if (!dono) { notificar('Você só comenta nos seus próprios chamados.', 'erro'); return null; }
      if (canal === 'email') { notificar('Resposta por e-mail é só da equipe.', 'erro'); return null; }
      if (interna) { notificar('Nota interna é só da equipe.', 'erro'); return null; }
    }
    if (canal === 'email' && !pode('email.gerenciar')) {
      notificar('Seu cargo não responde por e-mail.', 'erro');
      return null;
    }
    marcarMeu(chamado.id);
    try {
      const mencoes = interna ? extrairMencoes(texto, tecnicos.map((t) => t.nome)) : [];
      let salvo = await enfileirar(() =>
        repositorio.comentar(chamado, { texto, anexos, canal, interna, mencoes }, usuario),
      );
      if (canal === 'email') {
        // Registro de saída simulado nos dois modos: nenhum e-mail sai ainda.
        const { montarEmailSaida } = await import('./lib/email');
        const saida = montarEmailSaida(salvo, texto, usuario.nome);
        const iso = new Date().toISOString();
        const comHistorico: Chamado = {
          ...salvo,
          atualizadoEm: iso,
          historico: [
            ...salvo.historico,
            {
              id: `ev-${Date.now()}-${salvo.historico.length}-mail`,
              descricao: `Resposta registrada como e-mail para ${saida.para} — “${saida.assunto}” (simulado: nenhum e-mail foi enviado)`,
              criadoEm: iso,
            },
          ],
        };
        const base = salvo;
        salvo = await enfileirar(() => repositorio.atualizarChamado(comHistorico, base));
        auditar('email.responder', salvo.codigo, `para ${saida.para}`);
      } else {
        auditar('chamado.comentar', salvo.codigo, interna ? 'nota interna registrada' : 'comentário publicado'); // sem trecho do texto na trilha
      }
      // Solicitante respondeu um chamado aguardando: o relógio retoma sozinho.
      if (usuario.papel === 'solicitante' && !interna && salvo.status === 'aguardando_solicitante') {
        try {
          const retomado = aplicarTransicao(salvo, 'em_atendimento');
          const baseRetoma = salvo;
          salvo = await enfileirar(() => repositorio.atualizarChamado(retomado, baseRetoma));
          auditar('chamado.alterar', salvo.codigo, 'solicitante respondeu; atendimento retomado (SLA despausado)');
        } catch { /* comentário já gravado; status pode ser retomado pela equipe */ }
      }
      setChamados((l) => inserirOuSubstituir(l, salvo));
      notificar(interna ? 'Nota interna salva (só a equipe vê).' : canal === 'email' ? 'Resposta registrada. O e-mail é simulado: nenhum e-mail foi enviado.' : 'Comentário enviado.');
      if (!interna) void aposMudanca(chamado, salvo, 'comentario_adicionado', texto); // regra não reage a nota interna
      return salvo;
    } catch (e) {
      notificarErroGravacao(e);
      return null;
    }
  }

  async function aplicarMacroNoChamado(chamado: Chamado, macro: Macro, enviarTexto: boolean): Promise<string> {
    if (!usuario) return '';
    if (!pode('chamados.gerenciar') || !pode('chamados.comentar')) {
      notificar('Seu cargo não aplica macros.', 'erro');
      return '';
    }
    // Ordem (lib/macros → executarMacro): comentário PRIMEIRO, ações depois.
    // Comentário falhou = nada muda (não resolve sem explicação). Vale para a
    // demonstração e para a conta real: os dois passam pelo mesmo repositório.
    const exec = await executarMacro(chamado, macro, usuario, enviarTexto, {
      comentar: (c, texto) => comentarSalvando(c, texto, []),
      salvar: (novo, base, r) => atualizarChamado(novo, `Macro “${macro.nome}” aplicada: ${r.aplicadas.join(', ')}.`, base),
      equipes: opRef.current.equipes,
      equipeAtualId: equipeDoChamado(chamado, opRef.current.equipes, opRef.current.atribuicoes)?.id ?? null,
      transferirEquipe: async (c, equipeId) => {
        const erro = transferirEquipe(c, equipeId, `macro “${macro.nome}”`);
        if (!erro) return 'ok';
        return erro.includes('já está na fila') ? 'ja' : 'falhou';
      },
    });
    const r = exec.resultado;
    if (exec.etapa === 'comentario_falhou') {
      notificar(`Macro “${macro.nome}” não aplicada: o texto não foi enviado, então status e demais ações ficaram como estavam.`, 'erro');
      return exec.textoParaRevisar;
    }
    if (exec.etapa === 'equipe_falhou') {
      notificar(`Macro “${macro.nome}”: o texto e as ações foram aplicados, mas a transferência de equipe não. Transfira pelo painel Equipe do chamado.`, 'erro');
      return exec.textoParaRevisar;
    }
    if (exec.etapa === 'acoes_falharam') {
      if (enviarTexto) notificar(`O texto da macro “${macro.nome}” foi enviado, mas as ações (${r.aplicadas.join(', ')}) não foram gravadas.`, 'erro');
      return exec.textoParaRevisar; // bloqueado (ex.: aprovação): não audita como aplicada
    }
    auditar('macro.aplicar', chamado.codigo, `${macro.nome}${r.aplicadas.length ? ` (${r.aplicadas.join(', ')})` : ''}`);
    if (r.ignoradas.length) notificar(`Não aplicado: ${r.ignoradas.join('; ')}.`, 'info');
    if (!r.aplicadas.length && !enviarTexto) notificar(`Texto da macro “${macro.nome}” pronto para revisar.`, 'info');
    return exec.textoParaRevisar;
  }

  /** true = avaliação gravada; false = falhou (a tela mantém nota e motivo). */
  async function avaliar(chamado: Chamado, nota: number): Promise<boolean> {
    if (!usuario || !ehSolicitanteDoChamado(chamado, usuario)) {
      notificar('Só quem abriu o chamado avalia o atendimento.', 'erro');
      return false;
    }
    marcarMeu(chamado.id);
    try {
      const salvo = await repositorio.avaliar(chamado, nota);
      setChamados((l) => inserirOuSubstituir(l, salvo));
      auditar('chamado.avaliar', salvo.codigo, `${nota} de 5`);
      // Nota baixa no CSAT também fecha o loop (tarefa com prazo).
      atualizarOp('onda3', (atual) => ({
        ...atual,
        tarefasLoop: registrarTarefaLoop(atual.tarefasLoop, salvo, { nps: null, ces: null }),
      }));
      notificar('Obrigado pela avaliação!');
      return true;
    } catch (e) {
      notificar(erroDe(e), 'erro');
      return false;
    }
  }

  async function restaurarDemo() {
    if (!repositorio.restaurarDemo) return;
    setChamados(await repositorio.restaurarDemo());
    localStorage.removeItem(CHAVE_PERFIL_DEMO);
    if (usuario) {
      const deExemplo = PERFIS_DEMO.find((x) => x.cargo === usuario.cargo && x.papel === usuario.papel);
      const original = { ...usuario, nome: deExemplo?.nome ?? usuario.nome, fotoUrl: undefined };
      setUsuario(original);
      localStorage.setItem(CHAVE_USUARIO, JSON.stringify(original));
    }
    restaurarOp();
    apagarEstatisticasAjuda();
    tentativasTempo.current.clear();
    setSelecionadoId(null);
    setMaisAberto(false);
    notificar('Dados de exemplo restaurados.', 'info');
  }

  const enviarAnexo = (arquivo: File) => {
    if (!usuario) return Promise.reject(new Error('Sessão inválida.'));
    return repositorio.enviarAnexo(arquivo, usuario);
  };

  function escolherResultado(r: ResultadoBusca) {
    setBuscaAberta(false);
    if (r.tipo === 'chamado') {
      if (usuario) setTela(telaInicial(usuario.papel));
      setSelecionadoId(r.id);
    } else {
      setArtigoAbertoId(r.id);
    }
  }

  // ---- e-mail → chamado ------------------------------------------------------

  /** Resultado real da conversão na conta real: vinculado ou aviso honesto. */
  function avisarConversao(novo: Chamado, quemSemConta: string | null) {
    if (modoAcesso !== 'supabase' || !usuario) return;
    if (novo.solicitanteId && novo.solicitanteId !== usuario.id)
      notificar(`O ${novo.codigo} ficou no nome de ${novo.solicitante}, que acompanha pelo portal.`);
    else if (quemSemConta)
      notificar(
        `Atenção: o ${novo.codigo} ficou no seu nome. ${quemSemConta} não foi vinculado a uma conta ` +
          'e não verá o chamado no portal; quem pediu ficou registrado como requerente.',
        'erro',
      );
  }

  async function converterEmail(item: ItemCaixa, classificacao: { categoria: Categoria; prioridade: Prioridade }, pessoa: string) {
    if (!usuario) return;
    if (!pode('email.gerenciar')) { notificar('Seu cargo não gerencia a caixa de e-mail.', 'erro'); return; }
    const { emailParaChamado } = await import('./lib/email');
    const base = emailParaChamado(item, [pessoa]);
    const sugestao = triar({ titulo: base.titulo, descricao: base.descricao });
    const novo = await criarChamado({
      titulo: base.titulo,
      descricao: base.descricao,
      categoria: classificacao.categoria,
      prioridade: classificacao.prioridade,
      departamento: 'Administrativo',
      anexos: [],
      solicitante: base.solicitante,
      origem: 'email',
      converterDe: 'email',
      emailRemetente: base.emailRemetente,
      triagem: registrarTriagem(sugestao, classificacao),
    });
    if (!novo) return;
    atualizarOp('caixa', (l) => l.map((x) => (x.id === item.id ? { ...x, estado: 'convertido', chamadoCodigo: novo.codigo } : x)));
    notificar(`E-mail convertido no chamado ${novo.codigo}.`);
    avisarConversao(novo, item.email.toLowerCase() !== (usuario.email ?? '').toLowerCase() ? `Quem enviou (${item.email})` : null);
  }

  const divergenciasConfirmadas = useRef(new Set<string>());
  async function anexarEmail(item: ItemCaixa, chamado: Chamado) {
    if (!usuario) return;
    if (!pode('email.gerenciar')) { notificar('Seu cargo não gerencia a caixa de e-mail.', 'erro'); return; }
    const { divergenciaRemetente } = await import('./lib/email');
    const divergencia = divergenciaRemetente(item, chamado);
    const chaveDiv = `${item.id}|${chamado.id}`;
    if (divergencia && !divergenciasConfirmadas.current.has(chaveDiv)) {
      divergenciasConfirmadas.current.add(chaveDiv);
      notificar(`${divergencia} Se estiver certo, anexe de novo para confirmar.`, 'erro');
      return;
    }
    // Na demo, a resposta entra como comentário de quem escreveu; no Supabase, o técnico registra.
    const autor: Usuario =
      modoAcesso === 'demo' ? { nome: chamado.solicitante, papel: 'solicitante' } : usuario;
    const texto = modoAcesso === 'demo' ? item.corpo : `E-mail de ${item.nome} <${item.email}>:\n\n${item.corpo}`;
    marcarMeu(chamado.id);
    try {
      const salvo = await enfileirar(() => repositorio.comentar(chamado, { texto, anexos: [], canal: 'email' }, autor));
      setChamados((l) => inserirOuSubstituir(l, salvo));
      atualizarOp('caixa', (l) => l.map((x) => (x.id === item.id ? { ...x, estado: 'anexado', chamadoCodigo: chamado.codigo } : x)));
      auditar('email.importar', chamado.codigo, `resposta de ${item.email} anexada`);
      notificar(`Resposta anexada ao ${chamado.codigo}.`);
      void aposMudanca(chamado, salvo, 'comentario_adicionado', texto);
    } catch (e) {
      notificar(erroDe(e), 'erro');
    }
  }

  // ---- LGPD -----------------------------------------------------------------

  async function apagarMeusDados() {
    if (!usuario || modoAcesso !== 'demo' || !repositorio.substituirTodos) return;
    const { apagarDadosDoTitular } = await import('./lib/lgpd');
    const r = apagarDadosDoTitular({ id: usuario.id, nome: usuario.nome }, {
      chamados: await repositorio.listarChamados(),
      ativos: op.ativos,
      auditoria: op.auditoria,
      residuos: {
        caixa: op.caixa, aprovacoes: op.aprovacoes, apontamentos: op.apontamentos,
        plantoes: op.plantoes, equipes: op.equipes, atribuicoesCargo: op.atribuicoesCargo,
        conversas: op.conversas,
      },
    });
    await repositorio.substituirTodos(r.chamados);
    atualizarOp('ativos', r.ativos);
    atualizarOp('auditoria', r.auditoria);
    // Resíduos principais dos cadastros locais também saem/anonimizam.
    if (r.residuos.caixa) atualizarOp('caixa', r.residuos.caixa as typeof op.caixa);
    if (r.residuos.aprovacoes) atualizarOp('aprovacoes', r.residuos.aprovacoes as typeof op.aprovacoes);
    if (r.residuos.apontamentos) atualizarOp('apontamentos', r.residuos.apontamentos as typeof op.apontamentos);
    if (r.residuos.plantoes) atualizarOp('plantoes', r.residuos.plantoes as typeof op.plantoes);
    if (r.residuos.equipes) atualizarOp('equipes', r.residuos.equipes as typeof op.equipes);
    if (r.residuos.atribuicoesCargo) atualizarOp('atribuicoesCargo', r.residuos.atribuicoesCargo as typeof op.atribuicoesCargo);
    if (r.residuos.conversas) atualizarOp('conversas', r.residuos.conversas as typeof op.conversas);
    // Preferências pessoais da demo (lidas, filtros salvos).
    for (const k of chavesDaDemo()) {
      if (k.includes(`notificacoes-lidas:${usuario.nome}`) || k === 'helpdesk-pro-filtros-salvos-v1') localStorage.removeItem(k);
    }
    auditar('lgpd.apagar', 'titular', `${r.resumo.chamadosRemovidos} chamados removidos, ${r.resumo.comentariosAnonimizados} comentários anonimizados`, 'sistema');
    setChamados(r.chamados);
    notificar('Seus dados foram apagados desta demonstração. Você saiu da conta.', 'info');
    await sair();
  }

  async function pedirExclusaoReal() {
    if (!usuario) return;
    const { pedidoDeExclusao } = await import('./lib/lgpd');
    const p = pedidoDeExclusao(usuario);
    await criarEAbrir({
      titulo: p.titulo,
      descricao: p.descricao,
      categoria: 'Segurança',
      prioridade: 'media',
      departamento: usuario.departamento ?? 'Administrativo',
      anexos: [],
    });
  }

  // ---- 5.0 — Onda 2 ----------------------------------------------------------

  /** Grava aprovações e já atualiza a referência (as regras rodam antes do próximo render). */
  function gravarAprovacoes(fn: (l: Aprovacao[]) => Aprovacao[]) {
    const nova = fn(opRef.current.aprovacoes);
    opRef.current = { ...opRef.current, aprovacoes: nova };
    atualizarOp('aprovacoes', nova);
  }

  /** Registra um evento no histórico do chamado (persiste nos dois modos) sem toast. */
  async function registrarNoHistorico(chamado: Chamado, descricao: string): Promise<void> {
    const atual = chamadosRef.current.find((c) => c.id === chamado.id) ?? chamado;
    marcarMeu(atual.id);
    try {
      const salvo = await enfileirar(() => repositorio.atualizarChamado(comEvento(atual, descricao), atual));
      setChamados((l) => inserirOuSubstituir(l, salvo));
    } catch (e) {
      notificar(erroDe(e), 'erro');
    }
  }

  /** Onda 1: distribui um chamado sem técnico pela regra configurada, com o porquê no histórico. */
  async function distribuirChamado(chamado: Chamado, silencioso = false): Promise<Chamado | null> {
    if (!usuario || chamado.tecnico || chamado.mescladoEmId) return null;
    const equipe = equipeDoChamado(chamado, opRef.current.equipes, opRef.current.atribuicoes);
    const membros = (equipe?.membros ?? []).filter((nome) =>
      modoAcessoRef.current === 'demo' || tecnicos.some((t) => t.nome === nome),
    );
    const candidatos = membros.length ? membros : tecnicos.map((t) => t.nome);
    const decisao = escolherTecnico(chamado, candidatos, chamadosRef.current, opRef.current.roteamento);
    if (!decisao) {
      if (!silencioso) notificar('Nenhum técnico disponível para distribuir (equipe sem membros cadastrados).', 'erro');
      return null;
    }
    const escolhido = tecnicos.find((t) => t.nome === decisao.tecnico);
    const comTecnico = comEvento(
      { ...chamado, tecnico: decisao.tecnico, tecnicoId: escolhido?.id ?? null },
      `Distribuído automaticamente para ${decisao.tecnico}: ${decisao.motivo}`,
    );
    const salvo = await enfileirar(() => repositorio.atualizarChamado(comTecnico, chamado));
    setChamados((l) => inserirOuSubstituir(l, salvo));
    atualizarOp('roteamento', (r) => ({ ...r, ultimoAtribuido: decisao.tecnico }));
    auditar('chamado.alterar', salvo.codigo, `distribuição automática para ${decisao.tecnico}`, 'sistema');
    notificar(`${salvo.codigo} distribuído para ${decisao.tecnico}. ${decisao.motivo}`, 'info');
    return salvo;
  }

  function guardarFila(): boolean {
    if (!usuario) return false;
    if (!pode('chamados.gerenciar')) {
      notificar('Seu cargo não organiza chamados.', 'erro');
      return false;
    }
    return true;
  }

  async function mesclarDuplicado(principal: Chamado, duplicadoId: string) {
    if (!guardarFila() || !usuario) return;
    const duplicado = chamadosRef.current.find((c) => c.id === duplicadoId);
    if (!duplicado) return;
    const r = mesclarChamados(principal, duplicado, usuario.nome);
    if (!r.ok) { notificar(r.erro, 'erro'); return; }
    try {
      const dupSalvo = await enfileirar(() => repositorio.atualizarChamado(r.valor.duplicado, duplicado));
      const priSalvo = await enfileirar(() => repositorio.atualizarChamado(r.valor.principal, principal));
      setChamados((l) => inserirOuSubstituir(inserirOuSubstituir(l, dupSalvo), priSalvo));
      auditar('chamado.alterar', priSalvo.codigo, `duplicado ${dupSalvo.codigo} mesclado aqui`);
      notificar(`${dupSalvo.codigo} mesclado em ${priSalvo.codigo}. O histórico foi preservado.`);
    } catch (e) {
      notificar(erroDe(e), 'erro');
    }
  }

  async function dividirChamado(origem: Chamado, titulo: string) {
    if (!guardarFila() || !usuario) return;
    const r = prepararDivisao(origem, titulo, '', usuario.nome);
    if (!r.ok) { notificar(r.erro, 'erro'); return; }
    const novo = await criarChamado({
      titulo: r.valor.novo.titulo,
      descricao: r.valor.novo.descricao,
      categoria: origem.categoria,
      prioridade: origem.prioridade,
      departamento: origem.departamento,
      anexos: [],
      solicitante: origem.solicitante,
      empresaId: origem.empresaId ?? null,
      paiId: r.valor.novo.paiId,
      seguidores: origem.seguidores ?? [],
    });
    if (!novo) return;
    const origemAtual = chamadosRef.current.find((c) => c.id === origem.id) ?? origem;
    await atualizarChamado(
      { ...r.valor.origem, historico: [...origemAtual.historico, ...r.valor.origem.historico.slice(origem.historico.length)] },
      `${origem.codigo}: assunto separado em ${novo.codigo}.`,
    );
    setSelecionadoId(novo.id);
  }

  /** 8.2: ação em lote na fila, respeitando permissão, empresa e máquina de estados. */
  async function aplicarAcaoLote(selecionados: Chamado[], acao: AcaoLote) {
    if (!usuario) return;
    if (!pode('chamados.gerenciar')) {
      notificar('Seu cargo não altera chamados em lote.', 'erro');
      return;
    }
    // Resolver/fechar em lote: sem solução não aplica (a tela já barra; aqui
    // é a segunda trava). Com solução, cada chamado recebe o comentário
    // público ANTES do status (lib/onda2 → executarLote), nos dois modos.
    const faltaSolucao = validarSolucaoLote(acao);
    if (faltaSolucao) {
      notificar(`Nada foi alterado. ${faltaSolucao}`, 'erro');
      return;
    }
    const quem = usuario;
    const r = await executarLote(selecionados, acao, {
      atual: (id) => chamadosRef.current.find((c) => c.id === id) ?? null,
      bloqueio: (anterior, novo) =>
        bloqueioPorAprovacao(aprovacaoDoChamado(opRef.current.aprovacoes, novo.codigo), anterior.status, novo.status),
      comentar: async (c, texto) => {
        marcarMeu(c.id);
        const salvo = await enfileirar(() =>
          repositorio.comentar(c, { texto, anexos: [], canal: 'portal', interna: false, mencoes: [] }, quem),
        );
        setChamados((l) => inserirOuSubstituir(l, salvo));
        auditar('chamado.comentar', salvo.codigo, 'solução registrada em lote');
        return salvo;
      },
      salvar: async (novo, anterior) => {
        marcarMeu(novo.id);
        const salvo = await enfileirar(() => repositorio.atualizarChamado(carimbarAutor(novo, anterior, quem), anterior));
        setChamados((l) => inserirOuSubstituir(l, salvo));
        return salvo;
      },
      mensagemErro: (e: unknown) => erroDe(e),
    }, { empresaFiltro: empresaFiltroEfetivo });
    const aplicados = r.salvos.length;
    // Transferências de equipe do lote (com motivo registrado).
    for (const t of r.transferencias) {
      const atual = chamadosRef.current.find((c) => c.id === t.chamado.id) ?? t.chamado;
      const res = transferirChamado(atual, t.equipeId, usuario.nome, 'ação em lote', opRef.current.equipes, opRef.current.atribuicoes);
      if (res.ok) {
        atualizarOp('atribuicoes', res.atribuicoes);
        opRef.current = { ...opRef.current, atribuicoes: res.atribuicoes };
      }
    }
    auditar('chamado.alterar', 'lote', `${aplicados} chamados alterados em lote`);
    const fora = r.ignorados.length
      ? ` Ficaram de fora: ${r.ignorados.map((i) => `${i.codigo} (${i.motivo})`).join('; ')}.`
      : '';
    notificar(
      aplicados
        ? `${aplicados} ${aplicados === 1 ? 'chamado alterado' : 'chamados alterados'} em lote.${fora}`
        : `Nenhum chamado foi alterado.${fora}`,
      aplicados ? 'sucesso' : 'info',
    );
  }

  function transferirEquipe(chamado: Chamado, paraId: string, motivo: string): string | null {
    if (!usuario) return 'Sessão inválida.';
    if (!pode('chamados.gerenciar')) return 'Seu cargo não transfere chamados.';
    const r = transferirChamado(chamado, paraId, usuario.nome, motivo, opRef.current.equipes, opRef.current.atribuicoes);
    if (!r.ok) return r.erro;
    atualizarOp('atribuicoes', r.atribuicoes);
    void registrarNoHistorico(chamado, r.descricao);
    auditar('chamado.transferir', chamado.codigo, r.descricao);
    notificar(`${chamado.codigo} agora está na fila de ${opRef.current.equipes.find((e) => e.id === paraId)?.nome}.`);
    return null;
  }

  function exigirAprovacao(chamado: Chamado, tipo: TipoAprovacao) {
    if (!usuario) return;
    if (!pode('aprovacoes.decidir')) { notificar('Seu cargo não exige aprovação.', 'erro'); return; }
    gravarAprovacoes((l) => [...l.filter((a) => a.chamadoCodigo !== chamado.codigo), criarAprovacao(chamado.codigo, tipo, usuario.nome, new Date(), { nome: chamado.solicitante, id: chamado.solicitanteId ?? null })]);
    void registrarNoHistorico(chamado, `${usuario.nome} marcou que o chamado exige aprovação de ${ROTULO_TIPO_APROVACAO[tipo].toLowerCase()}`);
    auditar('aprovacao.decidir', chamado.codigo, `exigiu aprovação de ${ROTULO_TIPO_APROVACAO[tipo].toLowerCase()}`);
    notificar(`${chamado.codigo} aguarda aprovação antes de avançar.`, 'info');
  }

  function decidirAprovacao(codigo: string, decisao: 'aprovada' | 'recusada', comentario: string): string | null {
    if (!usuario) return 'Sessão inválida.';
    if (!pode('aprovacoes.decidir')) return 'Seu cargo não decide aprovações.';
    const a = aprovacaoDoChamado(opRef.current.aprovacoes, codigo);
    if (!a) return 'Aprovação não encontrada.';
    const r = decidirEtapa(a, decisao, usuario.nome, comentario, new Date(), usuario.id ?? null);
    if (!r.ok) return r.erro;
    gravarAprovacoes((l) => l.map((x) => (x.chamadoCodigo === codigo ? r.aprovacao : x)));
    const chamado = chamadosRef.current.find((c) => c.codigo === codigo);
    if (chamado) void registrarNoHistorico(chamado, r.descricao);
    auditar('aprovacao.decidir', codigo, r.descricao);
    const final = estadoAprovacao(r.aprovacao);
    notificar(
      final === 'aprovada'
        ? `${codigo} aprovado: o atendimento pode começar.`
        : final === 'recusada'
          ? `${codigo} recusado. O solicitante vê o motivo no chamado.`
          : `Etapa aprovada. ${resumoAprovacao(r.aprovacao)}`,
      final === 'recusada' ? 'info' : 'sucesso',
    );
    return null;
  }

  function apontarTempo(chamado: Chamado, minutos: number, descricao: string) {
    if (!usuario) return;
    if (!pode('chamados.gerenciar')) { notificar('Seu cargo não aponta tempo.', 'erro'); return; }
    const contrato = contratoDoCliente(opRef.current.contratos, chamado.departamento, chamado.empresaId);
    const novo = novoApontamento(chamado, minutos, descricao, usuario.nome, new Date(), contrato?.id ?? null);
    const antes = opRef.current.apontamentos;
    const alerta = contrato ? alertaAoApontar(contrato, antes, novo) : null;
    atualizarOp('apontamentos', [...antes, novo]);
    void registrarNoHistorico(chamado, `Tempo apontado: ${formatarMinutos(minutos)} por ${usuario.nome} — ${novo.descricao}`);
    auditar('tempo.apontar', chamado.codigo, `${minutos} min · ${novo.descricao}`);
    notificar(`${formatarMinutos(minutos)} apontados em ${chamado.codigo}.`);
    if (alerta) notificar(alerta.mensagem, alerta.nivel === 'esgotado' ? 'erro' : 'info');
  }

  async function criarChamadoDoChat(conversa: Conversa): Promise<string | null> {
    if (!usuario) return null;
    const d = conversaParaChamado(conversa);
    const novo = await criarChamado({
      titulo: d.titulo,
      descricao: d.descricao,
      categoria: d.categoria,
      prioridade: d.prioridade,
      departamento: 'Administrativo',
      anexos: [],
      // Na demo o chamado fica no nome de quem conversou; na conta real a
      // RPC de conversão (v23) nasce o chamado na conta de quem pediu, se
      // o e-mail da conversa tiver conta ativa — senão fica no nome de
      // quem converteu, com aviso abaixo.
      solicitante: d.solicitante,
      converterDe: 'chat',
      conversaId: conversa.id,
      emailRemetente: conversa.email ?? null,
    });
    if (!novo) return null;
    await registrarNoHistorico(novo, `Chamado criado a partir do chat ao vivo com ${conversa.visitante} (transcrição na descrição)`);
    atualizarOp('conversas', (l) => l.map((c) => (c.id === conversa.id ? vincularChamado(c, novo.codigo) : c)));
    auditar('chat.converter', novo.codigo, `conversa com ${conversa.visitante}`);
    notificar(`Conversa virou o chamado ${novo.codigo}.`);
    avisarConversao(novo, conversa.visitante);
    return novo.codigo;
  }

  // ---- 7.0 — Onda 4 ----------------------------------------------------------

  /** Resolver/fechar problema reflete nos chamados ligados ainda ativos. */
  async function refletirProblema(problema: Problema) {
    if (!pode('itil.gerenciar')) { notificar('Seu cargo não gerencia problemas.', 'erro'); return; }
    const { refletirFechamentoNosChamados } = await import('./lib/itil');
    const alterados = refletirFechamentoNosChamados(problema, chamadosRef.current, new Date(), opRef.current.aprovacoes, usuario?.nome ?? 'Equipe de suporte');
    for (const alterado of alterados) {
      const anterior = chamadosRef.current.find((c) => c.id === alterado.id);
      if (!anterior) continue;
      marcarMeu(alterado.id);
      try {
        const salvo = await enfileirar(() => repositorio.atualizarChamado(alterado, anterior));
        setChamados((l) => inserirOuSubstituir(l, salvo));
        registrarDisparos(anterior, salvo);
        auditar('itil.alterar', salvo.codigo, `resolvido pelo problema ${problema.codigo}`);
      } catch (e) {
        notificar(erroDe(e), 'erro');
      }
    }
    if (alterados.length)
      notificar(
        `${problema.codigo} refletiu em ${alterados.length} ${alterados.length === 1 ? 'chamado ligado resolvido' : 'chamados ligados resolvidos'}.`,
      );
  }

  async function vincularProblemaDoDetalhe(chamado: Chamado, problemaId: string) {
    if (!pode('itil.gerenciar')) { notificar('Seu cargo não gerencia problemas.', 'erro'); return; }
    const { vincularChamadoAoProblema } = await import('./lib/itil');
    const problema = opRef.current.problemas.find((pr) => pr.id === problemaId);
    if (!problema) return;
    try {
      const atualizado = vincularChamadoAoProblema(problema, chamado.codigo);
      atualizarOp('problemas', (l) => l.map((pr) => (pr.id === problemaId ? atualizado : pr)));
      auditar('itil.alterar', chamado.codigo, `vinculado ao problema ${problema.codigo}`);
      notificar(`${chamado.codigo} agora faz parte do problema ${problema.codigo}.`);
    } catch (e) {
      notificar(e instanceof Error ? e.message : 'Não foi possível vincular.', 'erro');
    }
  }

  async function criarProblemaDoDetalhe(chamado: Chamado) {
    if (!pode('itil.gerenciar')) { notificar('Seu cargo não gerencia problemas.', 'erro'); return; }
    const { novoProblema } = await import('./lib/itil');
    const problema = novoProblema(
      {
        titulo: chamado.titulo,
        descricao: `Criado a partir do chamado ${chamado.codigo}.`,
        prioridade: chamado.prioridade,
        responsavel: usuario?.nome ?? 'Equipe de suporte',
        chamados: [chamado.codigo],
      },
      opRef.current.problemas,
    );
    atualizarOp('problemas', (l) => [problema, ...l]);
    auditar('itil.alterar', chamado.codigo, `criou o problema ${problema.codigo} a partir do chamado`);
    notificar(`Problema ${problema.codigo} criado com o ${chamado.codigo} ligado. Complete causa e contorno na tela ITIL.`);
  }

  async function exportarBackup() {
    if (!usuario) return;
    if (!pode('backup.gerenciar')) { notificar('Seu cargo não exporta backup.', 'erro'); return; }
    let mod: typeof import('./lib/backup');
    try {
      mod = await import('./lib/backup');
    } catch {
      notificar('Não foi possível preparar o backup agora. Confira a conexão e tente de novo.', 'erro');
      return;
    }
    const { anexarRegistroBackup, montarBackup, nomeArquivoBackup, novoRegistroBackup } = mod;
    const pacote = montarBackup(chamados, opRef.current, usuario.nome, escopo === 'demo' ? 'demo' : 'conta', VERSAO_APP);
    const nome = nomeArquivoBackup();
    baixarJson(nome, pacote);
    const tamanho = new Blob([JSON.stringify(pacote)]).size;
    atualizarOp('backups', (l) => anexarRegistroBackup(l, novoRegistroBackup('exportado', usuario.nome, nome, chamados.length, tamanho)));
    auditar('backup.exportar', nome, `${chamados.length} chamados + cadastros`);
    notificar('Backup baixado. Guarde o arquivo onde quiser.');
  }

  async function restaurarBackup(pacote: PacoteBackup, arquivo: string, tamanho: number): Promise<string | null> {
    if (!usuario) return 'Sessão inválida.';
    if (!pode('backup.gerenciar')) return 'Seu cargo não restaura backup.';
    if (modoAcesso !== 'demo' || !repositorio.substituirTodos)
      return 'Na conta real, restaurar não escreve no Supabase: use o backup do próprio Supabase (painel do projeto). Aqui, o arquivo cobre a demonstração e os cadastros deste navegador.';
    // Módulo do backup antes de mexer em qualquer dado (falha de download
    // não deixa restauração pela metade).
    let modBackup: typeof import('./lib/backup');
    try {
      modBackup = await import('./lib/backup');
    } catch {
      return 'Não foi possível preparar a restauração agora. Confira a conexão e tente de novo. Nada foi alterado.';
    }
    const { anexarRegistroBackup, novoRegistroBackup } = modBackup;
    // Atômico: snapshot prévio; qualquer falha de gravação faz rollback
    // completo (chamados + cadastros) em vez de estado híbrido persistido.
    const snapshotChamados = chamadosRef.current;
    const snapshotOp = structuredClone(opRef.current);
    try {
      const lista = await repositorio.substituirTodos(pacote.chamados);
      const opPacote = pacote.operacao as unknown as Record<string, unknown>;
      const falhas: string[] = [];
      for (const parte of Object.keys(opRef.current) as (keyof typeof opRef.current)[]) {
        if (parte === 'backups') continue;
        const valor = opPacote[parte];
        if (Array.isArray(valor) || (['politica', 'roteamento', 'onda2', 'onda3', 'onda4', 'onda5'].includes(parte) && valor && typeof valor === 'object')) {
          if (!atualizarOp(parte, valor as never)) falhas.push(parte);
        }
      }
      if (falhas.length) {
        await repositorio.substituirTodos(snapshotChamados).catch(() => undefined);
        for (const parte of Object.keys(snapshotOp) as (keyof typeof snapshotOp)[])
          atualizarOp(parte, snapshotOp[parte] as never);
        setChamados(snapshotChamados);
        return `Restauração cancelada e dados anteriores mantidos: não coube no armazenamento (${falhas.join(', ')}). Libere espaço e tente de novo.`;
      }
      setChamados(lista);
      atualizarOp('backups', (l) =>
        anexarRegistroBackup(l, novoRegistroBackup('restaurado', usuario.nome, arquivo, lista.length, tamanho)),
      );
      auditar('backup.restaurar', arquivo, `${lista.length} chamados restaurados`);
      setSelecionadoId(null);
      notificar(`Backup restaurado: ${lista.length} chamados e cadastros de volta.`);
      return null;
    } catch (e) {
      return erroDe(e);
    }
  }

  function abrirPorCodigo(codigo: string) {
    const c = chamados.find((x) => x.codigo === codigo);
    if (!c) {
      notificar(`${codigo} não está na lista de chamados (pode ser um exemplo de demonstração).`, 'info');
      return;
    }
    if (chamadosVisiveis.some((x) => x.id === c.id)) {
      setSelecionadoId(c.id);
      return;
    }
    if (usuario?.papel === 'tecnico' && empresaFiltroEfetivo !== 'todas') {
      notificar(`O chamado ${codigo} é de outra empresa e está fora do filtro atual.`, 'info', {
        rotulo: 'Limpar filtro e abrir',
        onClick: () => {
          filtrarEmpresa('todas');
          setSelecionadoId(c.id);
        },
      });
      return;
    }
    notificar(`O chamado ${codigo} não está disponível para o seu usuário.`, 'info');
  }

  // ---- render --------------------------------------------------------------

  if (verificandoSessao)
    return (
      <div className="carregando-tela" role="status">
        <MarcaIcone />
        Carregando…
      </div>
    );
  if (definirSenha) {
    const convite = definirSenha === 'convite';
    return (
      <main className="login-fundo login-fundo-centro">
        <div className="login-caixa login-caixa-estreita">
          <div className="marca"><MarcaIcone /><div><strong>HelpDesk Pro</strong><span>Central de suporte de TI</span></div></div>
          <h1>{convite ? 'Criar sua senha' : 'Definir nova senha'}</h1>
          <p className="texto-suave">
            {convite
              ? 'Você aceitou o convite para o HelpDesk Pro. Escolha a senha que vai usar para entrar — é só isso que falta.'
              : 'Você chegou pelo link de recuperação enviado ao seu e-mail. Escolha a nova senha da conta — ela vale já no próximo acesso.'}
          </p>
          <FormularioNovaSenha
            convite={convite}
            salvando={salvandoSenha}
            erroServidor={erroNovaSenha}
            onSalvar={(novaSenha) => {
              setErroNovaSenha('');
              setSalvandoSenha(true);
              void definirNovaSenha(novaSenha)
                .then(async () => {
                  const origem = definirSenha;
                  setDefinirSenha(null);
                  segurandoRetornoRef.current = false;
                  notificar(origem === 'convite' ? 'Senha criada. Bem-vindo ao HelpDesk Pro!' : 'Senha redefinida.');
                  // Entra pela porta normal: se a conta tem MFA, o código
                  // do autenticador é pedido agora (recovery não pula).
                  const sessao = sessaoPendenteMfa.current ?? (await obterSessao().catch(() => null));
                  if (sessao && aplicarSessaoRef.current) await aplicarSessaoRef.current(sessao);
                })
                .catch((err) => setErroNovaSenha(err instanceof Error ? err.message : 'Não foi possível redefinir. O link pode ter expirado — peça um novo em "Esqueci minha senha".'))
                .finally(() => setSalvandoSenha(false));
            }}
            onCancelar={() => { setDefinirSenha(null); segurandoRetornoRef.current = false; void sairSupabase(); }}
          />
        </div>
      </main>
    );
  }
  if (trocaConta) {
    return (
      <TelaTrocaConta
        emailAtual={trocaConta.emailAtual}
        emailLink={trocaConta.emailLink}
        carregando={carregandoTroca}
        erro={erroTroca}
        onContinuarLink={() => {
          setErroTroca('');
          setCarregandoTroca(true);
          void processarRetornoRef.current?.(sessaoPendenteMfa.current, true)
            .catch(() => setErroTroca('Não foi possível continuar pelo link. Tente de novo.'))
            .finally(() => setCarregandoTroca(false));
        }}
        onManterAtual={() => {
          limparRetornoEmailGuardado();
          setTrocaConta(null);
          segurandoRetornoRef.current = false;
          const sessao = sessaoPendenteMfa.current;
          if (sessao && aplicarSessaoRef.current) void aplicarSessaoRef.current(sessao);
        }}
      />
    );
  }
  if (supabaseConfigurado && ehRotaConfirmar(hashAtual)) {
    return (
      <TelaConfirmarEmail
        rota={lerRotaConfirmar(hashAtual)}
        onConfirmado={(sessao, tipoLink) => {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
          setHashAtual('');
          concluirLinkEmailRef.current?.(sessao, tipoLink);
        }}
        onVoltar={(modo, motivo) => {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
          setHashAtual('');
          segurandoRetornoRef.current = false;
          setEntradaLogin({
            erro: motivo === 'expirado' ? lerRetornoAuth('#error=access_denied&error_code=otp_expired') : null,
            email: '',
            modo,
          });
          // Se já havia sessão aberta, ela volta a valer.
          void obterSessao()
            .then((sessao) => {
              if (sessao && aplicarSessaoRef.current) return aplicarSessaoRef.current(sessao);
            })
            .catch(() => undefined);
        }}
      />
    );
  }
  if (erroVerificacaoMfa && !usuario) {
    return (
      <main className="login-fundo login-fundo-centro">
        <div className="login-caixa login-caixa-estreita">
          <div className="marca"><MarcaIcone /><div><strong>HelpDesk Pro</strong><span>Central de suporte de TI</span></div></div>
          <h1>Não foi possível verificar a sessão</h1>
          <p className="texto-suave">
            A checagem de segurança (verificação em duas etapas) não respondeu. Por segurança, a conta
            não entra sem essa confirmação. Confira a conexão e tente de novo.
          </p>
          <button
            type="button"
            className="botao-primario"
            onClick={() => {
              setErroVerificacaoMfa(false);
              const sessao = sessaoPendenteMfa.current;
              if (sessao && aplicarSessaoRef.current) void aplicarSessaoRef.current(sessao);
            }}
          >
            Tentar de novo
          </button>
          <button
            type="button"
            className="link-sair"
            onClick={() => {
              setErroVerificacaoMfa(false);
              sessaoPendenteMfa.current = null;
              void sairSupabase();
            }}
          >
            Sair desta conta
          </button>
        </div>
      </main>
    );
  }
  if (desafioMfa && !usuario) {
    return (
      <main className="login-fundo login-fundo-centro">
        <div className="login-caixa login-caixa-estreita">
          <div className="marca"><MarcaIcone /><div><strong>HelpDesk Pro</strong><span>Central de suporte de TI</span></div></div>
          <h1>Confirme que é você</h1>
          <p className="texto-suave">
            Esta conta tem verificação em duas etapas ({desafioMfa.nome}). Digite o código de 6 dígitos do
            aplicativo autenticador para terminar de entrar.
          </p>
          <form
            className="login-form"
            onSubmit={(e) => {
              e.preventDefault();
              setErroMfa('');
              setConfirmandoMfa(true);
              void confirmarCodigoTotp(desafioMfa.factorId, codigoMfa)
                .then(async () => {
                  setCodigoMfa('');
                  const sessao = sessaoPendenteMfa.current;
                  setDesafioMfa(null);
                  if (sessao && aplicarSessaoRef.current) await aplicarSessaoRef.current(sessao);
                })
                .catch((err) => setErroMfa(err instanceof Error ? err.message : 'Código não confere.'))
                .finally(() => setConfirmandoMfa(false));
            }}
          >
            <label>
              Código do autenticador
              <input
                maxLength={6}
                value={codigoMfa}
                onChange={(e) => setCodigoMfa(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                autoFocus
              />
            </label>
            {erroMfa && <p className="erro" role="alert">{erroMfa}</p>}
            <button type="submit" className="botao-primario" disabled={confirmandoMfa || codigoMfa.length !== 6}>
              {confirmandoMfa ? 'Confirmando…' : 'Confirmar e entrar'}
            </button>
            <button
              type="button"
              className="link-sair"
              onClick={() => {
                setDesafioMfa(null);
                sessaoPendenteMfa.current = null;
                void sairSupabase();
              }}
            >
              Não sou eu — sair desta conta
            </button>
          </form>
        </div>
      </main>
    );
  }
  if (contaDesativada && !usuario) {
    return (
      <main className="login-fundo login-fundo-centro">
        <div className="login-caixa login-caixa-estreita">
          <div className="marca"><MarcaIcone /><div><strong>HelpDesk Pro</strong><span>Central de suporte de TI</span></div></div>
          <h1>Conta desativada</h1>
          <p className="texto-suave">
            Esta conta foi desativada por quem administra o HelpDesk Pro e não acessa mais os chamados.
            Se foi engano, fale com a equipe de suporte.
          </p>
          <button
            type="button"
            className="botao-primario"
            onClick={() => { setContaDesativada(false); void sairSupabase(); }}
          >
            Sair
          </button>
        </div>
      </main>
    );
  }
  if (!usuario && apresentacaoPendente && !entradaLogin && !jaViuApresentacao(localStorage))
    return (
      <TelaApresentacao
        contaRealDisponivel={supabaseConfigurado}
        onConcluir={(destino) => {
          marcarApresentacaoVista(localStorage);
          setDestinoApresentacao(destino);
          setApresentacaoPendente(false);
        }}
      />
    );
  if (!usuario)
    return (
      <TelaLogin
        key={`${entradaLogin?.modo ?? destinoApresentacao ?? 'entrar'}:${entradaLogin?.email ?? ''}:${entradaLogin?.erro?.codigo ?? ''}`}
        onEntrarDemo={entrarDemo}
        supabaseDisponivel={supabaseConfigurado}
        retornoErro={entradaLogin?.erro ?? null}
        emailInicial={entradaLogin?.email ?? ''}
        modoInicial={entradaLogin?.modo ?? (destinoApresentacao === 'criar' ? 'criar' : 'entrar')}
        demoAbertaInicial={destinoApresentacao === 'demo'}
      />
    );

  const tecnico = usuario.papel === 'tecnico';
  const ver = (t: Tela) => podeVerTela(op.cargos, cargoAtual, t);
  const chatAguardando = contarAguardando(op.conversas);
  const aprovacoesPendentes = pendentesDeAprovacao(op.aprovacoes).length;
  const emailsNovos = op.caixa.filter((x) => x.estado === 'novo').length;
  // Entrada = e-mail + chat; o contador soma só o que o cargo enxerga.
  const telasEntrada = TELAS_ENTRADA.filter(ver);
  const contadorEntrada = (ver('caixa') ? emailsNovos : 0) + (ver('chat') ? chatAguardando : 0);
  const contadorAprovacoes = ver('aprovacoes') ? aprovacoesPendentes : 0;

  const itemDaTela = (t: Tela): ItemNav => ({
    tela: t,
    ...META_TELA[t],
    contador: t === 'aprovacoes' ? contadorAprovacoes : undefined,
  });

  // Destinos diários. "Novo" do técnico só aparece no celular (botão central);
  // no computador ele é ação no topo de Hoje e de Chamados.
  const navTecnico: ItemNav[] = tecnico
    ? [
        { tela: 'dashboard', rotulo: 'Hoje', icone: LayoutDashboard, atalho: 'd' },
        { tela: 'chamados', rotulo: 'Chamados', icone: Ticket, atalho: 'c' },
        { tela: 'novo', rotulo: 'Novo chamado', curto: 'Novo', icone: SquarePlus, atalho: 'n', classe: 'nav-novo nav-so-celular' },
        ...(telasEntrada.length
          ? [{ tela: telasEntrada[0], rotulo: 'Entrada', icone: Inbox, atalho: 'e', ativoEm: TELAS_ENTRADA, contador: contadorEntrada }]
          : []),
        { tela: 'conhecimento', rotulo: 'Base de conhecimento', curto: 'Base', icone: BookOpen, atalho: 'k', classe: 'nav-so-computador' },
      ]
    : [];
  // Início do solicitante: chamados distintos que aguardam a resposta dele OU
  // têm aviso não lido (lib/solicitante). O sininho segue contando avisos.
  const atencaoSolicitante = tecnico ? 0 : contarAtencaoSolicitante(chamadosVisiveis, chamadosComAvisoNovo);
  const navSolicitante: ItemNav[] = [
    {
      tela: 'inicio', rotulo: 'Início', icone: House, atalho: 'm',
      contador: atencaoSolicitante,
      dicaContador: atencaoSolicitante === 1 ? '1 chamado pede sua atenção' : `${atencaoSolicitante} chamados pedem sua atenção`,
    },
    { tela: 'catalogo', rotulo: 'Serviços', icone: LayoutGrid },
    { tela: 'novo', rotulo: 'Novo chamado', curto: 'Novo', icone: SquarePlus, atalho: 'n', classe: 'nav-novo nav-acao' },
    { tela: 'conhecimento', rotulo: 'Ajuda', icone: BookOpen, atalho: 'k', ativoEm: ['conhecimento', 'conversa'] },
  ];
  const itensNav = (tecnico ? navTecnico : navSolicitante).filter((i) => ver(i.tela));
  const hubs = tecnico
    ? HUBS_TECNICO.map((h) => ({ ...h, itens: h.telas.filter(ver).map(itemDaTela) })).filter((h) => h.itens.length > 0)
    : [];
  const ativoNaNav = (t: Tela) => telaEfetiva === t && !selecionado;
  const itemAtivo = (i: ItemNav) => !selecionado && (i.ativoEm ?? [i.tela]).includes(telaEfetiva);
  const telasConta = (tecnico ? CONTA_TECNICO : CONTA_SOLICITANTE).filter(ver);
  const maisTemAtivo =
    !selecionado &&
    (hubs.some((h) => h.itens.some((i) => ativoNaNav(i.tela))) ||
      telasConta.includes(telaEfetiva) ||
      (tecnico && telaEfetiva === 'conhecimento'));

  const tipoEsqueleto =
    telaEfetiva === 'dashboard' ? 'dashboard' : telaEfetiva === 'conhecimento' ? 'artigos' : visao === 'quadro' && telaEfetiva === 'chamados' ? 'quadro' : 'lista';
  // Skeleton só com carregamento real (carga inicial) ou Suspense de tela lazy —
  // nada de espera artificial ao trocar de tela com o dado já pronto.
  const mostrarEsqueleto = carregando;
  /** Trilha do detalhe no topo do conteúdo (no computador). A data longa saiu daqui. */
  const trilhaDetalhe = selecionado ? `${tecnico ? 'Chamados' : 'Meus chamados'} / ${selecionado.codigo}` : null;
  /** Título curto da barra superior do celular. */
  const tituloCurto = selecionado
    ? selecionado.codigo
    : TELAS_ENTRADA.includes(telaEfetiva)
      ? 'Entrada'
      : !tecnico && telaEfetiva === 'conhecimento'
        ? 'Ajuda'
        : !tecnico && telaEfetiva === 'catalogo'
          ? 'Serviços'
          : META_TELA[telaEfetiva].rotulo;
  const rotuloVoltar =
    telaEfetiva === 'chamados' || telaEfetiva === 'dashboard'
      ? 'Voltar para chamados'
      : telaEfetiva === 'inicio'
        ? 'Voltar para meus chamados'
        : `Voltar para ${META_TELA[telaEfetiva].rotulo.toLowerCase()}`;
  const ativosSelecionaveis = tecnico
    ? cadastrosDaEmpresa(op.ativos, empresaFiltroEfetivo).filter((a) => a.situacao !== 'baixado')
    : op.ativos.filter((a) => a.responsavel === usuario.nome && a.situacao !== 'baixado');
  const abrirDetalhe = (id: string) => {
    if (chamadosVisiveis.some((c) => c.id === id)) {
      setSelecionadoId(id);
      return;
    }
    const existe = chamados.some((c) => c.id === id);
    if (existe && tecnico && empresaFiltroEfetivo !== 'todas') {
      notificar('Esse chamado é de outra empresa e está fora do filtro atual.', 'info', {
        rotulo: 'Limpar filtro e abrir',
        onClick: () => {
          filtrarEmpresa('todas');
          setSelecionadoId(id);
        },
      });
      return;
    }
    if (existe) notificar('Esse chamado não está disponível para o seu usuário.', 'info');
  };
  const aprovacaoSel = selecionado ? aprovacaoDoChamado(op.aprovacoes, selecionado.codigo) : null;
  // Seletor de empresa só onde ele filtra; some se não há empresa (a não ser que um filtro antigo precise ser desfeito).
  const mostrarFiltroEmpresa =
    tecnico && !selecionado && TELAS_COM_FILTRO_EMPRESA.includes(telaEfetiva) && (op.empresas.length > 0 || empresaFiltroEfetivo !== 'todas');
  const mostrarAbasEntrada = tecnico && !selecionado && TELAS_ENTRADA.includes(telaEfetiva) && telasEntrada.length > 1;
  // Solicitante: a Ajuda reúne artigos e o chat com a TI (rota 'conversa') em duas abas.
  const mostrarAbasAjuda = !tecnico && !selecionado && (telaEfetiva === 'conhecimento' || telaEfetiva === 'conversa');
  const nomeCargo = tecnico
    ? cargoPorId(op.cargos, cargoAtual).nome
    : usuario.empresaId
      ? nomeEmpresa(op.empresas, usuario.empresaId)
      : (usuario.departamento ?? 'Sua conta');
  const backendCompleto =
    estadoBackend !== null && estadoBackend.v12 && estadoBackend.v13 && estadoBackend.v14;
  const seloModo =
    modoAcesso === 'supabase'
      ? {
          texto: tecnico ? 'Conta real' : 'Sua conta',
          titulo: backendCompleto
            ? 'Conta real: chamados e cadastros ficam salvos na sua conta'
            : 'Conta real: chamados ficam salvos na sua conta; alguns cadastros ainda ficam neste navegador',
          classe: 'selo-conectado',
        }
      : { texto: tecnico ? 'Demo' : 'Exemplo', titulo: 'Modo demonstração: dados de exemplo, só neste navegador', classe: '' };

  function alternarHub(id: IdHub) {
    const aberto = !hubsAbertos[id];
    setHubsAbertos((m) => ({ ...m, [id]: aberto }));
    salvarHub(id, aberto);
  }

  function abrirAtalhos() {
    setMaisAberto(false);
    setAtalhosAbertos(true);
  }

  // Conta: telas pessoais + preferências + sair. Mesma lista no menu do rodapé e na folha "Mais".
  const itensConta: ItemConta[] = [
    ...telasConta.map((t) => ({
      id: t,
      rotulo: META_TELA[t].rotulo,
      icone: META_TELA[t].icone,
      grupo: !tecnico && t === 'equipamentos' ? 1 : 2,
      secao: (!tecnico && t === 'equipamentos' ? 'atendimento' : 'conta') as 'atendimento' | 'conta',
      ativo: ativoNaNav(t),
      onSelecionar: () => irPara(t),
    })),
    { id: 'ajuda-publica', rotulo: tecnico ? 'Central de ajuda pública' : 'Ajuda sem entrar', icone: LifeBuoy, grupo: 3, secao: 'conta' as const, href: ROTA_AJUDA },
    { id: 'atalhos', rotulo: 'Atalhos de teclado', icone: Keyboard, grupo: 3, secao: 'conta' as const, onSelecionar: abrirAtalhos },
    ...(modoAcesso === 'demo'
      ? [{ id: 'restaurar', rotulo: 'Voltar aos dados de exemplo', icone: RotateCcw, grupo: 4, secao: 'conta' as const, onSelecionar: () => setConfirmarExemplos(true) }]
      : []),
    { id: 'sair', rotulo: 'Sair', icone: LogOut, grupo: 4, secao: 'conta' as const, onSelecionar: () => void sair() },
  ];

  function contadorNav(n: number | undefined) {
    return n ? <span className="contador">{n}</span> : null;
  }

  function botaoNav(item: ItemNav, extraClasse = '') {
    const Ic = item.icone;
    const ativo = itemAtivo(item);
    return (
      <button
        key={item.rotulo}
        type="button"
        className={[ativo ? 'ativo' : '', item.classe ?? '', extraClasse].join(' ').trim() || undefined}
        aria-current={ativo ? 'page' : undefined}
        onClick={() => irPara(item.tela)}
        title={[item.atalho ? `${item.rotulo} (atalho: ${item.atalho})` : item.rotulo, item.contador ? item.dicaContador : ''].filter(Boolean).join(' · ')}
      >
        <Ic size={18} className="icone" />
        <span className="nav-rotulo nav-rotulo-longo">{item.rotulo}</span>
        <span className="nav-rotulo nav-rotulo-curto">{item.curto ?? item.rotulo}</span>
        {contadorNav(item.contador)}
      </button>
    );
  }

  /** onSalvar* das telas: permissão conferida no handler, não só escondendo botão. */
  function salvarGuardado<K extends keyof typeof op>(
    permissao: Permissao,
    parte: K,
    valor: (typeof op)[K],
    acao: Parameters<typeof auditar>[0],
    alvo: string,
    detalhe: string,
  ) {
    if (!pode(permissao)) {
      notificar('Seu cargo não altera este cadastro.', 'erro');
      return false;
    }
    atualizarOp(parte, valor as never);
    auditar(acao, alvo, detalhe);
    return true;
  }

  // ---- Onda 3: base governada, NPS/CES, loop, rascunho de artigo ----------
  function salvarOnda3(dados: DadosOnda3, detalhe: string) {
    salvarGuardado('conhecimento.gerenciar', 'onda3', dados, 'config.alterar', 'Base de conhecimento', detalhe);
  }

  /** Onda 4: cada tela salva com a sua permissão (status/campo/cmdb/importação). */
  function salvarOnda4(permissao: Permissao, dados: DadosOnda4, detalhe: string) {
    salvarGuardado(permissao, 'onda4', dados, 'config.alterar', 'Onda 4 (status/campo/CMDB)', detalhe);
  }

  /** Importação CSV de chamados: mesma abertura de sempre, um por linha válida. */
  async function importarChamadosCsv(linhas: LinhaImportacao[]): Promise<number> {
    let importados = 0;
    for (const linha of linhas) {
      const d = chamadoDaLinha(linha);
      const novo = await criarChamado({
        titulo: d.titulo,
        descricao: d.descricao,
        categoria: d.categoria,
        prioridade: d.prioridade,
        departamento: d.departamento || usuario?.departamento || '',
        anexos: [],
        ...(d.solicitante ? { solicitante: d.solicitante } : {}),
      });
      if (novo) importados++;
    }
    if (importados) auditar('chamado.criar', 'importação CSV', `${importados} chamado(s) importado(s)`);
    return importados;
  }

  function registrarBuscaInterna(termo: string) {
    atualizarOp('onda3', (atual) => ({
      ...atual,
      buscasSemResultado: registrarBuscaSemResultado(atual.buscasSemResultado, termo, 'interna'),
    }));
  }

  function avaliarExtra(chamado: Chamado, nps: number | null, ces: number | null, comentario: string) {
    const avaliacao = {
      chamadoId: chamado.id,
      codigo: chamado.codigo,
      nps,
      ces,
      comentario,
      sentimento: sentimentoDoTexto(comentario),
      em: new Date().toISOString(),
      empresaId: empresaDeChamado(chamado),
    };
    atualizarOp('onda3', (atual) => {
      if (atual.avaliacoes.some((a) => a.codigo === chamado.codigo)) return atual;
      return {
        ...atual,
        avaliacoes: [...atual.avaliacoes, avaliacao],
        // CSAT baixo pode já ter criado a tarefa: soma os motivos do NPS/CES.
        tarefasLoop: registrarTarefaLoop(atual.tarefasLoop, chamado, avaliacao),
      };
    });
    auditar('chamado.avaliar', chamado.codigo, `NPS ${nps ?? '—'} · esforço ${ces ?? '—'}`);
    notificar('Obrigado pelas respostas!');
  }

  function concluirTarefaLoop(id: string) {
    if (!podeGerenciar) {
      notificar('Seu cargo não conclui tarefas de fechamento de loop.', 'erro');
      return;
    }
    atualizarOp('onda3', (atual) => ({
      ...atual,
      tarefasLoop: atual.tarefasLoop.map((t) =>
        t.id === id ? { ...t, estado: 'concluida' as const, concluidaEm: new Date().toISOString() } : t,
      ),
    }));
    auditar('config.alterar', 'Fechamento de loop', 'tarefa de nota baixa concluída');
  }

  function criarRascunhoArtigo(chamado: Chamado) {
    if (!pode('conhecimento.gerenciar')) {
      notificar('Seu cargo não edita artigos da base.', 'erro');
      return;
    }
    const rascunho = rascunhoDeChamado(chamado, usuario?.nome ?? 'Equipe de suporte');
    atualizarOp('onda3', (atual) => ({ ...atual, artigos: [...atual.artigos, rascunho] }));
    auditar('config.alterar', 'Base de conhecimento', `rascunho de artigo gerado do ${chamado.codigo}`);
    setSelecionadoId(null);
    setTela('conhecimento');
    setAbrirGovernancaSinal((n) => n + 1);
    notificar('Rascunho criado na governança da base. Revise e publique.');
  }

  // ---- Onda 5: assistente governado, correlação, retenção, onboarding ----
  function registrarUsoAssistente(chamado: Chamado, oQue: string) {
    const chave = `${chamado.id}:${oQue}`;
    if (assistenteUsadoRef.current.has(chave)) return;
    assistenteUsadoRef.current.add(chave);
    auditar('assistente.usar', chamado.codigo, oQue);
  }

  function salvarOnda5(dados: DadosOnda5) {
    atualizarOp('onda5', dados);
  }

  async function aceitarCorrelacao(grupo: GrupoCorrelacao) {
    if (!pode('itil.gerenciar')) {
      notificar('Seu cargo não gerencia problemas (ITIL).', 'erro');
      return;
    }
    const maiorPrioridade = grupo.chamados.some((c) => c.prioridade === 'critica')
      ? 'critica'
      : grupo.chamados.some((c) => c.prioridade === 'alta')
        ? 'alta'
        : 'media';
    const { novoProblema } = await import('./lib/itil');
    const problema = novoProblema(
      {
        titulo: grupo.tituloSugerido,
        descricao: `Agrupado pela correlação de chamados parecidos: ${grupo.motivos.join('; ')}.`,
        prioridade: maiorPrioridade,
        responsavel: usuario?.nome ?? 'Equipe de suporte',
        chamados: grupo.chamados.map((c) => c.codigo),
      },
      opRef.current.problemas,
    );
    atualizarOp('problemas', (l) => [problema, ...l]);
    auditar('correlacao.decidir', problema.codigo, `aceitou agrupar ${grupo.chamados.map((c) => c.codigo).join(', ')}`);
    notificar(`Problema ${problema.codigo} criado com ${grupo.chamados.length} chamados ligados.`);
  }

  function recusarCorrelacao(grupo: GrupoCorrelacao) {
    if (!pode('itil.gerenciar')) {
      notificar('Seu cargo não gerencia problemas (ITIL).', 'erro');
      return;
    }
    atualizarOp('onda5', (atual) => ({
      ...atual,
      correlacoesRecusadas: [...new Set([...atual.correlacoesRecusadas, grupo.assinatura])],
    }));
    auditar('correlacao.decidir', grupo.chamados.map((c) => c.codigo).join(', '), 'recusou: não é a mesma causa');
    notificar('Entendido — este grupo não será sugerido de novo.');
  }

  async function aplicarRetencao(alvos: Chamado[], acao: AcaoRetencao) {
    if (!pode('retencao.gerenciar')) {
      notificar('Seu cargo não aplica retenção LGPD.', 'erro');
      return;
    }
    let feitos = 0;
    for (const alvo of alvos) {
      const anterior = chamadosRef.current.find((c) => c.id === alvo.id);
      if (!anterior || anterior.status !== 'fechado') continue;
      try {
        const salvo = await enfileirar(() =>
          acao === 'anonimizar'
            ? repositorio.anonimizarChamado(anterior)
            : repositorio.atualizarChamado(aplicarRetencaoEm(anterior, acao), anterior),
        );
        marcarMeu(salvo.id);
        setChamados((l) => inserirOuSubstituir(l, salvo));
        feitos++;
      } catch (e) {
        notificar(`${alvo.codigo}: ${erroDe(e)}`, 'erro');
      }
    }
    if (feitos) {
      auditar(
        'retencao.aplicar',
        'chamados fechados',
        `${acao === 'arquivar' ? 'arquivou' : 'anonimizou'} ${feitos} chamado(s) fechado(s) há mais de ${opRef.current.onda5.retencao.meses} meses, com confirmação`,
      );
      notificar(
        acao === 'arquivar'
          ? `${feitos} chamado(s) arquivado(s) pela retenção.`
          : `${feitos} chamado(s) anonimizado(s) pela retenção.`,
      );
    }
  }

  function alternarAssistente(empresaId: string | null, nome: string) {
    if (!pode('assistente.gerenciar')) { notificar('Seu cargo não altera o assistente local.', 'erro'); return; }
    const chave = empresaId ?? 'sem-empresa';
    const estavaLigado = assistenteLigado(opRef.current.onda5, empresaId);
    salvarOnda5({
      ...opRef.current.onda5,
      assistenteDesligadoEm: estavaLigado
        ? [...opRef.current.onda5.assistenteDesligadoEm, chave]
        : opRef.current.onda5.assistenteDesligadoEm.filter((e) => e !== chave),
    });
    auditar('assistente.alterar', nome, estavaLigado ? 'assistente local desligado para esta empresa' : 'assistente local ligado para esta empresa');
    notificar(estavaLigado ? `Assistente desligado para ${nome}.` : `Assistente ligado para ${nome}.`);
  }

  function renderTela() {
    if (!usuario) return null;
    const u = usuario;
    switch (telaEfetiva) {
      case 'inicio':
        return (
          <InicioSolicitanteR
            usuario={u}
            chamados={chamadosVisiveis}
            artigos={artigosValidos}
            onAbrir={abrirDetalhe}
            onNovo={() => irPara('novo')}
            onConhecimento={() => irPara('conhecimento')}
            onAbrirArtigo={setArtigoAbertoId}
          />
        );
      case 'dashboard':
        return (
          <DashboardR
            chamados={chamadosVisiveis}
            politica={op.politica}
            nomeUsuario={u.nome}
            onAbrir={abrirDetalhe}
            onVerChamados={(filtro) => {
              setFiltroFilaInicial(filtro ?? null);
              setTela('chamados');
            }}
            onVerExpediente={ver('expediente') ? () => irPara('expediente') : undefined}
            onVerRelatorios={ver('relatorios') ? () => irPara('relatorios') : undefined}
            onNovo={ver('novo') ? () => irPara('novo') : undefined}
          />
        );
      case 'chamados':
        return (
          <ListaChamadosR
            chamados={chamadosVisiveis}
            usuario={u}
            podeGerenciar={podeGerenciar}
            visao={visao}
            destacadoId={destacadoId}
            onMudarVisao={mudarVisao}
            onAbrir={abrirDetalhe}
            onNovo={() => setTela('novo')}
            onAtualizar={(novo, msg) => void atualizarChamado(novo, msg)}
            podeExportarCsv={pode('relatorios.ver')}
            onExportado={(nome) => auditar('relatorio.exportar', nome, 'CSV da fila')}
            nomeEmpresa={(id) => nomeEmpresa(op.empresas, id)}
            onComentar={(c, texto) => comentar(c, texto, [])}
            tecnicos={tecnicos.map((t) => t.nome)}
            equipes={op.equipes}
            atribuicoes={op.atribuicoes}
            onLote={(selecionados, acao) => void aplicarAcaoLote(selecionados, acao)}
            filtroInicial={filtroFilaInicial}
            onFiltroInicialAplicado={() => setFiltroFilaInicial(null)}
          />
        );
      case 'conhecimento':
        return (
          <BaseConhecimentoR
            artigos={artigosValidos}
            podeGerenciar={pode('conhecimento.gerenciar')}
            podeEditar={pode('conhecimento.gerenciar')}
            onAbrirArtigo={setArtigoAbertoId}
            onNovoChamado={() => irPara('novo')}
            onAuditar={(detalhe) => auditar('config.alterar', 'Base de conhecimento', detalhe)}
            dadosOnda3={op.onda3}
            chamados={chamadosOperacao}
            empresas={op.empresas}
            usuarioNome={u.nome}
            abrirGovernanca={abrirGovernancaSinal}
            onSalvarOnda3={salvarOnda3}
            onBuscaSemResultado={registrarBuscaInterna}
          />
        );
      case 'caixa':
        return (
          <CaixaEmail
            itens={op.caixa}
            chamados={chamadosOperacao}
            modo={escopo}
            onAtualizarItens={(itens) => { if (pode('email.gerenciar')) atualizarOp('caixa', itens); else notificar('Seu cargo não gerencia a caixa de e-mail.', 'erro'); }}
            onConverter={converterEmail}
            onAnexar={anexarEmail}
            onAbrirChamado={abrirDetalhe}
          />
        );
      case 'macros':
        return (
          <TelaMacros
            macros={macrosVisiveisPara(op.macros, u)}
            usuario={u}
            equipes={op.equipes}
            onSalvar={(lista, detalhe) => {
              // A tela só vê as macros da pessoa + equipe: salvar não apaga
              // a macro pessoal de outro técnico que ela nem enxerga.
              const visiveis = new Set(macrosVisiveisPara(opRef.current.macros, u).map((m) => m.id));
              const mescladas = [...opRef.current.macros.filter((m) => !visiveis.has(m.id)), ...lista];
              salvarGuardado('config.gerenciar', 'macros', mescladas, 'config.alterar', 'Macros', detalhe);
            }}
          />
        );
      case 'catalogo':
        return (
          <Catalogo
            key={`${donoRascunho}|${servicoInicial ?? 'catalogo'}`}
            donoRascunho={donoRascunho}
            servicoInicialId={servicoInicial}
            servicos={op.servicos}
            equipes={op.equipes}
            podeGerenciar={pode('catalogo.gerenciar')}
            usuario={u}
            ativos={ativosSelecionaveis}
            onPedir={criarEAbrir}
            onEnviarAnexo={enviarAnexo}
            onNovoChamado={() => irPara('novo')}
            onSalvar={(lista, detalhe) => salvarGuardado('catalogo.gerenciar', 'servicos', lista, 'config.alterar', 'Catálogo de serviços', detalhe)}
          />
        );
      case 'ativos':
        return (
          <TelaAtivosR
            ativos={cadastrosDaEmpresa(op.ativos, empresaFiltroEfetivo)}
            chamados={chamadosOperacao}
            modo={escopo}
            onAbrirChamado={abrirDetalhe}
            onSalvar={(lista, detalhe) => salvarGuardado('ativos.gerenciar', 'ativos', mesclarFiltrados(op.ativos, cadastrosDaEmpresa(op.ativos, empresaFiltroEfetivo), lista), 'config.alterar', 'Ativos', detalhe)}
          />
        );
      case 'equipamentos':
        return (
          <MeusEquipamentosR
            ativos={op.ativos}
            chamados={chamadosVisiveis}
            usuario={u}
            modo={escopo}
            onAbrirChamado={abrirDetalhe}
            onNovoChamado={(ativoId) => {
              setAtivoInicial(ativoId);
              setTela('novo');
              setSelecionadoId(null);
            }}
          />
        );
      case 'automacao':
        return (
          <AutomacaoR
            regras={op.regras}
            execucoes={op.execucoes}
            macros={op.macros}
            tecnicos={tecnicos}
            chamados={chamadosOperacao}
            modo={escopo}
            onAbrirChamado={abrirDetalhe}
            onSalvar={(lista, detalhe) => salvarGuardado('automacao.gerenciar', 'regras', lista, 'config.alterar', 'Regras de automação', detalhe)}
            onLimparLog={() => { if (pode('automacao.gerenciar')) atualizarOp('execucoes', []); }}
          />
        );
      case 'expediente':
        return (
          <TelaExpedienteR
            politica={op.politica}
            chamados={chamadosOperacao}
            onSalvar={(p, detalhe) => salvarGuardado('config.gerenciar', 'politica', p, 'config.alterar', 'Expediente e SLA', detalhe)}
            empresas={op.empresas}
            equipes={op.equipes}
            configOnda2={op.onda2}
            onSalvarOnda2={(c, detalhe) => salvarGuardado('config.gerenciar', 'onda2', c, 'config.alterar', 'Aguardando e meta interna', detalhe)}
          />
        );
      case 'integracoes':
        return (
          <Integracoes
            webhooks={op.webhooks}
            disparos={op.disparos}
            modo={escopo}
            usuarioNome={u.nome}
            conexoes={op.integracoesConectadas}
            onSalvarConexoes={(lista, detalhe) => salvarGuardado('integracoes.gerenciar', 'integracoesConectadas', lista, 'config.alterar', 'Marketplace de integrações', detalhe)}
            onSalvar={(lista, detalhe) => salvarGuardado('integracoes.gerenciar', 'webhooks', lista, 'config.alterar', 'Webhooks', detalhe)}
            onLimparLog={() => { if (pode('integracoes.gerenciar')) atualizarOp('disparos', []); }}
            onRegistrarDisparo={(d) => { if (pode('integracoes.gerenciar')) atualizarOp('disparos', (l) => [d, ...l].slice(0, LIMITE_LOG)); }}
          />
        );
      case 'auditoria':
        return <TelaAuditoria registros={op.auditoria} modo={escopo} />;
      case 'chat':
        return (
          <TelaChatR
            conversas={op.conversas}
            usuario={u}
            modo={escopo}
            onAtualizar={(fn) => { if (pode('chat.atender')) atualizarOp('conversas', fn); else notificar('Seu cargo não atende o chat.', 'erro'); }}
            onCriarChamado={criarChamadoDoChat}
            onAbrirChamado={abrirPorCodigo}
          />
        );
      case 'conversa':
        return <ChatSolicitante key={donoRascunho} usuario={u} conversas={op.conversas} modo={escopo} donoRascunho={donoRascunho} onAtualizar={(fn) => atualizarOp('conversas', fn)} onAbrirChamado={abrirPorCodigo} />;
      case 'equipes':
        return (
          <TelaEquipesR
            equipes={op.equipes}
            atribuicoes={op.atribuicoes}
            chamados={chamadosOperacao}
            tecnicos={tecnicos}
            modo={escopo}
            onTransferir={transferirEquipe}
            roteamento={op.roteamento}
            onSalvarRoteamento={(config, detalhe) => salvarGuardado('config.gerenciar', 'roteamento', config, 'config.alterar', 'Distribuição automática', detalhe)}
            onSalvarEquipes={(lista, detalhe) => salvarGuardado('config.gerenciar', 'equipes', lista, 'config.alterar', 'Equipes', detalhe)}
            onAbrirChamado={abrirDetalhe}
          />
        );
      case 'aprovacoes':
        return (
          <TelaAprovacoes
            aprovacoes={op.aprovacoes}
            chamados={chamadosOperacao}
            usuario={u}
            modo={escopo}
            onDecidir={decidirAprovacao}
            onAbrirChamado={abrirPorCodigo}
          />
        );
      case 'contratos':
        return (
          <TelaContratosR
            contratos={cadastrosDaEmpresa(op.contratos, empresaFiltroEfetivo)}
            apontamentos={op.apontamentos}
            chamados={chamadosOperacao}
            modo={escopo}
            onSalvar={(lista, detalhe) => salvarGuardado('contratos.gerenciar', 'contratos', mesclarFiltrados(op.contratos, cadastrosDaEmpresa(op.contratos, empresaFiltroEfetivo), lista), 'config.alterar', 'Contratos e horas', detalhe)}
            onAbrirChamado={abrirPorCodigo}
          />
        );
      case 'relatorios':
        return (
          <TelaRelatoriosR
            dados={{
              chamados: chamadosOperacao,
              equipes: op.equipes,
              atribuicoes: op.atribuicoes,
              contratos: cadastrosDaEmpresa(op.contratos, empresaFiltroEfetivo),
              apontamentos: op.apontamentos,
              aprovacoes: op.aprovacoes,
              conversas: op.conversas,
            }}
            visoes={op.visoesRelatorio}
            modo={escopo}
            onSalvarVisoes={(lista, detalhe) => salvarGuardado('relatorios.ver', 'visoesRelatorio', lista, 'config.alterar', 'Relatórios personalizados', detalhe)}
            onExportado={(formato, nome) => auditar('relatorio.exportar', nome, formato)}
            dadosOnda3={op.onda3}
            empresaFiltro={empresaFiltroEfetivo}
            podeGerenciarLoop={podeGerenciar}
            onConcluirTarefaLoop={concluirTarefaLoop}
            onAbrirChamado={abrirDetalhe}
          />
        );
      case 'empresas':
        return (
          <TelaEmpresasR
            empresas={op.empresas}
            chamados={chamados}
            filtro={empresaFiltroEfetivo}
            modo={escopo}
            onFiltrar={filtrarEmpresa}
            onSalvar={(lista, detalhe) => salvarGuardado('empresas.gerenciar', 'empresas', lista, 'config.alterar', 'Empresas', detalhe)}
            onAbrirAssistente={pode('assistente.gerenciar') ? () => irPara('assistente') : undefined}
          />
        );
      case 'itil':
        return (
          <TelaItil
            problemas={op.problemas}
            mudancas={op.mudancas}
            chamados={chamadosOperacao}
            tecnicos={tecnicos.map((t) => t.nome)}
            usuarioNome={u.nome}
            podeGerenciar={pode('itil.gerenciar')}
            modo={escopo}
            onSalvarProblemas={(lista, detalhe) => salvarGuardado('itil.gerenciar', 'problemas', lista, 'itil.alterar', 'Problemas', detalhe)}
            onSalvarMudancas={(lista, detalhe) => salvarGuardado('itil.gerenciar', 'mudancas', lista, 'itil.alterar', 'Mudanças', detalhe)}
            onRefletirProblema={(problema) => void refletirProblema(problema)}
            onAbrirChamado={abrirPorCodigo}
            correlacoes={correlacoesItil}
            onAceitarCorrelacao={aceitarCorrelacao}
            onRecusarCorrelacao={recusarCorrelacao}
          />
        );
      case 'plantao':
        return (
          <TelaPlantaoR
            turnos={op.plantoes}
            equipes={op.equipes}
            tecnicos={tecnicos.map((t) => t.nome)}
            podeGerenciar={pode('plantao.gerenciar')}
            modo={escopo}
            onSalvar={(lista, detalhe) => salvarGuardado('plantao.gerenciar', 'plantoes', lista, 'plantao.alterar', 'Escala de plantão', detalhe)}
          />
        );
      case 'permissoes':
        return (
          <TelaPermissoes
            cargos={op.cargos}
            atribuicoes={op.atribuicoesCargo}
            pessoas={[
              ...new Set([
                u.nome,
                ...tecnicos.map((t) => t.nome),
                ...op.atribuicoesCargo.map((a) => a.nome),
              ]),
            ]}
            meuNome={u.nome}
            meuId={u.id ?? null}
            meuCargo={cargoAtual}
            podeEditar={pode('cargos.editar')}
            modo={escopo}
            pessoasServidor={
              modoAcesso === 'supabase' && pessoasServidor && pessoasServidor.uid === u.id ? pessoasServidor.lista : null
            }
            erroPessoasServidor={modoAcesso === 'supabase' ? erroPessoasServidor : null}
            onTrocarCargoServidor={trocarCargoServidor}
            onRecarregarPessoas={() => setRecargaPessoas((n) => n + 1)}
            onSalvarCargos={(lista, detalhe) => salvarGuardado('cargos.editar', 'cargos', lista, 'cargos.alterar', 'Matriz de permissões', detalhe)}
            onSalvarAtribuicoes={(lista, detalhe) => salvarGuardado('cargos.editar', 'atribuicoesCargo', lista, 'cargos.alterar', 'Cargo de pessoa', detalhe)}
          />
        );
      case 'backup':
        return (
          <TelaBackup
            modo={escopo}
            chamadosAtuais={chamados.length}
            historico={op.backups}
            onExportar={exportarBackup}
            onRestaurar={restaurarBackup}
          />
        );
      case 'aplicativo':
        return <TelaAplicativo papel={u.papel} onAviso={(m) => notificar(m, 'info')} />;
      case 'seguranca':
        return (
          <TelaSeguranca
            usuario={u}
            modo={escopo}
            onAuditar={(detalhe) => auditar('mfa.alterar', 'conta', detalhe)}
            onAviso={(m, tipo) => notificar(m, tipo === 'erro' ? 'erro' : 'info')}
            onAbrirPerfil={() => irPara('perfil')}
          />
        );
      case 'privacidade':
        return (
          <Privacidade
            usuario={u}
            modo={escopo}
            chamados={chamados}
            ativos={op.ativos}
            auditoria={op.auditoria}
            residuos={{ caixa: op.caixa, aprovacoes: op.aprovacoes, apontamentos: op.apontamentos, plantoes: op.plantoes, equipes: op.equipes, atribuicoesCargo: op.atribuicoesCargo, conversas: op.conversas }}
            onExportar={(pacote) => {
              baixarJson(`meus-dados-helpdesk-pro-${new Date().toISOString().slice(0, 10)}.json`, pacote);
              auditar('lgpd.exportar', 'titular', 'pacote JSON gerado');
              notificar('Arquivo com seus dados baixado.');
            }}
            onApagar={apagarMeusDados}
            onPedirExclusao={pedirExclusaoReal}
            onAbrirRetencao={pode('retencao.gerenciar') ? () => irPara('retencao') : undefined}
          />
        );
      case 'status':
        return (
          <TelaStatus
            dados={op.onda4}
            podeGerenciar={pode('status.gerenciar')}
            usuarioNome={u.nome}
            modo={escopo}
            empresas={op.empresas}
            onSalvar={(dados, detalhe) => salvarOnda4('status.gerenciar', dados, detalhe)}
          />
        );
      case 'campo':
        return (
          <TelaCampo
            dados={op.onda4}
            chamados={chamadosOperacao}
            tecnicos={tecnicos.map((t) => t.nome)}
            usuarioNome={u.nome}
            podeGerenciar={pode('campo.gerenciar')}
            modo={escopo}
            onSalvar={(dados, detalhe) => salvarOnda4('campo.gerenciar', dados, detalhe)}
            onAbrirChamado={abrirPorCodigo}
          />
        );
      case 'cmdb':
        return (
          <TelaCmdb
            dados={op.onda4}
            podeGerenciar={pode('cmdb.gerenciar')}
            ativos={op.ativos}
            modo={escopo}
            onSalvar={(dados, detalhe) => salvarOnda4('cmdb.gerenciar', dados, detalhe)}
          />
        );
      case 'importar':
        return (
          <TelaImportar
            dados={op.onda4}
            ativos={op.ativos}
            titulosChamados={chamadosOperacao.map((c) => c.titulo)}
            modo={escopo}
            onImportarChamados={importarChamadosCsv}
            onImportarAtivos={(novos) => {
              if (!pode('importacao.gerenciar')) { notificar('Seu cargo não importa dados.', 'erro'); return; }
              atualizarOp('ativos', [...opRef.current.ativos, ...novos]);
              auditar('config.alterar', 'Ativos', `importação CSV: ${novos.length} ativo(s)`);
            }}
            onSalvar={(dados, detalhe) => salvarOnda4('importacao.gerenciar', dados, detalhe)}
          />
        );
      case 'campos':
        return (
          <TelaCampos
            config={op.onda2}
            onSalvar={(c, detalhe) => salvarGuardado('config.gerenciar', 'onda2', c, 'config.alterar', 'Campos do chamado', detalhe)}
          />
        );
      case 'retencao':
        return (
          <TelaRetencao
            config={op.onda5.retencao}
            chamados={chamados}
            modo={escopo}
            agora={agoraDoRelogio()}
            onSalvarConfig={(config: ConfigRetencao) => {
              if (!pode('retencao.gerenciar')) { notificar('Seu cargo não altera a retenção de dados.', 'erro'); return; }
              salvarOnda5({ ...opRef.current.onda5, retencao: config });
              auditar('config.alterar', 'Retenção LGPD', `política ${config.ativa ? 'ativa' : 'desligada'}, ${config.meses} meses, ${config.acao}`);
            }}
            onAplicar={aplicarRetencao}
          />
        );
      case 'assistente':
        return (
          <TelaAssistente
            empresas={op.empresas}
            desligadoEm={op.onda5.assistenteDesligadoEm}
            onAlternar={alternarAssistente}
          />
        );
      case 'perfil':
        return (
          <TelaPerfil
            usuario={u}
            contaReal={modoAcesso === 'supabase'}
            tema={tema}
            onTema={setTema}
            onSalvarNome={salvarNomeDoPerfil}
            onSalvarFoto={salvarFotoDoPerfil}
            onRemoverFoto={removerFotoDoPerfil}
            onTrocarSenha={trocarSenha}
            onAviso={(m, tipo) => notificar(m, tipo === 'erro' ? 'erro' : 'info')}
            onAbrirSeguranca={() => irPara('seguranca')}
          />
        );
      default:
        return (
          <NovoChamado
            key={`${donoRascunho}|${ativoInicial ?? 'novo'}`}
            donoRascunho={donoRascunho}
            artigos={artigosValidos}
            ativos={ativosSelecionaveis}
            ativoInicialId={ativoInicial}
            departamentoInicial={u.departamento}
            podeGerenciar={podeGerenciar}
            onCriar={criarEAbrir}
            onCancelar={() => setTela(telaInicial(u.papel))}
            onAbrirArtigo={setArtigoAbertoId}
            onEnviarAnexo={enviarAnexo}
            onVoltarInicio={() => setTela(telaInicial(u.papel))}
            onCatalogo={() => irPara('catalogo')}
            meusAbertos={chamadosVisiveis.filter(
              (c) => c.status !== 'resolvido' && c.status !== 'fechado' &&
                (u.id ? c.solicitanteId === u.id : c.solicitante === u.nome),
            )}
            onAcompanharExistente={abrirDetalhe}
          />
        );
    }
  }

  return (
    <FotosPerfilProvider fotos={fotosPerfis}>
    <div className={`layout layout-${usuario.papel}`}>
      <a className="pular-conteudo" href="#conteudo">
        Pular para o conteúdo
      </a>
      <aside className="sidebar">
        <div className="marca">
          <MarcaIcone />
          <div>
            <strong>HelpDesk Pro</strong>
            <span>Suporte de TI</span>
          </div>
          {/* Celular: a barra superior mostra só o nome da tela (o sino fica à direita).
              Texto via CSS (data-titulo): não duplica o h1 para leitor de tela nem nas buscas por texto. */}
          <span className="marca-tela" data-titulo={tituloCurto} aria-hidden="true" />
        </div>
        <nav aria-label="Navegação principal">
          {itensNav.map((item) => botaoNav(item))}
          <button type="button" className="nav-busca" onClick={() => setBuscaAberta(true)} aria-keyshortcuts="Control+K">
            <Search size={18} className="icone" />
            <span className="nav-rotulo nav-rotulo-longo">Busca rápida</span>
            <span className="nav-rotulo nav-rotulo-curto">Buscar</span>
            <kbd>Ctrl K</kbd>
          </button>
          {hubs.length > 0 && (
            <div className="nav-hubs">
              {hubs.map((h) => {
                const aberto = !!hubsAbertos[h.id];
                const temAtivo = h.itens.some((i) => ativoNaNav(i.tela));
                const pendentesFechado = !aberto ? h.itens.reduce((n, i) => n + (i.contador ?? 0), 0) : 0;
                return (
                  <div key={h.id} className={`nav-hub${temAtivo ? ' nav-hub-com-ativo' : ''}`}>
                    <button
                      type="button"
                      className="nav-hub-titulo"
                      aria-expanded={aberto}
                      aria-controls={`nav-hub-${h.id}`}
                      onClick={() => alternarHub(h.id)}
                    >
                      <ChevronDown size={15} className="icone nav-hub-seta" aria-hidden="true" />
                      <span className="nav-hub-rotulo">{h.rotulo}</span>
                      {pendentesFechado > 0 && (
                        <span className="contador">
                          {pendentesFechado}
                          <span className="visualmente-oculto"> pendentes</span>
                        </span>
                      )}
                    </button>
                    <div id={`nav-hub-${h.id}`} className="nav-hub-itens" role="group" aria-label={h.rotulo} hidden={!aberto}>
                      {h.itens.map((item) => botaoNav(item, 'nav-item-hub'))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <button
            type="button"
            className={`nav-mais${maisAberto || maisTemAtivo ? ' ativo' : ''}`}
            onClick={() => setMaisAberto(true)}
            aria-haspopup="dialog"
          >
            <Ellipsis size={18} className="icone" />
            <span className="nav-rotulo nav-rotulo-curto">Mais</span>
          </button>
        </nav>
        <div className="sidebar-rodape">
          <MenuConta
            rotuloBotao="Conta:"
            conteudoBotao={
              <>
                <Avatar nome={usuario.nome} />
                <span className="conta-texto">
                  <strong>{usuario.nome}</strong>
                  <span>{nomeCargo}</span>
                </span>
              </>
            }
            cabecalho={
              <>
                <strong>{usuario.nome}</strong>
                <span>
                  {tecnico
                    ? cargoPorId(op.cargos, cargoAtual).nome
                    : (usuario.departamento ?? 'Sua conta')}
                </span>
                {!tecnico && usuario.empresaId && <span>{nomeEmpresa(op.empresas, usuario.empresaId)}</span>}
              </>
            }
            itens={itensConta}
          />
          <span className={`selo-modo ${seloModo.classe}`.trim()} title={seloModo.titulo}>
            {seloModo.texto}
          </span>
        </div>
      </aside>

      <main className="conteudo" id="conteudo" tabIndex={-1}>
        <div className={`barra-topo${mostrarFiltroEmpresa ? ' barra-topo-com-filtro' : ''}`}>
          {trilhaDetalhe ? (
            <span className="barra-topo-titulo">{trilhaDetalhe}</span>
          ) : mostrarFiltroEmpresa ? (
            <label className="filtro-empresa">
              <Building2 size={15} className="icone" aria-hidden="true" />
              <span className="filtro-empresa-rotulo">Empresa</span>
              <select
                aria-label="Filtrar por empresa"
                value={empresaFiltroEfetivo}
                onChange={(e) => filtrarEmpresa(e.target.value)}
              >
                <option value="todas">Todas as empresas</option>
                {op.empresas.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span />
          )}
          {modoAcesso === 'supabase' && usuario.id && (
            <SeloSincronizacao escopo={escopo} papel={usuario.papel} onTentarAgora={tentarSyncAgora} />
          )}
          <SinoNotificacoes
            key={usuario.id ?? usuario.nome}
            usuario={usuario}
            chamados={chamadosVisiveis}
            tarefasLoop={op.onda3.tarefasLoop}
            politica={op.politica}
            onAbrir={abrirChamado}
            onAbrirFila={() => irPara(usuario.papel === 'tecnico' ? 'chamados' : 'inicio')}
            onChamadosComNovas={setChamadosComAvisoNovo}
            onAbrirAplicativo={() => irPara('aplicativo')}
          />
        </div>
        <Suspense fallback={null}>
          <AvisoIncidente dados={op.onda4} empresaId={usuario.empresaId ?? null} />
        </Suspense>
        {mostrarAbasEntrada && (
          <nav className="abas abas-entrada" aria-label="Entrada">
            <button
              type="button"
              className={telaEfetiva === 'caixa' ? 'ativo' : undefined}
              aria-current={telaEfetiva === 'caixa' ? 'page' : undefined}
              onClick={() => irPara('caixa')}
            >
              <Inbox size={16} className="icone" aria-hidden="true" />
              E-mail
              {emailsNovos > 0 && (
                <span className="contador-aba">
                  {emailsNovos}
                  <span className="visualmente-oculto"> novos</span>
                </span>
              )}
            </button>
            <button
              type="button"
              className={telaEfetiva === 'chat' ? 'ativo' : undefined}
              aria-current={telaEfetiva === 'chat' ? 'page' : undefined}
              onClick={() => irPara('chat')}
            >
              <MessagesSquare size={16} className="icone" aria-hidden="true" />
              Chat
              {chatAguardando > 0 && (
                <span className="contador-aba">
                  {chatAguardando}
                  <span className="visualmente-oculto"> aguardando</span>
                </span>
              )}
            </button>
          </nav>
        )}
        {mostrarAbasAjuda && (
          <nav className="abas abas-entrada" aria-label="Ajuda">
            <button
              type="button"
              className={telaEfetiva === 'conhecimento' ? 'ativo' : undefined}
              aria-current={telaEfetiva === 'conhecimento' ? 'page' : undefined}
              onClick={() => irPara('conhecimento')}
            >
              <BookOpen size={16} className="icone" aria-hidden="true" />
              Artigos
            </button>
            <button
              type="button"
              className={telaEfetiva === 'conversa' ? 'ativo' : undefined}
              aria-current={telaEfetiva === 'conversa' ? 'page' : undefined}
              onClick={() => irPara('conversa')}
            >
              <MessageCircle size={16} className="icone" aria-hidden="true" />
              Chat com a TI
            </button>
          </nav>
        )}
        {listagemLimitada && !carregando && (
          <p className="aviso-simulacao" role="status" data-testid="aviso-listagem-limitada">
            {textoListagemLimitada(listagemLimitada)}
          </p>
        )}
        <ErroTela chave={selecionado ? `detalhe-${selecionado.id}` : telaEfetiva}>
        <Suspense fallback={<Esqueleto tipo={tipoEsqueleto} />}>
        {erroCarga && !carregando && (
          <div className="aviso-erro" role="alert">
            <p>Não consegui carregar os dados: {erroCarga}</p>
            <button type="button" className="botao-primario" onClick={() => setTentativaCarga((n) => n + 1)}>
              Tentar de novo
            </button>
          </div>
        )}
        {mostrarEsqueleto ? (
          <Esqueleto tipo={tipoEsqueleto} />
        ) : selecionado ? (
          <div key={`detalhe-${selecionado.id}`} className="tela-entrada">
            <DetalheChamadoR
              chamado={selecionado}
              usuario={usuario}
              donoRascunho={donoRascunho}
              tecnicos={tecnicos}
              artigos={artigosValidos}
              macros={macrosVisiveisPara(op.macros, usuario)}
              proximoChamado={(() => {
                if (!tecnico || selecionado.status === 'resolvido' || selecionado.status === 'fechado') return null;
                const ativos = ordenarChamados(
                  chamadosVisiveis.filter((c) => c.status !== 'resolvido' && c.status !== 'fechado'),
                  'sla',
                );
                const i = ativos.findIndex((c) => c.id === selecionado.id);
                const prox = i >= 0 ? ativos[i + 1] : ativos.find((c) => c.id !== selecionado.id);
                return prox ? { id: prox.id, codigo: prox.codigo, titulo: prox.titulo } : null;
              })()}
              problemas={op.problemas}
              onVincularProblema={(problemaId) => void vincularProblemaDoDetalhe(selecionado, problemaId)}
              onCriarProblema={() => void criarProblemaDoDetalhe(selecionado)}
              ativos={op.ativos}
              chamadosTodos={tecnico ? chamados : chamadosVisiveis}
              empresaNome={nomeEmpresa(op.empresas, empresaDeChamado(selecionado))}
              onAbrirChamado={abrirDetalhe}
              podeGerenciar={podeGerenciar}
              somenteLeitura={somenteLeitura}
              rotuloVoltar={rotuloVoltar}
              onVoltar={() => setSelecionadoId(null)}
              onAtualizar={(novo, msg) => void atualizarChamado(novo, msg)}
              onComentar={(texto, anexos, canal, interna) => comentar(selecionado, texto, anexos, canal, interna)}
              onRespondendoChange={presenca.setRespondendo}
              onAvaliar={(nota) => avaliar(selecionado, nota)}
              avaliacaoExtra={op.onda3.avaliacoes.find((a) => a.codigo === selecionado.codigo) ?? null}
              onAvaliarExtra={(nps, ces, comentario) => avaliarExtra(selecionado, nps, ces, comentario)}
              assistenteLigado={assistenteLigado(op.onda5, empresaDeChamado(selecionado))}
              empresasSemAssistente={op.onda5.assistenteDesligadoEm}
              onUsarAssistente={(oQue) => registrarUsoAssistente(selecionado, oQue)}
              podeCriarRascunho={pode('conhecimento.gerenciar')}
              onCriarRascunhoArtigo={() => criarRascunhoArtigo(selecionado)}
              onEnviarAnexo={enviarAnexo}
              onAplicarMacro={(macro, enviar) => aplicarMacroNoChamado(selecionado, macro, enviar)}
              onIrParaAtivos={() => irPara('ativos')}
              contratos={op.contratos}
              equipes={op.equipes}
              atribuicoes={op.atribuicoes}
              configOnda2={op.onda2}
              statusBloqueados={tecnico ? statusBloqueados(aprovacaoSel, selecionado) : []}
              motivoBloqueio={tecnico && aprovacaoSel ? bloqueioPorAprovacao(aprovacaoSel, selecionado.status, 'em_atendimento') : null}
              faixaExtra={
                <>
                  {selecionado.mescladoEmId && (
                    <p className="detalhe-faixa" role="status">
                      Este chamado foi mesclado como duplicado
                      {(() => {
                        const principal = chamados.find((c) => c.id === selecionado.mescladoEmId);
                        return principal ? (
                          <>
                            {' '}em{' '}
                            <button type="button" className="link-acao" onClick={() => abrirDetalhe(principal.id)}>
                              {principal.codigo} — {principal.titulo}
                            </button>
                            . O atendimento continua lá.
                          </>
                        ) : '.';
                      })()}
                    </p>
                  )}
                  {presenca.aviso && (
                    <p className="detalhe-faixa faixa-presenca" role="status">
                      {presenca.aviso}{' '}
                      <span className="texto-suave">
                        (presença entre abas/perfis deste navegador{escopo === 'demo' ? ', na demonstração' : '; entre aparelhos, via Realtime — ver README'})
                      </span>
                    </p>
                  )}
                  {!tecnico && aprovacaoSel ? (
                    <p className={`sol-aprovacao-faixa aprovacao-faixa-${estadoAprovacao(aprovacaoSel)}`} role="status">
                      <ClipboardCheck size={16} aria-hidden="true" /> {resumoAprovacao(aprovacaoSel)}
                    </p>
                  ) : null}
                </>
              }
              paineisExtras={
                <Suspense fallback={null}>
                  <PainelAprovacao
                    chamado={selecionado}
                    aprovacao={aprovacaoSel}
                    podeGerenciar={pode('aprovacoes.decidir')}
                    onDecidir={(d, com) => decidirAprovacao(selecionado.codigo, d, com)}
                    onExigir={(tipo) => exigirAprovacao(selecionado, tipo)}
                  />
                  {podeGerenciar && (
                    <SecaoRecolhivel
                      id="detalhe-equipe"
                      titulo="Equipe"
                      resumo={equipeDoChamado(selecionado, op.equipes, op.atribuicoes)?.nome ?? 'sem equipe'}
                      className="painel-equipe"
                    >
                      <TransferirEquipe
                        chamado={selecionado}
                        equipes={op.equipes}
                        atribuicoes={op.atribuicoes}
                        onTransferir={(para, motivo) => transferirEquipe(selecionado, para, motivo)}
                        compacto
                      />
                    </SecaoRecolhivel>
                  )}
                  {podeGerenciar && (
                    <Suspense fallback={null}>
                    <PainelFila
                      chamado={selecionado}
                      todos={chamadosOperacao}
                      tecnicos={tecnicos}
                      onSeguidores={(seguidores) =>
                        void atualizarChamado(
                          { ...selecionado, seguidores: normalizarSeguidores(seguidores, selecionado) },
                          'Seguidores (CC) atualizados.',
                        )
                      }
                      onVincularPai={(paiId) => {
                        const r = vincularPai(selecionado, paiId, chamadosRef.current, usuario.nome);
                        if (!r.ok) notificar(r.erro, 'erro');
                        else void atualizarChamado(r.valor, paiId ? 'Chamado vinculado ao pai.' : 'Vínculo com o pai removido.');
                      }}
                      onMesclar={(duplicadoId) => void mesclarDuplicado(selecionado, duplicadoId)}
                      onDividir={(titulo) => void dividirChamado(selecionado, titulo)}
                      onDistribuir={() => void distribuirChamado(selecionado)}
                      onAbrirChamado={abrirDetalhe}
                    />
                    </Suspense>
                  )}
                  {podeGerenciar && (
                    <PainelTempoR
                      chamado={selecionado}
                      apontamentos={op.apontamentos}
                      contratos={op.contratos}
                      onApontar={(min, desc) => apontarTempo(selecionado, min, desc)}
                    />
                  )}
                </Suspense>
              }
            />
          </div>
        ) : (
          <div key={telaEfetiva} className="tela-entrada">
            {telaEfetiva === 'dashboard' && (
              <PrimeirosPassos
                passos={passosVisiveis(usuario.papel, (p) => pode(p as Permissao))}
                estado={estadoOnboarding(op.onda5, usuario.papel, usuario.nome)}
                onMudar={(mudanca) =>
                  salvarOnda5(atualizarOnboarding(opRef.current.onda5, usuario.papel, usuario.nome, mudanca))
                }
                onIrPara={(t) => irPara(t as Tela)}
              />
            )}
            {renderTela()}
            {telaEfetiva === 'inicio' && !chamadosVisiveis.some(chamadoAtivo) && (
              <PrimeirosPassos
                passos={passosVisiveis(usuario.papel, (p) => pode(p as Permissao))}
                estado={estadoOnboarding(op.onda5, usuario.papel, usuario.nome)}
                onMudar={(mudanca) =>
                  salvarOnda5(atualizarOnboarding(opRef.current.onda5, usuario.papel, usuario.nome, mudanca))
                }
                onIrPara={(t) => irPara(t as Tela)}
              />
            )}
          </div>
        )}
        </Suspense>
        </ErroTela>
      </main>

      {rolou && (
        <button
          type="button"
          className="voltar-topo"
          onClick={() => window.scrollTo({ top: 0, behavior: prefereMenosMovimento() ? 'auto' : 'smooth' })}
          aria-label="Voltar ao topo"
          title="Voltar ao topo"
        >
          <ArrowUp size={18} />
        </button>
      )}

      {maisAberto && (
        <Modal titulo="Mais" onFechar={() => setMaisAberto(false)}>
          <div className="folha-mais">
            <ul className="folha-mais-lista">
              {tecnico && ver('conhecimento') && (
                <li>
                  <button
                    type="button"
                    className={ativoNaNav('conhecimento') ? 'ativo' : ''}
                    aria-current={ativoNaNav('conhecimento') ? 'page' : undefined}
                    onClick={() => irPara('conhecimento')}
                  >
                    <BookOpen size={18} className="icone" aria-hidden="true" />
                    <span className="folha-mais-texto">
                      <span>Base de conhecimento</span>
                      <small className="folha-mais-descricao">Artigos e respostas prontas</small>
                    </span>
                  </button>
                </li>
              )}
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setMaisAberto(false);
                    setBuscaAberta(true);
                  }}
                >
                  <Search size={18} className="icone" aria-hidden="true" />
                  <span className="folha-mais-texto">
                    <span>Busca rápida</span>
                    <small className="folha-mais-descricao">{tecnico ? 'Chamados, artigos e configurações' : 'Seus chamados e artigos de ajuda'}</small>
                  </span>
                </button>
              </li>
            </ul>
            {hubs.map((h) => (
              <section key={h.id} className="folha-mais-secao" aria-labelledby={`folha-${h.id}`}>
                <h3 id={`folha-${h.id}`}>{h.rotulo}</h3>
                <ul className="folha-mais-lista">
                  {h.itens.map((item) => {
                    const Ic = item.icone;
                    const ativo = ativoNaNav(item.tela);
                    return (
                      <li key={item.tela}>
                        <button
                          type="button"
                          className={ativo ? 'ativo' : ''}
                          aria-current={ativo ? 'page' : undefined}
                          onClick={() => irPara(item.tela)}
                        >
                          <Ic size={18} className="icone" aria-hidden="true" />
                          <span className="folha-mais-texto">
                            <span>{item.rotulo}</span>
                            {item.descricao && <small className="folha-mais-descricao">{item.descricao}</small>}
                          </span>
                          {contadorNav(item.contador)}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {!tecnico && itensConta.some((i) => i.secao === 'atendimento') && (
              <section className="folha-mais-secao" aria-labelledby="folha-atendimento">
                <h3 id="folha-atendimento">Meu atendimento</h3>
                <ListaContaFolha itens={itensConta.filter((i) => i.secao === 'atendimento')} onFechar={() => setMaisAberto(false)} />
              </section>
            )}
            <section className="folha-mais-secao" aria-labelledby="folha-conta">
              <h3 id="folha-conta">Conta</h3>
              <p className="folha-mais-conta">
                <Avatar nome={usuario.nome} />
                <span>
                  <strong>{usuario.nome}</strong>
                  <span>{nomeCargo}</span>
                </span>
              </p>
              <ListaContaFolha itens={tecnico ? itensConta : itensConta.filter((i) => i.secao !== 'atendimento')} onFechar={() => setMaisAberto(false)} />
            </section>
          </div>
        </Modal>
      )}
      {artigoAberto && (
        <ArtigoModal
          artigo={artigoAberto}
          onFechar={() => setArtigoAbertoId(null)}
          onAbrirChamado={
            telaEfetiva === 'novo'
              ? undefined
              : () => {
                  setArtigoAbertoId(null);
                  irPara('novo');
                }
          }
        />
      )}
      {buscaAberta && (
        <Suspense fallback={null}>
        <BuscaGlobal
          chamados={chamadosVisiveis}
          artigos={artigosValidos}
          onFechar={() => setBuscaAberta(false)}
          onEscolher={escolherResultado}
          telas={[...new Set<Tela>([...itensNav.map((i) => i.tela), ...hubs.flatMap((h) => h.itens.map((i) => i.tela)), ...telasConta, ...(tecnico ? TELAS_ENTRADA.filter(ver) : ['conversa' as Tela])])].map((t) => ({ id: t, titulo: !tecnico && t === 'conhecimento' ? 'Ajuda' : !tecnico && t === 'catalogo' ? 'Serviços' : META_TELA[t].rotulo, detalhe: META_TELA[t].descricao ?? '' }))}
          onEscolherTela={(id) => { setBuscaAberta(false); irPara(id as Tela); }}
          incluirNotasInternas={tecnico}
          chaveRecentes={`helpdesk-pro-busca-recentes:${donoRascunho}`}
          onVerTodos={
            tecnico
              ? (termo) => {
                  setBuscaAberta(false);
                  setFiltroFilaInicial({ busca: termo } as Filtros);
                  setSelecionadoId(null);
                  setTela('chamados');
                }
              : undefined
          }
        />
        </Suspense>
      )}
      {confirmarExemplos && (
        <ConfirmarModal
          titulo="Voltar aos dados de exemplo?"
          mensagem="Isso apaga os chamados e cadastros atuais desta demonstração e volta aos dados de exemplo. Não tem volta — exporte um backup antes se quiser guardar."
          rotuloConfirmar="Voltar aos exemplos"
          onCancelar={() => setConfirmarExemplos(false)}
          onConfirmar={() => { setConfirmarExemplos(false); void restaurarDemo(); }}
        />
      )}
      {atalhosAbertos && (
        <Modal titulo="Atalhos de teclado" onFechar={() => setAtalhosAbertos(false)}>
          <p className="texto-suave">Os atalhos de uma tecla não funcionam enquanto você digita em um campo.</p>
          <label className="campo-checkbox">
            <input
              type="checkbox"
              checked={atalhosTecla}
              onChange={(e) => { setAtalhosTecla(e.target.checked); salvarAtalhosTecla(e.target.checked); }}
            />
            Ativar atalhos de uma tecla (n, d, c…; Ctrl+K continua sempre)
          </label>
          <dl className="lista-atalhos">
            {(tecnico ? ATALHOS_TECNICO : ATALHOS_SOLICITANTE).map(([tecla, descricao]) => (
              <div key={tecla}>
                <dt>
                  <kbd>{tecla}</kbd>
                </dt>
                <dd>{descricao}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
    </div>
    </FotosPerfilProvider>
  );
}
