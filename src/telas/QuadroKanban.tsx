import { memo, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, Ban, ChevronLeft, ChevronRight, Inbox, UserPlus } from 'lucide-react';
import { ROTULO_STATUS, STATUS_LIST, type Chamado, type Status, type Usuario } from '../lib/domain';
import { acoesDisponiveis, agruparPorStatus, podeAssumir, proximaAcao, validarDrop } from '../lib/fluxo';
import { EstadoVazio, MarcadorPrioridade, TextoSla } from '../componentes';
import { ICONE_STATUS } from '../icones';
import { prefereMenosMovimento } from '../lib/util';
import { useToast } from '../toast';

export function QuadroKanban({
  chamados,
  agora,
  usuario,
  podeGerenciar,
  destacadoId,
  onAbrir,
  onMover,
  onAssumir,
  onVerNaLista,
}: {
  chamados: Chamado[];
  agora: Date;
  usuario: Usuario;
  podeGerenciar: boolean;
  destacadoId: string | null;
  onAbrir: (id: string) => void;
  /** Pede a mudança de status (quem chama decide se precisa confirmar). */
  onMover: (c: Chamado, para: Status) => void;
  onAssumir: (c: Chamado) => void;
  /** Abre a lista filtrada por esse status (resumo das colunas recolhidas). */
  onVerNaLista?: (status: Status) => void;
}) {
  const notificar = useToast();
  const [arrastando, setArrastando] = useState<Chamado | null>(null);
  const [sobre, setSobre] = useState<Status | null>(null);
  const grupos = agruparPorStatus(chamados);
  /** Coluna em foco no mobile (o quadro rola na horizontal, uma coluna por vez). */
  const [colunaAtual, setColunaAtual] = useState<Status>(STATUS_LIST[0]);
  const [limites, setLimites] = useState<Partial<Record<Status, number>>>({});
  const [recolhidas, setRecolhidas] = useState<Status[]>(lerRecolhidas);
  const quadro = useRef<HTMLDivElement>(null);
  // Estáveis: o cartão é memoizado e não re-renderiza por "Mostrar mais" nem por arrastar outro.
  const iniciarArraste = useCallback((e: React.DragEvent, c: Chamado) => {
    e.dataTransfer.setData('text/plain', c.id);
    e.dataTransfer.effectAllowed = 'move';
    setArrastando(c);
  }, []);
  const fimArraste = useCallback(() => {
    setArrastando(null);
    setSobre(null);
  }, []);

  function alternarColuna(status: Status) {
    const novas = recolhidas.includes(status) ? recolhidas.filter((s) => s !== status) : [...recolhidas, status];
    setRecolhidas(novas);
    try {
      localStorage.setItem(CHAVE_RECOLHIDAS, JSON.stringify(novas));
    } catch {
      /* sem armazenamento: só não lembra */
    }
  }
  const seletor = useRef<HTMLDivElement>(null);

  // Mantém o chip da coluna atual à vista na faixa de chips (só rola a faixa, nunca a página).
  useEffect(() => {
    const faixa = seletor.current;
    const chip = faixa?.querySelector<HTMLElement>(`.kanban-seletor-${colunaAtual}`);
    if (!faixa || !chip || faixa.scrollWidth <= faixa.clientWidth) return;
    faixa.scrollTo({ left: Math.max(0, chip.offsetLeft - 16), behavior: prefereMenosMovimento() ? 'auto' : 'smooth' });
  }, [colunaAtual]);

  function irParaColuna(status: Status) {
    setColunaAtual(status);
    const el = quadro.current?.querySelector<HTMLElement>(`.kanban-coluna-${status}`);
    if (!el || !quadro.current) return;
    quadro.current.scrollTo({
      // .kanban é position: relative, então offsetLeft já é relativo ao quadro.
      left: el.offsetLeft - parseFloat(getComputedStyle(quadro.current).paddingLeft || '0'),
      behavior: prefereMenosMovimento() ? 'auto' : 'smooth',
    });
  }

  function aoRolar() {
    const q = quadro.current;
    if (!q) return;
    const colunas = [...q.querySelectorAll<HTMLElement>('.kanban-coluna')];
    if (colunas.length < 2) return;
    const passo = colunas[1].offsetLeft - colunas[0].offsetLeft;
    if (passo <= 0) return;
    const i = Math.max(0, Math.min(STATUS_LIST.length - 1, Math.round(q.scrollLeft / passo)));
    if (STATUS_LIST[i] !== colunaAtual) setColunaAtual(STATUS_LIST[i]);
  }

  function soltar(e: React.DragEvent, para: Status) {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || arrastando?.id;
    const c = chamados.find((x) => x.id === id);
    setSobre(null);
    setArrastando(null);
    if (!c) return;
    const r = validarDrop(c.status, para);
    if (r.ok) onMover(c, para);
    else if (r.motivo === 'transicao_invalida') notificar(r.mensagem, 'erro');
  }

  return (
    <>
    <div className="kanban-seletor" role="group" ref={seletor} aria-label="Ir para a coluna do quadro">
      {STATUS_LIST.map((status) => {
        const IcStatus = ICONE_STATUS[status];
        const qtd = grupos[status].length;
        return (
          <button
            key={status}
            type="button"
            className={`kanban-seletor-chip kanban-seletor-${status} ${colunaAtual === status ? 'ativo' : ''}`}
            aria-pressed={colunaAtual === status}
            onClick={() => irParaColuna(status)}
          >
            <IcStatus size={15} className="icone" />
            {ROTULO_STATUS[status]}
            <span className="chip-contador">{qtd}</span>
          </button>
        );
      })}
    </div>
    <div
      className="kanban"
      aria-label="Quadro de chamados por status"
      role="group"
      ref={quadro}
      onScroll={aoRolar}
      style={{ '--colunas-kanban': STATUS_LIST.map((s) => (recolhidas.includes(s) ? 'minmax(170px, 200px)' : 'minmax(240px, 1fr)')).join(' ') } as CSSProperties}
    >
      {STATUS_LIST.map((status) => {
        const lista = grupos[status];
        const validacao = arrastando ? validarDrop(arrastando.status, status) : null;
        const possivel = validacao?.ok ?? false;
        const invalido = sobre === status && validacao !== null && !validacao.ok && validacao.motivo === 'transicao_invalida';
        const idTitulo = `kanban-titulo-${status}`;
        const recolhivel = status === 'resolvido' || status === 'fechado';
        const recolhida = recolhivel && recolhidas.includes(status);
        return (
          <section
            key={status}
            className={[
              'kanban-coluna',
              `kanban-coluna-${status}`,
              possivel ? 'drop-possivel' : '',
              sobre === status && possivel ? 'drop-sobre' : '',
              invalido ? 'drop-invalido' : '',
              recolhida ? 'recolhida' : '',
            ].join(' ')}
            aria-labelledby={idTitulo}
            onDragOver={(e) => {
              if (!arrastando) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (sobre !== status) setSobre(status);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null) && sobre === status) setSobre(null);
            }}
            onDrop={(e) => soltar(e, status)}
          >
            <header className="kanban-topo">
              <h2 id={idTitulo}>
                <span className={`marcador marcador-status-${status}`}>{ROTULO_STATUS[status]}</span>
                <span className="kanban-contador" aria-label={`${lista.length} ${lista.length === 1 ? 'chamado' : 'chamados'}`}>
                  {lista.length}
                </span>
              </h2>
              {recolhivel && (
                <button
                  type="button"
                  className="kanban-recolher"
                  aria-expanded={!recolhida}
                  aria-label={recolhida ? `Mostrar cartões de ${ROTULO_STATUS[status]}` : `Recolher ${ROTULO_STATUS[status]}`}
                  title={recolhida ? 'Mostrar cartões' : 'Recolher coluna'}
                  onClick={() => alternarColuna(status)}
                >
                  {recolhida ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
                </button>
              )}
              {invalido && (
                <span className="kanban-proibido" role="img" aria-label="Movimento não permitido" title="Movimento não permitido">
                  <Ban size={16} />
                </span>
              )}
            </header>

            {recolhida && (
              <div className="kanban-resumo">
                <p>
                  {possivel
                    ? 'Solte o cartão aqui.'
                    : lista.length === 0
                      ? 'Nenhum chamado.'
                      : `${lista.length} ${lista.length === 1 ? 'chamado' : 'chamados'} recolhidos.`}
                </p>
                {onVerNaLista && lista.length > 0 && (
                  <button type="button" className="link-acao" onClick={() => onVerNaLista(status)}>
                    Ver na lista
                  </button>
                )}
              </div>
            )}
            {lista.length === 0 ? (
              <EstadoVazio
                compacto
                icone={Inbox}
                titulo="Nenhum chamado"
                texto={possivel ? 'Solte o cartão aqui.' : `Nada em ${ROTULO_STATUS[status].toLowerCase()} com esses filtros.`}
              />
            ) : (
              <ul className="kanban-lista">
                {lista.slice(0, limites[status] ?? 50).map((c, i) => (
                  <li key={c.id} style={{ '--i': Math.min(i, 10) } as CSSProperties}>
                    <CartaoKanban
                      chamado={c}
                      agora={agora}
                      usuario={usuario}
                      podeGerenciar={podeGerenciar}
                      destacado={c.id === destacadoId}
                      arrastando={arrastando?.id === c.id}
                      onAbrir={onAbrir}
                      onMover={onMover}
                      onAssumir={onAssumir}
                      onIniciarArraste={iniciarArraste}
                      onFimArraste={fimArraste}
                    />
                  </li>
                ))}
                {lista.length > (limites[status] ?? 50) && (
                  <li>
                    <button type="button" className="botao-secundario botao-pequeno" onClick={() => setLimites((l) => ({ ...l, [status]: (l[status] ?? 50) + 50 }))}>
                      Mostrar mais ({lista.length - (limites[status] ?? 50)} restantes)
                    </button>
                  </li>
                )}
              </ul>
            )}
          </section>
        );
      })}
    </div>
    </>
  );
}

