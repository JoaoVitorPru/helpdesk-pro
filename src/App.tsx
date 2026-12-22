import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  Download,
  House,
  Keyboard,
  LayoutDashboard,
  LogOut,
  Moon,
  RotateCcw,
  Search,
  SquarePlus,
  Sun,
  Ticket,
  type LucideIcon,
} from 'lucide-react';
import {
  calcularMetricas,
  type Anexo,
  type Artigo,
  type Chamado,
  type ResultadoBusca,
  type Usuario,
} from './lib/domain';
import { aoMudarSessao, obterSessao, sair as sairSupabase, usuarioDaSessao } from './lib/auth';
import {
  carregarVisao,
  salvarTema,
  salvarVisao,
  temaInicial,
  type Tema,
  type VisaoChamados,
} from './lib/armazenamento';
import { gerarNotificacoes } from './lib/notificacoes';
import {
  chamadosVisiveisPara,
  podeGerenciar as podeGerenciarPapel,
  telaInicial,
  telasPermitidas,
  type TelaApp,
} from './lib/papeis';
import { aplicarEscalonamento, avaliarEscalonamento } from './lib/completude';
import {
  repositorioLocal,
  repositorioSupabase,
  type NovoChamadoDados,
  type Repositorio,
  type Tecnico,
} from './lib/repositorio';
import { supabaseConfigurado } from './lib/supabase';
import { ArtigoModal, Avatar, Esqueleto, MarcaIcone, Modal } from './componentes';
import { focarQuandoExistir, pilhaEsc, prefereMenosMovimento } from './lib/util';
import { useEsqueletoBreve, useInstalacaoPwa, useRolouAlem } from './hooks';
import { CentralNotificacoes } from './telas/Notificacoes';
import { ProvedorToast, useToast } from './toast';
import { TelaLogin } from './telas/Login';

// Telas fora do bundle inicial (code-splitting): a primeira pintura é o login.
const BaseConhecimento = lazy(() =>
  import('./telas/BaseConhecimento').then((m) => ({ default: m.BaseConhecimento })),
);
const BuscaGlobal = lazy(() =>
  import('./telas/BuscaGlobal').then((m) => ({ default: m.BuscaGlobal })),
);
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

const CHAVE_USUARIO = 'helpdesk-pro-usuario';
const CHAVE_DEMO_NESTA_ABA = 'helpdesk-pro-demo-nesta-aba';
const DESTAQUE_MS = 3000;

type Tela = TelaApp;
type ModoAcesso = 'demo' | 'supabase';

const ATALHOS_TECNICO: [string, string][] = [
  ['/', 'Focar a busca da fila de chamados'],
  ['n', 'Novo chamado'],
  ['d', 'Dashboard'],
  ['c', 'Chamados'],
  ['k', 'Base de conhecimento'],
  ['1', 'Chamados em lista'],
  ['2', 'Chamados em quadro (kanban)'],
  ['Ctrl + K', 'Busca rápida (chamados e artigos)'],
  ['?', 'Abrir esta ajuda'],
  ['Esc', 'Fechar janela / voltar'],
];

const ATALHOS_SOLICITANTE: [string, string][] = [
  ['n', 'Novo chamado'],
  ['m', 'Meus chamados'],
  ['k', 'Base de conhecimento'],
  ['Ctrl + K', 'Busca rápida (meus chamados e artigos)'],
  ['?', 'Abrir esta ajuda'],
  ['Esc', 'Fechar janela / voltar'],
];

function ehCampoDeTexto(alvo: EventTarget | null): boolean {
  return alvo instanceof HTMLElement && Boolean(alvo.closest('input, textarea, select, [contenteditable="true"]'));
}

function mensagemErro(e: unknown): string {
  return e instanceof Error ? e.message : 'Ocorreu um erro inesperado.';
}

/** Substitui (ou insere no topo) o chamado na lista. */
function inserirOuSubstituir(lista: Chamado[], c: Chamado): Chamado[] {
  return lista.some((x) => x.id === c.id) ? lista.map((x) => (x.id === c.id ? c : x)) : [c, ...lista];
}

