import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bot,
  CircleCheck,
  FilePlus2,
  MessageCircle,
  MessagesSquare,
  Send,
  Ticket,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import {
  ROTULO_ESTADO_CONVERSA,
  assumirConversa,
  conversaSimulada,
  encerrarConversa,
  enviarMensagem,
  filaDeChat,
  iniciarConversa,
  minutosEsperando,
  pedirChamado,
  respostaSimuladaTecnico,
  respostaSimuladaVisitante,
  validarInicio,
  type Conversa,
  type OrigemConversa,
  type ResultadoChat,
} from '../lib/chat';
import type { Usuario } from '../lib/domain';
import { carregarParte, lerParteDaChave, salvarParte, type Escopo } from '../lib/operacao';
import { EstadoVazio } from '../componentes';

export type AtualizarConversas = (fn: (lista: Conversa[]) => Conversa[]) => void;

/** Troca uma conversa da lista pelo resultado de uma regra (se ok). */
function aplicar(lista: Conversa[], id: string, regra: (c: Conversa) => ResultadoChat | Conversa | null): Conversa[] {
  return lista.map((c) => {
    if (c.id !== id) return c;
    const r = regra(c);
    if (!r) return c;
    if ('ok' in r) return r.ok ? r.conversa : c;
    return r;
  });
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Mensagens da conversa. "lado" decide quem aparece à direita (a própria pessoa). */
export function Mensagens({ conversa, lado }: { conversa: Conversa; lado: 'visitante' | 'tecnico' }) {
  const [mostrar, setMostrar] = useState(100);
  const fim = useRef<HTMLLIElement>(null);
  useEffect(() => {
    fim.current?.scrollIntoView?.({ block: 'nearest' });
  }, [conversa.mensagens.length]);
  return (
    <ol className="chat-mensagens" aria-label={`Mensagens com ${lado === 'tecnico' ? conversa.visitante : 'a TI'}`} aria-live="polite">
      {conversa.mensagens.length > mostrar && (
        <li>
          <button type="button" className="botao-secundario botao-pequeno" onClick={() => setMostrar((n) => n + 200)}>
            Mostrar mensagens anteriores ({conversa.mensagens.length - mostrar} ocultas)
          </button>
        </li>
      )}
      {conversa.mensagens.slice(-mostrar).map((m) =>
        m.autor === 'sistema' ? (
          <li key={m.id} className="chat-msg chat-msg-sistema">
            {m.texto}
          </li>
        ) : (
          <li key={m.id} className={`chat-msg ${m.autor === lado ? 'chat-msg-minha' : 'chat-msg-outra'}`} data-testid="chat-msg">
            <span className="chat-msg-autor">
              {m.nome}
              {m.simulada && <span className="selo-simulado">simulado</span>}
            </span>
            <span className="chat-msg-texto">{m.texto}</span>
            <time dateTime={m.em}>{hora(m.em)}</time>
          </li>
        ),
      )}
      <li ref={fim} aria-hidden="true" className="chat-fim" />
    </ol>
  );
}

function CaixaEnvio({ rotulo, onEnviar, desabilitado }: { rotulo: string; onEnviar: (t: string) => void; desabilitado?: boolean }) {
  const [texto, setTexto] = useState('');
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    onEnviar(texto);
    setTexto('');
  }
  return (
    <form className="chat-envio" onSubmit={enviar}>
      <label className="visualmente-oculto" htmlFor={`chat-envio-${rotulo}`}>
        {rotulo}
      </label>
      <input
        id={`chat-envio-${rotulo}`}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Escreva uma mensagem"
        maxLength={2000}
        disabled={desabilitado}
        autoComplete="off"
      />
      <button type="submit" className="botao-primario" disabled={desabilitado || !texto.trim()} aria-label="Enviar mensagem">
        <Send size={16} />
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Lado do visitante (central de ajuda pública) e do solicitante logado
// ---------------------------------------------------------------------------

const CHAVE_MINHA_CONVERSA = 'helpdesk-pro-chat-minha-conversa';

/** Conversas da central pública: sempre no escopo da demonstração, sincronizadas entre abas. */
export function useConversasPublicas(): [Conversa[], AtualizarConversas] {
  const [lista, setLista] = useState<Conversa[]>(() => carregarParte('demo', 'conversas'));
  useEffect(() => {
    const aoMudar = (e: StorageEvent) => {
      const r = lerParteDaChave('demo', e.key, e.newValue);
      if (r && r.parte === 'conversas') setLista(r.valor as Conversa[]);
    };
    window.addEventListener('storage', aoMudar);
    return () => window.removeEventListener('storage', aoMudar);
  }, []);
  const atualizar: AtualizarConversas = useCallback((fn) => {
    // Relê do storage antes de gravar: o técnico pode ter respondido em outra aba.
    const atual = carregarParte('demo', 'conversas');
    const nova = fn(atual);
    salvarParte('demo', 'conversas', nova);
    setLista(nova);
  }, []);
  return [lista, atualizar];
}

export function WidgetChat({
  conversas,
  onAtualizar,
  origem,
  nomeFixo,
  demo,
  avisoEscopo,
}: {
  conversas: Conversa[];
  onAtualizar: AtualizarConversas;
  origem: Exclude<OrigemConversa, 'simulada'>;
  /** Solicitante logado: nome já conhecido. */
  nomeFixo?: string;
  demo: boolean;
  avisoEscopo?: string;
}) {
  const chaveMinha = `${CHAVE_MINHA_CONVERSA}:${origem}:${nomeFixo ?? 'visitante'}`;
  const [minhaId, setMinhaId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(chaveMinha);
    } catch {
      return null;
    }
  });
  const [nome, setNome] = useState(nomeFixo ?? '');
  const [email, setEmail] = useState('');
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const conversa = conversas.find((c) => c.id === minhaId) ?? null;

  function lembrar(id: string | null) {
    setMinhaId(id);
    try {
      if (id) localStorage.setItem(chaveMinha, id);
      else localStorage.removeItem(chaveMinha);
    } catch {
      /* ignora */
    }
  }

  function iniciar(e: FormEvent) {
    e.preventDefault();
    const problema = validarInicio(nome, texto);
    if (problema) {
      setErro(problema);
      return;
    }
    const nova = iniciarConversa({ visitante: nome, email, texto, origem });
    onAtualizar((l) => [nova, ...l]);
    lembrar(nova.id);
    setTexto('');
    setErro('');
  }

  if (!conversa) {
    return (
      <form className="chat-inicio" onSubmit={iniciar} noValidate>
        {!nomeFixo && (
          <div className="grade-form-2">
            <label>
              Seu nome
              <input maxLength={200} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" />
            </label>
            <label>
              E-mail <span className="texto-suave">(opcional)</span>
              <input maxLength={254} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            </label>
          </div>
        )}
        <label>
          Como podemos ajudar?
          <textarea maxLength={20000} rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: o Wi-Fi da sala 3 não conecta" />
        </label>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        {avisoEscopo && <p className="aviso-simulacao">{avisoEscopo}</p>}
        <button type="submit" className="botao-primario">
          <MessageCircle size={16} className="icone" /> Iniciar conversa
        </button>
      </form>
    );
  }

  const encerrada = conversa.estado === 'encerrada';
  return (
    <div className="chat-janela" data-testid="chat-visitante">
      <p className="chat-estado">
        <span className={`badge chat-badge-${conversa.estado}`}>{ROTULO_ESTADO_CONVERSA[conversa.estado]}</span>
        {conversa.tecnico && <span className="texto-suave">com {conversa.tecnico}</span>}
        {conversa.chamadoCodigo && (
          <span className="selo-origem">
            <Ticket size={14} aria-hidden="true" /> Chamado {conversa.chamadoCodigo}
          </span>
        )}
      </p>
      <Mensagens conversa={conversa} lado="visitante" />
      {!encerrada && (
        <CaixaEnvio
          rotulo="Mensagem para a TI"
          onEnviar={(t) => onAtualizar((l) => aplicar(l, conversa.id, (c) => enviarMensagem(c, 'visitante', c.visitante, t)))}
        />
      )}
      <div className="chat-acoes">
        {!encerrada && !conversa.chamadoCodigo && !conversa.pedidoChamado && (
          <button type="button" className="botao-secundario" onClick={() => onAtualizar((l) => aplicar(l, conversa.id, (c) => pedirChamado(c)))}>
            <FilePlus2 size={16} className="icone" /> Pedir que vire chamado
          </button>
        )}
        {demo && !encerrada && (
          <button
            type="button"
            className="botao-secundario"
            onClick={() => onAtualizar((l) => aplicar(l, conversa.id, (c) => respostaSimuladaTecnico(c)))}
            title="Na demonstração não há técnico de plantão: gera uma resposta marcada como simulada"
          >
            <Bot size={16} className="icone" /> Simular resposta do técnico
          </button>
        )}
        {!encerrada ? (
          <button type="button" className="botao-secundario" onClick={() => onAtualizar((l) => aplicar(l, conversa.id, (c) => encerrarConversa(c, c.visitante)))}>
            <X size={16} className="icone" /> Encerrar conversa
          </button>
        ) : (
          <button type="button" className="botao-primario" onClick={() => lembrar(null)}>
            <MessageCircle size={16} className="icone" /> Nova conversa
          </button>
        )}
      </div>
    </div>
  );
}