/** Cartão memoizado: só re-renderiza quando o próprio chamado, o destaque/arraste dele ou o minuto do SLA mudam. */
const CartaoKanban = memo(function CartaoKanban({
  chamado: c,
  agora,
  usuario,
  podeGerenciar,
  destacado,
  arrastando,
  onAbrir,
  onMover,
  onAssumir,
  onIniciarArraste,
  onFimArraste,
}: {
  chamado: Chamado;
  agora: Date;
  usuario: Usuario;
  podeGerenciar: boolean;
  destacado: boolean;
  arrastando: boolean;
  onAbrir: (id: string) => void;
  onMover: (c: Chamado, para: Status) => void;
  onAssumir: (c: Chamado) => void;
  onIniciarArraste: (e: React.DragEvent, c: Chamado) => void;
  onFimArraste: () => void;
}) {
  const ordem = STATUS_LIST.indexOf(c.status);
  const acoes = podeGerenciar ? acoesDisponiveis(c) : [];
  const assumir = podeGerenciar && podeAssumir(c, usuario);
  const proxima = proximaAcao(c);

  return (
    <article
      className={`kanban-cartao ${destacado ? 'destaque' : ''} ${arrastando ? 'arrastando' : ''}`}
      draggable={podeGerenciar}
      onDragStart={(e) => onIniciarArraste(e, c)}
      onDragEnd={onFimArraste}
      onClick={() => onAbrir(c.id)}
      aria-label={`${c.codigo}: ${c.titulo}`}
    >
      <button
        type="button"
        className="kanban-titulo"
        onClick={(e) => {
          e.stopPropagation();
          onAbrir(c.id);
        }}
        aria-label={`Abrir chamado ${c.codigo}: ${c.titulo}`}
      >
        {c.titulo}
      </button>
      <div className="kanban-meta">
        <MarcadorPrioridade prioridade={c.prioridade} soPonto />
        <span className="kanban-solicitante">{c.solicitante}</span>
        <TextoSla chamado={c} agora={agora} />
      </div>
      {/* Mover e assumir: escondidos à vista, aparecem ao navegar por teclado (Tab) e
          continuam no leitor de tela. Com mouse, arraste ou abra o chamado. */}
      {(acoes.length > 0 || assumir) && (
        <div className="kanban-acoes" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {assumir && (
            <button
              type="button"
              className="botao-acao"
              onClick={() => onAssumir(c)}
              aria-label={`Assumir chamado ${c.codigo}`}
              title="Atribuir a mim"
            >
              <UserPlus size={14} className="icone" />
              Assumir
            </button>
          )}
          {acoes.map((a) => {
            const principal = a.para === proxima?.para;
            const Ic = ICONE_STATUS[a.para];
            const frente = STATUS_LIST.indexOf(a.para) > ordem;
            return (
              <button
                key={a.para}
                type="button"
                className={`botao-acao ${principal ? 'botao-acao-principal' : 'botao-acao-icone'}`}
                onClick={() => onMover(c, a.para)}
                aria-label={
                  principal
                    ? `${proxima.rotulo} ${c.codigo} (mover para ${ROTULO_STATUS[a.para]})`
                    : `Mover ${c.codigo} para ${ROTULO_STATUS[a.para]}`
                }
                title={`${a.descricao} (mover para ${ROTULO_STATUS[a.para]})`}
              >
                {principal ? (
                  <>
                    {proxima.rotulo}
                    <ArrowRight size={14} className="icone" />
                  </>
                ) : frente ? (
                  <Ic size={14} />
                ) : (
                  <ArrowLeft size={14} />
                )}
              </button>
            );
          })}
        </div>
      )}
    </article>
  );
});

const CHAVE_RECOLHIDAS = 'helpdesk-pro-quadro-recolhidas-v8';

/** Resolvido e Fechado começam recolhidas: o quadro é para o que ainda está andando. */
function lerRecolhidas(): Status[] {
  try {
    const bruto = localStorage.getItem(CHAVE_RECOLHIDAS);
    if (bruto === null) return ['resolvido', 'fechado'];
    const lista = JSON.parse(bruto) as unknown;
    return Array.isArray(lista) ? lista.filter((s): s is Status => s === 'resolvido' || s === 'fechado') : [];
  } catch {
    return ['resolvido', 'fechado'];
  }
}
