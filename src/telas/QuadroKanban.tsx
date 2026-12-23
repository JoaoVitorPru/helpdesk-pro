import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, Ban, Inbox, UserPlus } from 'lucide-react';
import { ROTULO_STATUS, STATUS_LIST, tempoRestanteSla, type Chamado, type Status, type Usuario } from '../lib/domain';
import { acoesDisponiveis, agruparPorStatus, podeAssumir, proximaAcao, validarDrop } from '../lib/fluxo';
import { Avatar, BadgePrioridade, BadgeSla, EstadoVazio, RotuloCategoria } from '../componentes';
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
}) {
  const notificar = useToast();
  const [arrastando, setArrastando] = useState<Chamado | null>(null);
  const [sobre, setSobre] = useState<Status | null>(null);
  const grupos = agruparPorStatus(chamados);
  /** Coluna em foco no mobile (o quadro rola na horizontal, uma coluna por vez). */
  const [colunaAtual, setColunaAtual] = useState<Status>(STATUS_LIST[0]);
  const [limites, setLimites] = useState<Partial<Record<Status, number>>>({});
  const quadro = useRef<HTMLDivElement>(null);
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
    <div className="kanban" aria-label="Quadro de chamados por status" role="group" ref={quadro} onScroll={aoRolar}>
      {STATUS_LIST.map((status) => {
        const lista = grupos[status];
        const IcStatus = ICONE_STATUS[status];
        const validacao = arrastando ? validarDrop(arrastando.status, status) : null;
        const possivel = validacao?.ok ?? false;
        const invalido = sobre === status && validacao !== null && !validacao.ok && validacao.motivo === 'transicao_invalida';
        const idTitulo = `kanban-titulo-${status}`;
        return (
          <section
            key={status}
            className={[
              'kanban-coluna',
              `kanban-coluna-${status}`,
              possivel ? 'drop-possivel' : '',
              sobre === status && possivel ? 'drop-sobre' : '',
              invalido ? 'drop-invalido' : '',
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
                <IcStatus size={16} className="icone" />
                {ROTULO_STATUS[status]}
                <span className="kanban-contador" aria-label={`${lista.length} ${lista.length === 1 ? 'chamado' : 'chamados'}`}>
                  {lista.length}
                </span>
              </h2>
              {invalido && (
                <span className="kanban-proibido" role="img" aria-label="Movimento não permitido" title="Movimento não permitido">
                  <Ban size={16} />
                </span>
              )}
            </header>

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
                      onIniciarArraste={(e) => {
                        e.dataTransfer.setData('text/plain', c.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setArrastando(c);
                      }}
                      onFimArraste={() => {
                        setArrastando(null);
                        setSobre(null);
                      }}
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

function CartaoKanban({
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
  onIniciarArraste: (e: React.DragEvent) => void;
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
      onDragStart={onIniciarArraste}
      onDragEnd={onFimArraste}
      onClick={() => onAbrir(c.id)}
      aria-label={`${c.codigo}: ${c.titulo}`}
    >
      <div className="kanban-cartao-topo">
        <span className="codigo">{c.codigo}</span>
        <BadgePrioridade prioridade={c.prioridade} />
      </div>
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
        <RotuloCategoria categoria={c.categoria} />
        <span title={tempoRestanteSla(c, agora)}>
          <BadgeSla chamado={c} agora={agora} />
        </span>
      </div>
      <div className="kanban-pessoas">
        <span className="kanban-pessoa" title={`Solicitante: ${c.solicitante}`}>
          <Avatar nome={c.solicitante} tamanho="p" />
          <span>{c.solicitante}</span>
        </span>
        {c.tecnico ? (
          <span className="kanban-pessoa" title={`Técnico: ${c.tecnico}`}>
            <Avatar nome={c.tecnico} tamanho="p" rotulo />
          </span>
        ) : (
          <span className="avatar avatar-p avatar-vazio" title="Sem técnico" role="img" aria-label="Sem técnico">
            ?
          </span>
        )}
      </div>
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
                aria-label={`Mover ${c.codigo} para ${ROTULO_STATUS[a.para]}`}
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
}