/** Tela do solicitante logado: "Chat com a TI". */
export function ChatSolicitante({
  usuario,
  conversas,
  modo,
  onAtualizar,
}: {
  usuario: Usuario;
  conversas: Conversa[];
  modo: Escopo;
  onAtualizar: AtualizarConversas;
}) {
  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Chat com a TI</h1>
          <p className="texto-suave">Uma dúvida rápida? Converse com um técnico. Se precisar de mais tempo, a conversa vira um chamado.</p>
        </div>
      </header>
      {modo === 'demo' ? (
        <p className="aviso-simulacao">
          <strong>Demonstração.</strong> Para ver os dois lados, entre como técnico em outra aba (fila em <em>Ferramentas → Chat ao vivo</em>) ou
          use <em>Simular resposta do técnico</em> — as respostas simuladas aparecem marcadas.
        </p>
      ) : (
        <p className="aviso-simulacao">
          <strong>Neste navegador.</strong> As conversas ficam salvas aqui (como os cadastros da 4.0); chat entre aparelhos diferentes exige um
          serviço em tempo real que ainda não está ligado.
        </p>
      )}
      <section className="painel chat-painel">
        <WidgetChat conversas={conversas} onAtualizar={onAtualizar} origem="portal" nomeFixo={usuario.nome} demo={modo === 'demo'} />
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------
// Lado do técnico: fila de chat
// ---------------------------------------------------------------------------

export function TelaChat({
  conversas,
  usuario,
  modo,
  agora,
  onAtualizar,
  onCriarChamado,
  onAbrirChamado,
}: {
  conversas: Conversa[];
  usuario: Usuario;
  modo: Escopo;
  agora: Date;
  onAtualizar: AtualizarConversas;
  /** Cria o chamado a partir da conversa; devolve o código (ou null se falhou). */
  onCriarChamado: (c: Conversa) => Promise<string | null>;
  onAbrirChamado: (codigo: string) => void;
}) {
  const fila = useMemo(() => filaDeChat(conversas), [conversas]);
  const [selId, setSelId] = useState<string | null>(null);
  const [criarAoEncerrar, setCriarAoEncerrar] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const sel = fila.find((c) => c.id === selId) ?? null;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  function responder(c: Conversa, texto: string) {
    onAtualizar((l) => aplicar(l, c.id, (x) => enviarMensagem(x, 'tecnico', usuario.nome, texto)));
    if (c.origem === 'simulada') {
      // Visitante simulado responde pelo roteiro, marcado como simulado.
      timers.current.push(setTimeout(() => onAtualizar((l) => aplicar(l, c.id, (x) => respostaSimuladaVisitante(x))), 900));
    }
  }

  async function virarChamado(c: Conversa, encerrar: boolean) {
    setOcupado(true);
    try {
      const codigo = c.chamadoCodigo ?? (await onCriarChamado(c));
      if (encerrar) onAtualizar((l) => aplicar(l, c.id, (x) => encerrarConversa(x, usuario.nome)));
      return codigo;
    } catch {
      return null;
    } finally {
      setOcupado(false);
    }
  }

  const aguardando = fila.filter((c) => c.estado === 'aguardando').length;

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Chat ao vivo</h1>
          <p className="texto-suave">
            Conversas da central de ajuda e do portal. Responda na hora; quando precisar de acompanhamento, a conversa vira chamado com a transcrição.
          </p>
        </div>
        {modo === 'demo' && (
          <div className="cabecalho-acoes">
            <button
              type="button"
              className="botao-secundario"
              onClick={() => {
                const nova = conversaSimulada();
                onAtualizar((l) => [nova, ...l]);
                setSelId(nova.id);
              }}
            >
              <UserPlus size={16} className="icone" /> Simular visitante
            </button>
          </div>
        )}
      </header>
      <p className="aviso-simulacao">
        {modo === 'demo' ? (
          <>
            <strong>Demonstração.</strong> Visitantes “(visitante simulado)” e falas com o selo <span className="selo-simulado">simulado</span> são
            geradas pelo app. Para conversar de verdade, abra a central de ajuda pública em outra aba deste navegador e inicie um chat.
          </>
        ) : (
          <>
            <strong>Neste navegador.</strong> A fila mostra conversas abertas neste navegador; chat entre aparelhos exige um serviço em tempo real
            que ainda não está ligado.
          </>
        )}
      </p>

      <div className={`chat-layout${sel ? ' chat-layout-com-conversa' : ''}`}>
        <section className="painel chat-fila" aria-labelledby="titulo-fila-chat">
          <h2 id="titulo-fila-chat">
            Fila <span className="contador-inline">{aguardando} aguardando</span>
          </h2>
          {fila.length === 0 ? (
            <EstadoVazio icone={MessagesSquare} titulo="Nenhuma conversa" texto="Quando alguém iniciar um chat, ele aparece aqui." compacto />
          ) : (
            <ul className="chat-fila-lista">
              {fila.map((c) => {
                const ultima = [...c.mensagens].reverse().find((m) => m.autor !== 'sistema');
                const espera = minutosEsperando(c, agora);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      className={`chat-fila-item${c.id === selId ? ' ativo' : ''}`}
                      aria-current={c.id === selId ? 'true' : undefined}
                      onClick={() => setSelId(c.id)}
                      data-testid="chat-fila-item"
                    >
                      <span className="chat-fila-topo">
                        <strong>{c.visitante}</strong>
                        <span className={`badge chat-badge-${c.estado}`}>{ROTULO_ESTADO_CONVERSA[c.estado]}</span>
                      </span>
                      <span className="chat-fila-previa">{ultima?.texto ?? ''}</span>
                      <span className="chat-fila-meta texto-suave">
                        {c.origem === 'central' ? 'Central de ajuda' : c.origem === 'portal' ? 'Portal' : 'Simulado'}
                        {c.estado === 'aguardando' && ` · esperando há ${espera} min`}
                        {c.pedidoChamado && !c.chamadoCodigo && ' · pediu chamado'}
                        {c.chamadoCodigo && ` · ${c.chamadoCodigo}`}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="painel chat-conversa" aria-label={sel ? `Conversa com ${sel.visitante}` : 'Conversa'}>
          {!sel ? (
            <EstadoVazio icone={MessageCircle} titulo="Escolha uma conversa" texto="As que aguardam técnico ficam no topo da fila." compacto />
          ) : (
            <>
              <div className="chat-conversa-topo">
                <button type="button" className="botao-secundario chat-voltar" onClick={() => setSelId(null)}>
                  <ArrowLeft size={16} className="icone" /> Fila
                </button>
                <div>
                  <h2>
                    <UserRound size={16} className="icone" aria-hidden="true" /> {sel.visitante}
                  </h2>
                  <small className="texto-suave">
                    {ROTULO_ESTADO_CONVERSA[sel.estado]}
                    {sel.email ? ` · ${sel.email}` : ''}
                    {sel.tecnico ? ` · com ${sel.tecnico}` : ''}
                  </small>
                </div>
              </div>
              <Mensagens conversa={sel} lado="tecnico" />
              {sel.estado !== 'encerrada' && (
                <CaixaEnvio rotulo="Resposta ao visitante" onEnviar={(t) => responder(sel, t)} desabilitado={ocupado} />
              )}
              <div className="chat-acoes">
                {sel.estado === 'aguardando' && (
                  <button
                    type="button"
                    className="botao-secundario"
                    onClick={() => onAtualizar((l) => aplicar(l, sel.id, (x) => assumirConversa(x, usuario.nome)))}
                  >
                    <UserPlus size={16} className="icone" /> Assumir
                  </button>
                )}
                {sel.chamadoCodigo ? (
                  <button type="button" className="botao-secundario" onClick={() => onAbrirChamado(sel.chamadoCodigo!)}>
                    <Ticket size={16} className="icone" /> Abrir {sel.chamadoCodigo}
                  </button>
                ) : (
                  <button type="button" className="botao-secundario" disabled={ocupado} onClick={() => void virarChamado(sel, false)}>
                    <FilePlus2 size={16} className="icone" /> Virar chamado agora
                  </button>
                )}
                {sel.estado !== 'encerrada' && (
                  <>
                    {!sel.chamadoCodigo && (
                      <label className="check chat-check">
                        <input type="checkbox" checked={criarAoEncerrar} onChange={(e) => setCriarAoEncerrar(e.target.checked)} />
                        Criar chamado ao encerrar
                      </label>
                    )}
                    <button
                      type="button"
                      className="botao-primario"
                      disabled={ocupado}
                      onClick={() =>
                        void (criarAoEncerrar && !sel.chamadoCodigo
                          ? virarChamado(sel, true)
                          : Promise.resolve(onAtualizar((l) => aplicar(l, sel.id, (x) => encerrarConversa(x, usuario.nome)))))
                      }
                    >
                      <CircleCheck size={16} className="icone" /> Encerrar conversa
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
