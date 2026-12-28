import { anexarArquivos } from './lib/anexos';
import { mensagemAmigavel } from './lib/erros';
import { nomeSeguroAnexo } from './lib/arquivo';
import { createContext, useContext, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Download, ExternalLink, FileText, Minus, Star, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import {
  ROTULO_NOTA,
  ROTULO_PRIORIDADE,
  ROTULO_SLA,
  ROTULO_STATUS,
  estadoSla,
  formatarTamanho,
  parsearConteudo,
  tempoRestanteSla,
  tipoDoAnexo,
  urlAnexoSegura,
  urlImagemSegura,
  type Anexo,
  type Artigo,
  type Categoria,
  type Chamado,
  type Prioridade,
  type Status,
} from './lib/domain';
import { iniciaisDoNome, indiceCorAvatar } from './lib/avatar';
import { pilhaEsc } from './lib/util';
import { ICONE_CATEGORIA, ICONE_STATUS } from './icones';

// ---------------------------------------------------------------------------
// Ícones por categoria / status / prioridade (Lucide, decorativos)
// ---------------------------------------------------------------------------

const ICONE_PRIORIDADE: Record<Prioridade, LucideIcon> = {
  baixa: ArrowDown,
  media: Minus,
  alta: ArrowUp,
  critica: TriangleAlert,
};

export function RotuloCategoria({ categoria }: { categoria: Categoria }) {
  const Ic = ICONE_CATEGORIA[categoria];
  return (
    <span className="categoria">
      <Ic size={15} className="icone" />
      {categoria}
    </span>
  );
}

/**
 * Emblema oficial: o headset cheio do ícone do app (iPhone/PWA), sem o "H"
 * dos e-mails antigos. Mesma geometria de public/icones/emblema.svg e de
 * tools/gerar-emblema.py (favicon, ícones, splash, imagem de e-mail).
 * O ladrilho é o fundo de .marca-icone; o microfone usa
 * --emblema-microfone para continuar visível no claro e no escuro.
 */
export function MarcaIcone() {
  return (
    <div className="marca-icone" aria-hidden="true">
      <svg viewBox="0 0 48 48" width="30" height="30" focusable="false">
        <path d="M11 27.5V24a13 13 0 0 1 26 0v3.5" fill="none" stroke="currentColor" strokeWidth="5.2" />
        <rect x="6.5" y="22.5" width="6.5" height="10" rx="3.2" fill="currentColor" />
        <rect x="35" y="22.5" width="6.5" height="10" rx="3.2" fill="currentColor" />
        <path
          d="M38.5 34Q38.2 41 31.8 43.4"
          fill="none"
          stroke="var(--emblema-microfone)"
          strokeWidth="4.4"
          strokeLinecap="round"
        />
        <circle cx="30.8" cy="43.8" r="2.9" fill="var(--emblema-microfone)" />
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Badges
// ---------------------------------------------------------------------------

export function BadgePrioridade({ prioridade }: { prioridade: Prioridade }) {
  const Ic = ICONE_PRIORIDADE[prioridade];
  return (
    <span className={`badge prioridade-${prioridade}`}>
      <Ic size={12} strokeWidth={2.5} className="icone" />
      {ROTULO_PRIORIDADE[prioridade]}
    </span>
  );
}

export function BadgeStatus({ status }: { status: Status }) {
  const Ic = ICONE_STATUS[status];
  return (
    <span className={`badge status-${status}`}>
      <Ic size={12} strokeWidth={2.5} className="icone" />
      {ROTULO_STATUS[status]}
    </span>
  );
}

export function BadgeSla({ chamado, agora }: { chamado: Chamado; agora: Date }) {
  const estado = estadoSla(chamado, agora);
  return (
    <span className={`badge sla-${estado}`} title={tempoRestanteSla(chamado, agora)}>
      {ROTULO_SLA[estado]}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Marcadores v8: ponto de cor + texto, sem pill. Usados na fila, no quadro e em Hoje.
// Só a prioridade crítica ganha fundo (a exceção vermelha do DESIGN.md).
// ---------------------------------------------------------------------------

export function MarcadorStatus({ status }: { status: Status }) {
  return <span className={`marcador marcador-status-${status}`}>{ROTULO_STATUS[status]}</span>;
}

/** `soPonto`: só o ponto à vista (cartão do quadro); o texto fica para leitor de tela e dica. */
export function MarcadorPrioridade({ prioridade, soPonto = false }: { prioridade: Prioridade; soPonto?: boolean }) {
  const rotulo = `Prioridade ${ROTULO_PRIORIDADE[prioridade].toLowerCase()}`;
  return (
    <span className={`marcador marcador-prio-${prioridade} ${soPonto ? 'marcador-so-ponto' : ''}`} title={rotulo}>
      {soPonto ? <span className="visualmente-oculto">{rotulo}</span> : ROTULO_PRIORIDADE[prioridade]}
    </span>
  );
}

/** SLA em texto: vermelho só quando vencido, âmbar só em risco, o resto em tinta suave. */
export function TextoSla({ chamado, agora }: { chamado: Chamado; agora: Date }) {
  const estado = estadoSla(chamado, agora);
  const tom = estado === 'vencido' ? 'vencido' : estado === 'risco' ? 'risco' : 'normal';
  return (
    <span className={`sla-texto sla-texto-${tom}`} title={ROTULO_SLA[estado]}>
      {tempoRestanteSla(chamado, agora)}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Seção recolhível (v8) — padrão acordeão do WAI-ARIA APG: o título é um
// heading com um botão dentro (aria-expanded/aria-controls). O conteúdo só é
// montado na primeira abertura e depois fica montado (preserva o que foi
// digitado). A escolha de aberta/fechada fica lembrada por seção.
// ---------------------------------------------------------------------------

const CHAVE_SECOES = 'helpdesk-pro-secoes-v8';

function secoesLembradas(): Record<string, boolean> {
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE_SECOES) ?? '{}') as unknown;
    return bruto && typeof bruto === 'object' && !Array.isArray(bruto) ? (bruto as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function lembrarSecao(id: string, aberta: boolean) {
  try {
    localStorage.setItem(CHAVE_SECOES, JSON.stringify({ ...secoesLembradas(), [id]: aberta }));
  } catch {
    /* armazenamento indisponível: só não lembra */
  }
}

export function SecaoRecolhivel({
  id,
  titulo,
  resumo,
  nivel = 2,
  abertaInicial = false,
  fixa = false,
  className = '',
  testId,
  children,
}: {
  /** Identificador estável (lembra aberta/fechada e monta os ids). */
  id: string;
  titulo: ReactNode;
  /** Uma linha de apoio ao lado do título, visível mesmo fechada. */
  resumo?: ReactNode;
  nivel?: 2 | 3;
  abertaInicial?: boolean;
  /** Exceção: sempre aberta, sem botão (ex.: aprovação que bloqueia o chamado). */
  fixa?: boolean;
  className?: string;
  testId?: string;
  children: ReactNode;
}) {
  const [aberta, setAberta] = useState(() => secoesLembradas()[id] ?? abertaInicial);
  const [montada, setMontada] = useState(aberta);
  const Titulo = nivel === 2 ? 'h2' : 'h3';
  const idCorpo = `secao-${id}-corpo`;
  const idTitulo = `secao-${id}-titulo`;
  const visivel = fixa || aberta;

  function alternar() {
    const nova = !aberta;
    setAberta(nova);
    if (nova) setMontada(true);
    lembrarSecao(id, nova);
  }

  return (
    <section
      className={`secao-recolhivel${fixa ? ' secao-fixa' : ''}${visivel ? ' aberta' : ''} ${className}`.trim()}
      aria-labelledby={idTitulo}
      data-testid={testId}
    >
      <Titulo className="secao-titulo" id={idTitulo}>
        {fixa ? (
          <span className="secao-gatilho">
            <span className="secao-nome">{titulo}</span>
            {resumo && <span className="secao-resumo">{resumo}</span>}
          </span>
        ) : (
          <button type="button" className="secao-gatilho" aria-expanded={aberta} aria-controls={idCorpo} onClick={alternar}>
            <span className="secao-nome">{titulo}</span>
            {resumo && <span className="secao-resumo">{resumo}</span>}
            <ChevronDown size={16} className="secao-seta" aria-hidden="true" />
          </button>
        )}
      </Titulo>
      <div id={idCorpo} className="secao-corpo" hidden={!visivel}>
        {(visivel || montada) && children}
      </div>
    </section>
  );
}

/**
 * Item de lista que abre o próprio detalhe (v8, telas dos hubs): a linha mostra o
 * essencial; edição e texto longo ficam no corpo, montado na primeira abertura e
 * mantido depois (rascunho não se perde ao recolher). `acoes` fica fora do botão
 * (ex.: interruptor de ligar/desligar), porque controle dentro de botão não é válido.
 */
export function ItemRecolhivel({
  cabeca,
  meta,
  acoes,
  nivel = 2,
  abertoInicial = false,
  className = '',
  rotulo,
  children,
}: {
  cabeca: ReactNode;
  meta?: ReactNode;
  acoes?: ReactNode;
  nivel?: 2 | 3;
  abertoInicial?: boolean;
  className?: string;
  /** Nome acessível do botão, quando a cabeça tem mais que o título. */
  rotulo?: string;
  children: ReactNode;
}) {
  const [aberto, setAberto] = useState(abertoInicial);
  const [montado, setMontado] = useState(abertoInicial);
  const idCorpo = useId();
  const Titulo = nivel === 2 ? 'h2' : 'h3';
  return (
    <li className={`item-recolhivel${aberto ? ' aberto' : ''} ${className}`.trim()}>
      <div className="item-recolhivel-linha">
        <Titulo className="item-recolhivel-titulo">
          <button
            type="button"
            aria-expanded={aberto}
            aria-controls={idCorpo}
            aria-label={rotulo}
            onClick={() => {
              setAberto((v) => !v);
              setMontado(true);
            }}
          >
            <span className="item-recolhivel-cabeca">{cabeca}</span>
            {meta && <span className="item-recolhivel-meta">{meta}</span>}
            <ChevronDown size={16} className="secao-seta" aria-hidden="true" />
          </button>
        </Titulo>
        {acoes && <div className="item-recolhivel-acoes">{acoes}</div>}
      </div>
      <div id={idCorpo} className="item-recolhivel-corpo" hidden={!aberto}>
        {(aberto || montado) && children}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Avatar: foto de perfil quando há; senão, iniciais com cor determinística.
// As fotos chegam por contexto (nome → URL pronta), então todo Avatar do
// app mostra a foto sem cada tela precisar repassar a URL.
// ---------------------------------------------------------------------------

const FotosPerfilContext = createContext<Record<string, string>>({});

export function FotosPerfilProvider({
  fotos,
  children,
}: {
  fotos: Record<string, string>;
  children: ReactNode;
}) {
  return <FotosPerfilContext.Provider value={fotos}>{children}</FotosPerfilContext.Provider>;
}

export function Avatar({
  nome,
  tamanho = 'm',
  rotulo = false,
  fotoUrl,
}: {
  nome: string;
  tamanho?: 'p' | 'm' | 'g' | 'xg';
  /** true quando o avatar é a única indicação do nome (aí ele ganha role=img + aria-label). */
  rotulo?: boolean;
  /** Foto explícita; sem ela, vale a do contexto (pelo nome). */
  fotoUrl?: string;
}) {
  const fotos = useContext(FotosPerfilContext);
  const foto = fotoUrl ?? fotos[nome];
  const [falhou, setFalhou] = useState<string | null>(null);
  if (foto && falhou !== foto) {
    return (
      <span
        className={`avatar avatar-${tamanho} avatar-foto`}
        title={nome}
        {...(rotulo ? { role: 'img', 'aria-label': nome } : { 'aria-hidden': true })}
      >
        <img src={foto} alt="" onError={() => setFalhou(foto)} />
      </span>
    );
  }
  return (
    <span
      className={`avatar avatar-${tamanho} avatar-cor-${indiceCorAvatar(nome)}`}
      title={nome}
      {...(rotulo ? { role: 'img', 'aria-label': nome } : { 'aria-hidden': true })}
    >
      {iniciaisDoNome(nome)}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Estado vazio
// ---------------------------------------------------------------------------

export function EstadoVazio({
  icone: Ic,
  titulo,
  texto,
  acao,
  compacto = false,
}: {
  icone: LucideIcon;
  titulo: string;
  texto?: ReactNode;
  acao?: { rotulo: string; onClick: () => void; icone?: LucideIcon };
  compacto?: boolean;
}) {
  const IcAcao = acao?.icone;
  return (
    <div className={`estado-vazio ${compacto ? 'estado-vazio-compacto' : ''}`}>
      <span className="estado-vazio-icone">
        <Ic size={compacto ? 22 : 30} strokeWidth={1.6} />
      </span>
      <p className="estado-vazio-titulo">{titulo}</p>
      {texto && <p className="estado-vazio-texto">{texto}</p>}
      {acao && (
        <button type="button" className="botao-secundario botao-pequeno" onClick={acao.onClick}>
          {IcAcao && <IcAcao size={15} className="icone" />}
          {acao.rotulo}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Selo Demo: um só, no cabeçalho da tela, no lugar do parágrafo de simulação
// ---------------------------------------------------------------------------

/**
 * Selo discreto "Demo" para ferramentas simuladas. A explicação fica no `title`
 * (passar o mouse), em `aria-describedby` (leitor de tela) e numa nota que abre
 * ao tocar — no celular não existe hover.
 */
export function SeloDemo({ explicacao, rotulo = 'Demo' }: { explicacao: string; rotulo?: string }) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  const raiz = useRef<HTMLSpanElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fechar = () => {
      setAberto(false);
      botao.current?.focus();
    };
    pilhaEsc.push(fechar);
    const aoClicar = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('mousedown', aoClicar);
    return () => {
      const i = pilhaEsc.lastIndexOf(fechar);
      if (i >= 0) pilhaEsc.splice(i, 1);
      document.removeEventListener('mousedown', aoClicar);
    };
  }, [aberto]);

  return (
    <span className="selo-demo" ref={raiz}>
      {/* Alvo de 44px de altura (S9.3) com o desenho do selo do mesmo tamanho:
          o botão é a área de toque; o selo visível é o span de dentro. */}
      <button
        ref={botao}
        type="button"
        className="selo-demo-botao"
        title={explicacao}
        aria-expanded={aberto}
        aria-controls={id}
        aria-describedby={id}
        onClick={() => setAberto((a) => !a)}
      >
        <span className="selo-simulado">{rotulo}</span>
      </button>
      <span id={id} role="note" className="selo-demo-nota" hidden={!aberto}>
        {explicacao}
      </span>
    </span>
  );
}

/**
 * Linha do título da tela: h1 + selo de escopo, sem mexer no nome do heading.
 * O rótulo acompanha o modo: "Demo" só na demonstração; na conta real, quem
 * chama passa "Conta real" (salvo no servidor) ou "Neste navegador" (ainda
 * local) — selo "Demo" em conta real era mentira visual.
 */
export function TituloComSelo({
  titulo,
  explicacao,
  rotuloSelo = 'Demo',
  id,
}: {
  titulo: ReactNode;
  explicacao?: string;
  rotuloSelo?: string;
  id?: string;
}) {
  return (
    <div className="titulo-linha">
      <h1 id={id}>{titulo}</h1>
      {explicacao && <SeloDemo explicacao={explicacao} rotulo={rotuloSelo} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Skeleton (só durante carregamento real / Suspense)
// ---------------------------------------------------------------------------

function Osso({ largura, altura = 12, style }: { largura?: string | number; altura?: number; style?: CSSProperties }) {
  return <span className="osso" style={{ width: largura, height: altura, ...style }} />;
}

export function Esqueleto({ tipo }: { tipo: 'dashboard' | 'lista' | 'quadro' | 'artigos' }) {
  return (
    <div className="esqueleto" aria-busy="true">
      <span className="visualmente-oculto" role="status">
        Carregando…
      </span>
      <div className="esqueleto-cabecalho" aria-hidden="true">
        <Osso largura={220} altura={26} />
        <Osso largura={340} altura={13} />
      </div>
      <div aria-hidden="true">
        {tipo === 'dashboard' && (
          <>
            <div className="cartoes">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="cartao-metrica esqueleto-cartao">
                  <Osso largura="60%" altura={11} />
                  <Osso largura="40%" altura={30} />
                  <Osso largura="75%" altura={11} />
                </div>
              ))}
            </div>
            <div className="grade-2">
              <div className="painel esqueleto-painel">
                {Array.from({ length: 5 }, (_, i) => (
                  <Osso key={i} largura={`${90 - i * 8}%`} altura={14} />
                ))}
              </div>
              <div className="painel esqueleto-painel">
                {Array.from({ length: 4 }, (_, i) => (
                  <Osso key={i} largura="100%" altura={12} />
                ))}
              </div>
            </div>
          </>
        )}
        {tipo === 'lista' && (
          <div className="painel sem-padding">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="esqueleto-linha">
                <Osso largura={34} altura={34} style={{ borderRadius: '50%' }} />
                <span className="esqueleto-coluna">
                  <Osso largura="30%" altura={11} />
                  <Osso largura={`${70 - (i % 3) * 12}%`} altura={14} />
                </span>
                <Osso largura={70} altura={20} style={{ borderRadius: 999 }} />
                <Osso largura={90} altura={20} style={{ borderRadius: 999 }} />
              </div>
            ))}
          </div>
        )}
        {tipo === 'quadro' && (
          <div className="kanban">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="kanban-coluna">
                <Osso largura="50%" altura={14} />
                {Array.from({ length: 3 - (i % 2) }, (_, j) => (
                  <div key={j} className="kanban-cartao esqueleto-cartao">
                    <Osso largura="35%" altura={11} />
                    <Osso largura="90%" altura={14} />
                    <Osso largura="60%" altura={11} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        {tipo === 'artigos' && (
          <ul className="base-lista">
            {Array.from({ length: 8 }, (_, i) => (
              <li key={i} className="base-item">
                <Osso largura={`${60 + ((i * 13) % 30)}%`} altura={15} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Confirmação
// ---------------------------------------------------------------------------

export function ConfirmarModal({
  titulo,
  mensagem,
  rotuloConfirmar,
  onConfirmar,
  onCancelar,
}: {
  titulo: string;
  mensagem: ReactNode;
  rotuloConfirmar: string;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  const cancelar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Foco inicial no Cancelar: Enter acidental não confirma ação destrutiva.
    const t = setTimeout(() => cancelar.current?.focus(), 0);
    return () => clearTimeout(t);
  }, []);
  return (
    <Modal titulo={titulo} onFechar={onCancelar}>
      <div className="confirmar-corpo">{mensagem}</div>
      <footer className="acoes-form confirmar-acoes">
        <button ref={cancelar} type="button" className="botao-secundario" onClick={onCancelar}>
          Cancelar
        </button>
        <button type="button" className="botao-primario" onClick={onConfirmar}>
          {rotuloConfirmar}
        </button>
      </footer>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Modal (com pilha de Esc: o App trata a tecla Esc uma única vez)
// ---------------------------------------------------------------------------

const FOCAVEIS =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Modal({
  titulo,
  onFechar,
  children,
  largo = false,
}: {
  titulo: string;
  onFechar: () => void;
  children: ReactNode;
  largo?: boolean;
}) {
  const idTitulo = useId();
  const caixa = useRef<HTMLDivElement>(null);
  const fecharRef = useRef(onFechar);
  useEffect(() => {
    fecharRef.current = onFechar;
  });

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    const fechar = () => fecharRef.current();
    pilhaEsc.push(fechar);
    // Campo com autoFocus (ex.: busca Ctrl+K) mantém o foco; senão, a caixa.
    const ativo = document.activeElement;
    if (!caixa.current?.contains(ativo) || ativo === caixa.current) {
      const alvo = caixa.current?.querySelector<HTMLElement>('[data-autofocus]');
      (alvo ?? caixa.current)?.focus();
    }
    return () => {
      const i = pilhaEsc.lastIndexOf(fechar);
      if (i >= 0) pilhaEsc.splice(i, 1);
      anterior?.focus?.();
    };
  }, []);

  function prenderFoco(e: React.KeyboardEvent) {
    if (e.key !== 'Tab' || !caixa.current) return;
    const itens = [...caixa.current.querySelectorAll<HTMLElement>(FOCAVEIS)];
    if (itens.length === 0) {
      e.preventDefault();
      return;
    }
    const primeiro = itens[0];
    const ultimo = itens[itens.length - 1];
    if (e.shiftKey && (document.activeElement === primeiro || document.activeElement === caixa.current)) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primeiro.focus();
    }
  }

  return (
    <div
      className="modal-fundo"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onFechar();
      }}
    >
      <div
        ref={caixa}
        className={`modal ${largo ? 'modal-largo' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        tabIndex={-1}
        onKeyDown={prenderFoco}
      >
        <header className="modal-topo">
          <h2 id={idTitulo}>{titulo}</h2>
          <button type="button" className="modal-fechar" aria-label="Fechar" title="Fechar (Esc)" onClick={onFechar}>
            <X size={20} />
          </button>
        </header>
        <div className="modal-corpo">{children}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Artigo da base de conhecimento
// ---------------------------------------------------------------------------

export function ArtigoLeitura({ artigo }: { artigo: Artigo }) {
  const blocos = parsearConteudo(artigo.conteudo);
  const passos = blocos.filter((b) => b.tipo === 'passo');
  const secoes = blocos.filter((b) => b.tipo === 'secao');
  const intro = blocos.filter((b) => b.tipo === 'texto');
  const antes = secoes.filter((b) => b.rotulo !== 'Quando escalar');
  const escalar = secoes.filter((b) => b.rotulo === 'Quando escalar');
  return (
    <article className="artigo">
      <span className="badge status-aberto">{artigo.categoria}</span>
      {antes.map((b, i) => (
        <p key={i} className="artigo-secao">
          <strong>{b.rotulo}:</strong> {b.texto}
        </p>
      ))}
      {intro.map((b, i) => (
        <p key={i} className="artigo-intro">
          {b.texto}
        </p>
      ))}
      <ol className="artigo-passos">
        {passos.map((p, i) => (
          <li key={i}>{p.texto}</li>
        ))}
      </ol>
      {escalar.map((b, i) => (
        <p key={i} className="artigo-escalar">
          <strong>{b.rotulo}:</strong> {b.texto}
        </p>
      ))}
    </article>
  );
}

export function ArtigoModal({
  artigo,
  onFechar,
  onAbrirChamado,
}: {
  artigo: Artigo;
  onFechar: () => void;
  onAbrirChamado?: () => void;
}) {
  return (
    <Modal titulo={artigo.titulo} onFechar={onFechar} largo>
      <ArtigoLeitura artigo={artigo} />
      <footer className="artigo-rodape">
        <button type="button" className="botao-secundario" onClick={onFechar}>
          Voltar
        </button>
        {onAbrirChamado && (
          <p className="artigo-rodape-chamado">
            Não resolveu?{' '}
            <button type="button" className="link-acao" onClick={onAbrirChamado}>
              Abrir um chamado
            </button>
          </p>
        )}
      </footer>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Estrelas de satisfação
// ---------------------------------------------------------------------------

export function Estrelas({
  nota,
  onAvaliar,
  disabled,
}: {
  nota: number | null | undefined;
  onAvaliar?: (n: number) => void;
  disabled?: boolean;
}) {
  const [passando, setPassando] = useState(0);
  const interativo = Boolean(onAvaliar);
  const valor = passando || nota || 0;
  return (
    <div
      className="estrelas"
      role={interativo ? 'radiogroup' : 'img'}
      aria-label={interativo ? 'Avaliar atendimento de 1 a 5 estrelas' : `Nota ${nota ?? 0} de 5`}
      onMouseLeave={() => setPassando(0)}
    >
      {[1, 2, 3, 4, 5].map((n) =>
        interativo ? (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={nota === n}
            aria-label={`${n} ${n === 1 ? 'estrela' : 'estrelas'} — ${ROTULO_NOTA[n]}`}
            className={`estrela ${n <= valor ? 'cheia' : ''}`}
            disabled={disabled}
            tabIndex={nota === n || (!nota && n === 1) ? 0 : -1}
            onMouseEnter={() => setPassando(n)}
            onFocus={() => setPassando(n)}
            onBlur={() => setPassando(0)}
            onClick={() => onAvaliar?.(n)}
            onKeyDown={(e) => {
              // Padrão radio group: um Tab p/ o grupo, setas navegam e selecionam.
              const destino =
                e.key === 'ArrowRight' || e.key === 'ArrowDown' ? Math.min(5, n + 1)
                : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? Math.max(1, n - 1)
                : e.key === 'Home' ? 1
                : e.key === 'End' ? 5
                : null;
              if (destino === null) return;
              e.preventDefault();
              onAvaliar?.(destino);
              const grupo = (e.currentTarget as HTMLElement).closest('.estrelas');
              grupo?.querySelectorAll<HTMLElement>('.estrela')[destino - 1]?.focus();
            }}
          >
            <Star size={26} fill={n <= valor ? 'currentColor' : 'none'} strokeWidth={1.6} />
          </button>
        ) : (
          <span key={n} className={`estrela ${n <= valor ? 'cheia' : ''}`} aria-hidden="true">
            <Star size={18} fill={n <= valor ? 'currentColor' : 'none'} strokeWidth={1.6} />
          </span>
        ),
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Anexos (imagem, PDF e log — 8.23)
// ---------------------------------------------------------------------------

const ROTULO_TIPO_ANEXO = { pdf: 'PDF', texto: 'Texto' } as const;

/**
 * Cartão de arquivo para PDF/log: nome, tipo/tamanho e ação de abrir ou
 * baixar. Nunca vira <img> quebrado; URL fora da lista segura não vira
 * link (mostra "arquivo indisponível").
 */
function CartaoArquivo({ anexo }: { anexo: Anexo }) {
  const tipo = tipoDoAnexo(anexo);
  const url = tipo === 'imagem' ? '' : urlAnexoSegura(anexo.url, tipo);
  const meta = [
    tipo === 'imagem' ? 'Arquivo' : ROTULO_TIPO_ANEXO[tipo],
    anexo.tamanho !== undefined ? formatarTamanho(anexo.tamanho) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  // data:/blob: (demo) baixa com o nome certo; https assinada (conta
  // real) abre em outra aba — o atributo download é ignorado entre
  // origens, então o rótulo diz o que de fato acontece.
  const baixa = /^(data|blob):/i.test(url);
  return (
    <div className="anexo-arquivo">
      <span className="anexo-arquivo-icone" aria-hidden="true">
        <FileText size={20} strokeWidth={1.8} />
      </span>
      <span className="anexo-arquivo-texto">
        <span className="anexo-arquivo-nome" title={anexo.nome}>{anexo.nome}</span>
        <span className="anexo-arquivo-meta">{meta}</span>
      </span>
      {url ? (
        <a
          className="anexo-arquivo-acao"
          href={url}
          {...(baixa
            ? // Nome do download sempre com a extensão do tipo: anexo
              // vindo de backup com nome .html não baixa como HTML.
              { download: nomeSeguroAnexo(anexo.nome, tipo) }
            : { target: '_blank', rel: 'noopener noreferrer' })}
          aria-label={`${baixa ? 'Baixar' : 'Abrir'} ${anexo.nome}${baixa ? '' : ' (abre em nova aba)'}`}
        >
          {baixa ? (
            <Download size={15} strokeWidth={2} aria-hidden="true" />
          ) : (
            <ExternalLink size={15} strokeWidth={2} aria-hidden="true" />
          )}
          {baixa ? 'Baixar' : 'Abrir'}
        </a>
      ) : (
        <span className="texto-suave">arquivo indisponível</span>
      )}
    </div>
  );
}

export function SeletorAnexos({
  anexos,
  onChange,
  enviar,
  rotulo = 'Anexar arquivo',
  max = 3,
  compacto = false,
}: {
  anexos: Anexo[];
  onChange: (lista: Anexo[]) => void;
  enviar: (arquivo: File) => Promise<Anexo>;
  rotulo?: string;
  max?: number;
  /** v8: dentro de uma barra de ferramentas, a regra de tamanho fica para leitor de tela e dica. */
  compacto?: boolean;
}) {
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const idEntrada = useId();

  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = [...(e.target.files ?? [])];
    e.target.value = '';
    if (arquivos.length === 0) return;
    setErro('');
    setEnviando(true);
    try {
      onChange(await anexarArquivos(arquivos, anexos, enviar, max));
    } catch (err) {
      setErro(mensagemAmigavel(err, 'Não foi possível anexar o arquivo.'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="anexador">
      <div className="anexador-linha">
        <input
          ref={entrada}
          id={idEntrada}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,.log,.txt,text/plain"
          multiple
          className="anexador-input"
          onChange={escolher}
        />
        <label
          htmlFor={idEntrada}
          className="botao-secundario botao-pequeno anexador-botao"
          title={compacto ? `Imagem, PDF ou log, até 5 MB cada (máx. ${max}).` : undefined}
        >
          {enviando ? 'Enviando…' : rotulo}
        </label>
        <small className={compacto ? 'visualmente-oculto' : 'texto-suave'}>Imagem, PDF ou log, até 5 MB cada (máx. {max}). Dá para colar um print com Ctrl+V no texto.</small>
      </div>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {anexos.length > 0 && (
        <ul className="miniaturas">
          {anexos.map((a) => (
            <li key={a.id}>
              {tipoDoAnexo(a) === 'imagem' ? (
                urlImagemSegura(a.url) ? (
                  <img src={urlImagemSegura(a.url)} alt={`Pré-visualização de ${a.nome}`} />
                ) : (
                  <span className="texto-suave">{a.nome} (imagem indisponível)</span>
                )
              ) : (
                <CartaoArquivo anexo={a} />
              )}
              <button
                type="button"
                aria-label={`Remover ${a.nome}`}
                onClick={() => onChange(anexos.filter((x) => x.id !== a.id))}
              >
                <X size={14} strokeWidth={2.5} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function GaleriaAnexos({ anexos }: { anexos: Anexo[] | undefined }) {
  const [aberto, setAberto] = useState<Anexo | null>(null);
  if (!anexos || anexos.length === 0) return null;
  return (
    <>
      <ul className="miniaturas miniaturas-leitura">
        {anexos.map((a) => (
          <li key={a.id}>
            {tipoDoAnexo(a) !== 'imagem' ? (
              <CartaoArquivo anexo={a} />
            ) : urlImagemSegura(a.url) ? (
              <button type="button" className="miniatura-botao" onClick={() => setAberto(a)} aria-label={`Ampliar imagem ${a.nome}`}>
                <img src={urlImagemSegura(a.url)} alt={a.nome} loading="lazy" />
              </button>
            ) : (
              <span className="texto-suave">{a.nome} (imagem indisponível)</span>
            )}
          </li>
        ))}
      </ul>
      {aberto && (
        <Modal titulo={aberto.nome} onFechar={() => setAberto(null)} largo>
          {urlImagemSegura(aberto.url) && <img className="imagem-ampliada" src={urlImagemSegura(aberto.url)} alt={aberto.nome} />}
        </Modal>
      )}
    </>
  );
}