export default function App() {
  return (
    <ProvedorToast>
      <Aplicacao />
    </ProvedorToast>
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
  const [modoAcesso, setModoAcesso] = useState<ModoAcesso | null>(
    usuarioDemoInicial ? 'demo' : null,
  );
  // Mesmo com demo salva, espera a leitura da sessão real: evita mostrar a
  // demo por um instante e trocar para a conta real logo em seguida.
  const [verificandoSessao, setVerificandoSessao] = useState(supabaseConfigurado);
  const repositorio: Repositorio =
    modoAcesso === 'supabase' && repositorioSupabase ? repositorioSupabase : repositorioLocal;
  const modoAcessoRef = useRef(modoAcesso);
  useEffect(() => { modoAcessoRef.current = modoAcesso; }, [modoAcesso]);
  /** Invalida aplicações de sessão antigas quando a pessoa sai ou escolhe demo. */
  const geracaoSessao = useRef(0);
  const [chamados, setChamados] = useState<Chamado[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [tecnicos, setTecnicos] = useState<Tecnico[]>([]);
  const [artigos, setArtigos] = useState<Artigo[]>([]);
  const [tela, setTela] = useState<Tela>(usuarioDemoInicial ? telaInicial(usuarioDemoInicial.papel) : 'dashboard');
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [artigoAbertoId, setArtigoAbertoId] = useState<string | null>(null);
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [atalhosAbertos, setAtalhosAbertos] = useState(false);
  const [instalarIosAberto, setInstalarIosAberto] = useState(false);
  const instalacao = useInstalacaoPwa();
  const [agora, setAgora] = useState(() => new Date());
  const [visao, setVisao] = useState<VisaoChamados>(carregarVisao);
  /** Chamado recém-criado/atualizado nesta aba, destacado por alguns segundos na fila. */
  const [destacadoId, setDestacadoId] = useState<string | null>(null);
  const timerDestaque = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const rolou = useRolouAlem(600);
  /** Chamados que esta aba acabou de alterar (evita toast do eco do Realtime). */
  const meusIds = useRef(new Map<string, number>());

  // Tema
  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    salvarTema(tema);
  }, [tema]);

  // Relógio (SLA ao vivo)
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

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
    const aplicar = async (sessao: Awaited<ReturnType<typeof obterSessao>>) => {
      const geracao = geracaoSessao.current;
      if (!sessao) {
        if (ativo && modoAcessoRef.current === 'supabase') {
          limparDados();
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
      const u = await usuarioDaSessao(sessao);
      if (!ativo || geracao !== geracaoSessao.current) return;
      if (
        modoAcessoRef.current === 'demo' &&
        sessionStorage.getItem(CHAVE_DEMO_NESTA_ABA) === '1'
      ) {
        return;
      }
      localStorage.removeItem(CHAVE_USUARIO);
      sessionStorage.removeItem(CHAVE_DEMO_NESTA_ABA);
      limparDados();
      setTela(telaInicial(u.papel));
      setModoAcesso('supabase');
      setUsuario(u);
    };
    obterSessao()
      .then(aplicar)
      .catch(() => undefined)
      .finally(() => ativo && setVerificandoSessao(false));
    const cancelar = aoMudarSessao((s) => {
      // Fora do callback do Supabase para evitar deadlock com chamadas ao cliente.
      setTimeout(() => void aplicar(s).catch(() => undefined), 0);
    });
    return () => {
      ativo = false;
      cancelar();
    };
  }, []);

  // Carga inicial de dados
  const idUsuario = usuario ? (usuario.id ?? usuario.nome) : null;
  // Skeleton breve ao entrar no app (por usuário) e a cada troca de tela principal.
  const esqueletoTela = useEsqueletoBreve(`${idUsuario ?? ''}:${tela}`);
  useEffect(() => {
    if (!idUsuario) return;
    let ativo = true;
    setCarregando(true);
    Promise.all([repositorio.listarChamados(), repositorio.listarTecnicos(), repositorio.listarArtigos()])
      .then(([c, t, a]) => {
        if (!ativo) return;
        setChamados(c);
        setTecnicos(t);
        setArtigos(a);
      })
      .catch((e) => ativo && notificar(mensagemErro(e), 'erro'))
      .finally(() => ativo && setCarregando(false));
    return () => {
      ativo = false;
    };
  }, [idUsuario, modoAcesso, notificar, repositorio]);

  // Tempo real: Supabase Realtime ou evento 'storage' entre abas (demo)
  useEffect(() => {
    if (!idUsuario) return;
    return repositorio.assinar((ev) => {
      if (ev.tipo === 'recarregar') {
        repositorio.listarChamados().then(setChamados).catch(() => undefined);
        return;
      }
      setChamados((l) => inserirOuSubstituir(l, ev.chamado));
      // Solicitante só é avisado dos próprios chamados.
      if (usuario && usuario.papel !== 'tecnico' && ev.chamado.solicitante !== usuario.nome) return;
      const meu = (meusIds.current.get(ev.chamado.id) ?? 0) > Date.now() - 5000;
      if (!meu) {
        notificar(
          `${ev.tipo === 'criado' ? 'Novo chamado' : 'Chamado atualizado'}: ${ev.chamado.codigo} · ${ev.chamado.titulo}`,
          'info',
        );
      }
    });
  }, [idUsuario, modoAcesso, notificar, repositorio, usuario]);

  // Escalonamento automático de SLA: chamado alta/crítica parado em "aberto"
  // além do limiar do prazo sobe de prioridade e avisa a gestão (histórico +
  // notificação). Só quem pode gerenciar aplica — no modo real, técnico (RLS).
  const escalonamentosTentados = useRef(new Set<string>());
  useEffect(() => {
    if (!usuario || carregando || !podeGerenciarRef.current) return;
    const devidos = chamados.filter(
      (c) => !escalonamentosTentados.current.has(c.id) && avaliarEscalonamento(c, agora),
    );
    if (devidos.length === 0) return;
    devidos.forEach((c) => escalonamentosTentados.current.add(c.id));
    void (async () => {
      for (const c of devidos) {
        marcarMeu(c.id);
        try {
          const salvo = await repositorio.atualizarChamado(aplicarEscalonamento(c, agora), c);
          setChamados((l) => inserirOuSubstituir(l, salvo));
          notificar(
            `Escalonamento automático: ${salvo.codigo} subiu de prioridade e a gestão foi avisada.`,
            'info',
          );
        } catch {
          escalonamentosTentados.current.delete(c.id);
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chamados, agora, usuario, carregando]);

  // Experiência por papel vale em qualquer modo (demo ou conta real):
  // técnico gerencia a operação; solicitante só vê e acompanha os próprios chamados.
  const podeGerenciar = podeGerenciarPapel(usuario);
  const chamadosVisiveis = useMemo(
    () => (usuario ? chamadosVisiveisPara(chamados, usuario) : []),
    [chamados, usuario],
  );
  const selecionado = chamadosVisiveis.find((c) => c.id === selecionadoId) ?? null;
  const artigoAberto = artigos.find((a) => a.id === artigoAbertoId) ?? null;
  const metricas = useMemo(() => calcularMetricas(chamadosVisiveis, agora), [chamadosVisiveis, agora]);
  const podeGerenciarRef = useRef(podeGerenciar);
  podeGerenciarRef.current = podeGerenciar;

  const irPara = useCallback((nova: Tela) => {
    setTela(nova);
    setSelecionadoId(null);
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

  const notificacoes = useMemo(
    () => (usuario ? gerarNotificacoes(chamadosVisiveis, usuario, agora) : []),
    [chamadosVisiveis, usuario, agora],
  );

  // Tela fora do papel (ex.: solicitante caindo no dashboard) cai na inicial do papel.
  const telaEfetiva: Tela =
    usuario && !telasPermitidas(usuario.papel).includes(tela) ? telaInicial(usuario.papel) : tela;

  useEffect(() => () => clearTimeout(timerDestaque.current), []);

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
  }, [usuario, selecionadoId, tela, irPara, focarBuscaFila, mudarVisao]);

  // ---- ações ---------------------------------------------------------------

  const marcarMeu = (id: string) => meusIds.current.set(id, Date.now());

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
    setTela(telaInicial(u.papel));
    setModoAcesso('demo');
    setUsuario(u);
    localStorage.setItem(CHAVE_USUARIO, JSON.stringify(u));
  }

  async function sair() {
    geracaoSessao.current += 1;
    const eraSupabase = modoAcesso === 'supabase';
    sessionStorage.removeItem(CHAVE_DEMO_NESTA_ABA);
    if (eraSupabase) await sairSupabase().catch(() => undefined);
    localStorage.removeItem(CHAVE_USUARIO);
    setModoAcesso(null);
    setUsuario(null);
    setChamados([]);
    setTecnicos([]);
    setArtigos([]);
    setSelecionadoId(null);
    setArtigoAbertoId(null);
    setTela('dashboard');
    // Se havia sessão real em outra aba enquanto esta estava na demo, ela
    // passa a valer agora que a escolha pela demo terminou.
    if (!eraSupabase && supabaseConfigurado) {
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

  async function atualizarChamado(novo: Chamado, mensagem: string) {
    const anterior = chamados.find((c) => c.id === novo.id);
    if (!anterior) return;
    marcarMeu(novo.id);
    try {
      const salvo = await repositorio.atualizarChamado(novo, anterior);
      setChamados((l) => inserirOuSubstituir(l, salvo));
      destacar(salvo.id);
      notificar(mensagem);
    } catch (e) {
      notificar(mensagemErro(e), 'erro');
    }
  }

  async function criarChamado(dados: NovoChamadoDados) {
    if (!usuario) return;
    try {
      const novo = await repositorio.criarChamado(dados, usuario);
      marcarMeu(novo.id);
      setChamados((l) => inserirOuSubstituir(l, novo));
      destacar(novo.id);
      setSelecionadoId(novo.id);
      setTela(telaInicial(usuario.papel));
      notificar(`Chamado ${novo.codigo} criado com sucesso.`);
    } catch (e) {
      notificar(mensagemErro(e), 'erro');
    }
  }

  async function comentar(chamado: Chamado, texto: string, anexos: Anexo[]): Promise<boolean> {
    if (!usuario) return false;
    marcarMeu(chamado.id);
    try {
      const salvo = await repositorio.comentar(chamado, { texto, anexos }, usuario);
      setChamados((l) => inserirOuSubstituir(l, salvo));
      notificar('Comentário enviado.');
      return true;
    } catch (e) {
      notificar(mensagemErro(e), 'erro');
      return false;
    }
  }

  async function avaliar(chamado: Chamado, nota: number) {
    marcarMeu(chamado.id);
    try {
      const salvo = await repositorio.avaliar(chamado, nota);
      setChamados((l) => inserirOuSubstituir(l, salvo));
      notificar('Obrigado pela avaliação!');
    } catch (e) {
      notificar(mensagemErro(e), 'erro');
    }
  }

  async function restaurarDemo() {
    if (!repositorio.restaurarDemo) return;
    setChamados(await repositorio.restaurarDemo());
    setSelecionadoId(null);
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

  // ---- render --------------------------------------------------------------

  if (verificandoSessao)
    return (
      <div className="carregando-tela" role="status">
        <MarcaIcone />
        Carregando…
      </div>
    );
  if (!usuario) return <TelaLogin onEntrarDemo={entrarDemo} supabaseDisponivel={supabaseConfigurado} />;

  const itensNav: { tela: Tela; rotulo: string; curto: string; icone: LucideIcon; atalho: string }[] =
    usuario.papel === 'tecnico'
      ? [
          { tela: 'dashboard', rotulo: 'Dashboard', curto: 'Início', icone: LayoutDashboard, atalho: 'd' },
          { tela: 'chamados', rotulo: 'Chamados', curto: 'Chamados', icone: Ticket, atalho: 'c' },
          { tela: 'novo', rotulo: 'Novo chamado', curto: 'Novo', icone: SquarePlus, atalho: 'n' },
          { tela: 'conhecimento', rotulo: 'Base de conhecimento', curto: 'Base', icone: BookOpen, atalho: 'k' },
        ]
      : [
          { tela: 'inicio', rotulo: 'Meus chamados', curto: 'Início', icone: House, atalho: 'm' },
          { tela: 'novo', rotulo: 'Novo chamado', curto: 'Novo', icone: SquarePlus, atalho: 'n' },
          { tela: 'conhecimento', rotulo: 'Base de conhecimento', curto: 'Base', icone: BookOpen, atalho: 'k' },
        ];

  const tipoEsqueleto =
    telaEfetiva === 'dashboard' ? 'dashboard' : telaEfetiva === 'conhecimento' ? 'artigos' : visao === 'quadro' ? 'quadro' : 'lista';
  const mostrarEsqueleto = carregando || (!selecionado && telaEfetiva !== 'novo' && esqueletoTela);
  const tituloTela = selecionado
    ? `${usuario.papel === 'tecnico' ? 'Chamados' : 'Meus chamados'} / ${selecionado.codigo}`
    : agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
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
        </div>
        <nav aria-label="Navegação principal">
          {itensNav.map((item) => {
            const Ic = item.icone;
            return (
              <button
                key={item.tela}
                className={[
                  telaEfetiva === item.tela && !selecionado ? 'ativo' : '',
                  item.tela === 'novo' ? 'nav-novo' : '',
                ].join(' ')}
                aria-current={telaEfetiva === item.tela && !selecionado ? 'page' : undefined}
                onClick={() => irPara(item.tela)}
                title={`${item.rotulo} (atalho: ${item.atalho})`}
              >
                <Ic size={18} className="icone" />
                <span className="nav-rotulo nav-rotulo-longo">{item.rotulo}</span>
                <span className="nav-rotulo nav-rotulo-curto">{item.curto}</span>
                {(item.tela === 'chamados' || item.tela === 'inicio') && metricas.ativos > 0 && (
                  <span className="contador">{metricas.ativos}</span>
                )}
              </button>
            );
          })}
          <button className="nav-busca" onClick={() => setBuscaAberta(true)} aria-label="Busca rápida (Ctrl+K)">
            <Search size={18} className="icone" />
            <span className="nav-rotulo nav-rotulo-longo">Busca rápida</span>
            <span className="nav-rotulo nav-rotulo-curto">Buscar</span>
            <kbd>Ctrl K</kbd>
          </button>
        </nav>
        <div className="sidebar-rodape">
          <span className={`selo-modo ${modoAcesso === 'supabase' ? 'selo-conectado' : ''}`}>
            <span className="selo-ponto" aria-hidden="true" />
            {modoAcesso === 'supabase' ? 'Conta real · Supabase' : 'Modo demonstração'}
          </span>
          <div className="usuario">
            <Avatar nome={usuario.nome} />
            <div>
              <strong>{usuario.nome}</strong>
              <span>
                {usuario.papel === 'tecnico'
                  ? 'Técnico de suporte'
                  : `Solicitante${usuario.departamento ? ` · ${usuario.departamento}` : ''}`}
              </span>
            </div>
          </div>
          <div className="rodape-acoes">
            <button
              className="botao-icone"
              onClick={() => setTema(tema === 'escuro' ? 'claro' : 'escuro')}
              aria-label={tema === 'escuro' ? 'Mudar para o tema claro' : 'Mudar para o tema escuro'}
              title={tema === 'escuro' ? 'Tema claro' : 'Tema escuro'}
            >
              {tema === 'escuro' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button className="botao-icone" onClick={() => setAtalhosAbertos(true)} aria-label="Atalhos de teclado" title="Atalhos de teclado (?)">
              <Keyboard size={18} />
            </button>
            <button className="botao-icone" onClick={() => void sair()} aria-label="Sair" title="Sair">
              <LogOut size={18} />
            </button>
          </div>
          {(instalacao.estado === 'pronto' || instalacao.estado === 'ios') && (
            <button
              className="botao-instalar"
              onClick={() =>
                instalacao.estado === 'pronto'
                  ? void instalacao.instalar().then((ok) => ok && notificar('HelpDesk Pro instalado. Bom trabalho!'))
                  : setInstalarIosAberto(true)
              }
            >
              <Download size={14} className="icone" />
              Instalar app
            </button>
          )}
          {modoAcesso === 'demo' && (
            <button className="link-sair" onClick={() => void restaurarDemo()}>
              <RotateCcw size={13} className="icone" />
              Restaurar dados de exemplo
            </button>
          )}
        </div>
      </aside>

      <main className="conteudo" id="conteudo" tabIndex={-1}>
        <div className="barra-topo">
          <span className="barra-topo-titulo">{tituloTela}</span>
          <CentralNotificacoes
            key={usuario.id ?? usuario.nome}
            usuario={usuario}
            notificacoes={notificacoes}
            agora={agora}
            onAbrir={abrirChamado}
          />
        </div>
        <Suspense fallback={<Esqueleto tipo={tipoEsqueleto} />}>
        {mostrarEsqueleto ? (
          <Esqueleto tipo={tipoEsqueleto} />
        ) : selecionado ? (
          <div key={`detalhe-${selecionado.id}`} className="tela-entrada">
            <DetalheChamado
              chamado={selecionado}
              usuario={usuario}
              agora={agora}
              tecnicos={tecnicos}
              artigos={artigos}
              podeGerenciar={podeGerenciar}
              rotuloVoltar={usuario.papel === 'tecnico' ? 'Voltar para chamados' : 'Voltar para meus chamados'}
              onVoltar={() => setSelecionadoId(null)}
              onAtualizar={(novo, msg) => void atualizarChamado(novo, msg)}
              onComentar={(texto, anexos) => comentar(selecionado, texto, anexos)}
              onAvaliar={(nota) => void avaliar(selecionado, nota)}
              onEnviarAnexo={enviarAnexo}
            />
          </div>
        ) : (
          <div key={telaEfetiva} className="tela-entrada">
            {telaEfetiva === 'inicio' ? (
              <InicioSolicitante
                usuario={usuario}
                chamados={chamadosVisiveis}
                artigos={artigos}
                agora={agora}
                onAbrir={(id) => setSelecionadoId(id)}
                onNovo={() => irPara('novo')}
                onConhecimento={() => irPara('conhecimento')}
                onAbrirArtigo={setArtigoAbertoId}
              />
            ) : telaEfetiva === 'dashboard' ? (
              <Dashboard
                chamados={chamadosVisiveis}
                agora={agora}
                onAbrir={(id) => setSelecionadoId(id)}
                onVerChamados={() => setTela('chamados')}
              />
            ) : telaEfetiva === 'chamados' ? (
              <ListaChamados
                chamados={chamadosVisiveis}
                agora={agora}
                usuario={usuario}
                podeGerenciar={podeGerenciar}
                visao={visao}
                destacadoId={destacadoId}
                onMudarVisao={mudarVisao}
                onAbrir={(id) => setSelecionadoId(id)}
                onNovo={() => setTela('novo')}
                onAtualizar={(novo, msg) => void atualizarChamado(novo, msg)}
              />
            ) : telaEfetiva === 'conhecimento' ? (
              <BaseConhecimento artigos={artigos} onAbrirArtigo={setArtigoAbertoId} onNovoChamado={() => irPara('novo')} />
            ) : (
              <NovoChamado
                artigos={artigos}
                departamentoInicial={usuario.departamento}
                onCriar={criarChamado}
                onCancelar={() => setTela(telaInicial(usuario.papel))}
                onAbrirArtigo={setArtigoAbertoId}
                onEnviarAnexo={enviarAnexo}
                onVoltarInicio={() => setTela(telaInicial(usuario.papel))}
              />
            )}
          </div>
        )}
        </Suspense>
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
          artigos={artigos}
          onFechar={() => setBuscaAberta(false)}
          onEscolher={escolherResultado}
        />
        </Suspense>
      )}
      {instalarIosAberto && (
        <Modal titulo="Instalar no iPhone/iPad" onFechar={() => setInstalarIosAberto(false)}>
          <ol className="passos-instalar">
            <li>
              Toque no botão <strong>Compartilhar</strong> do Safari (o quadrado com a seta para cima).
            </li>
            <li>
              Role e toque em <strong>Adicionar à Tela de Início</strong>.
            </li>
            <li>
              Confirme em <strong>Adicionar</strong>. O HelpDesk Pro abre em tela cheia, igual a um app.
            </li>
          </ol>
        </Modal>
      )}
      {atalhosAbertos && (
        <Modal titulo="Atalhos de teclado" onFechar={() => setAtalhosAbertos(false)}>
          <p className="texto-suave">Os atalhos de uma tecla não funcionam enquanto você digita em um campo.</p>
          <dl className="lista-atalhos">
            {(usuario.papel === 'tecnico' ? ATALHOS_TECNICO : ATALHOS_SOLICITANTE).map(([tecla, descricao]) => (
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
  );
}
