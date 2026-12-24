import { useEffect, useId, useRef, useState } from 'react';
import { AlarmClock, ArrowUpCircle, ArrowRightLeft, AtSign, Bell, BellOff, MessageSquare, HeartHandshake, TriangleAlert, UserPlus, Workflow, type LucideIcon } from 'lucide-react';
import type { Usuario } from '../lib/domain';
import {
  agruparPorTipo,
  chaveLidas,
  contarNaoLidas,
  marcarLida,
  marcarTodasLidas,
  podarLidas,
  rotuloContadorCurto,
  type Notificacao,
  type TipoNotificacao,
} from '../lib/notificacoes';
import { carregarLidas, gravarLidas } from '../lib/armazenamento';
import { enfileirarPessoal } from '../lib/pessoalSync';
import { pilhaEsc, tempoRelativo } from '../lib/util';
import { Avatar, EstadoVazio } from '../componentes';

const ICONE: Record<TipoNotificacao, LucideIcon> = {
  atribuido: UserPlus,
  sla_risco: AlarmClock,
  sla_vencido: TriangleAlert,
  status: ArrowRightLeft,
  escalonamento: ArrowUpCircle,
  automacao: Workflow,
  comentario: MessageSquare,
  mencao: AtSign,
  loop: HeartHandshake,
};

/** Linha de um aviso solto (também usada dentro de um grupo aberto). */
function LinhaNotificacao({ n, nova, agora, onAbrir }: { n: Notificacao; nova: boolean; agora: Date; onAbrir: (n: Notificacao) => void }) {
  const Ic = ICONE[n.tipo];
  return (
    <button type="button" className={`notificacao notificacao-${n.tipo} ${nova ? 'nao-lida' : ''}`} onClick={() => onAbrir(n)}>
      {n.tipo === 'comentario' ? (
        <Avatar nome={n.autor ?? '?'} tamanho="p" />
      ) : (
        <span className="notificacao-icone">
          <Ic size={16} />
        </span>
      )}
      <span className="notificacao-texto">
        <strong>{n.texto}</strong>
        <span>
          {n.codigo} · {n.titulo}
        </span>
        <small>{tempoRelativo(n.criadoEm, agora)}</small>
      </span>
      {nova && <span className="ponto-nao-lida" aria-label="Nova" role="img" />}
    </button>
  );
}

/** Sininho + painel. Monte com `key` por usuário: as lidas são carregadas na montagem. */
export function CentralNotificacoes({
  usuario,
  notificacoes,
  agora,
  onAbrir,
  onAbrirFila,
}: {
  usuario: Usuario;
  notificacoes: Notificacao[];
  agora: Date;
  onAbrir: (chamadoId: string) => void;
  /** Grupo ("4 chamados com SLA vencido") leva à fila. */
  onAbrirFila: () => void;
}) {
  const chave = chaveLidas(usuario);
  const [lidas, setLidas] = useState<Set<string>>(() => carregarLidas(chave));
  const [aberto, setAberto] = useState(false);
  // O que era novo quando o painel abriu: continua destacado enquanto ele está aberto,
  // mesmo já marcado como lido.
  const [novasAoAbrir, setNovasAoAbrir] = useState<ReadonlySet<string>>(new Set());
  const [gruposAbertos, setGruposAbertos] = useState<ReadonlySet<string>>(new Set());
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const idPainel = useId();
  const naoLidas = contarNaoLidas(notificacoes, lidas);
  const contador = rotuloContadorCurto(naoLidas);
  const itensPainel = agruparPorTipo(notificacoes);

  function salvar(novas: Set<string>) {
    setLidas(novas);
    gravarLidas(chave, podarLidas(novas));
    enfileirarPessoal(usuario, 'lidas', podarLidas(novas));
  }

  function alternar() {
    if (aberto) {
      setAberto(false);
      return;
    }
    // Abrir o painel conta como ler: o contador zera, o destaque fica até fechar.
    setNovasAoAbrir(new Set(notificacoes.filter((n) => !lidas.has(n.id)).map((n) => n.id)));
    setGruposAbertos(new Set());
    if (naoLidas > 0) salvar(marcarTodasLidas(notificacoes, lidas));
    setAberto(true);
  }

  // Fecha com Esc (pela pilha do App) e com clique fora.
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

  function abrir(n: Notificacao) {
    salvar(marcarLida(lidas, n.id));
    setAberto(false);
    onAbrir(n.chamadoId);
  }

  function alternarGrupo(chaveGrupo: string) {
    setGruposAbertos((atual) => {
      const novo = new Set(atual);
      if (novo.has(chaveGrupo)) novo.delete(chaveGrupo);
      else novo.add(chaveGrupo);
      return novo;
    });
  }

  return (
    <div className="notificacoes" ref={raiz}>
      <button
        ref={botao}
        type="button"
        className={`botao-sino ${naoLidas > 0 ? 'tem-novas' : ''}`}
        aria-label={naoLidas > 0 ? `Notificações: ${naoLidas} não ${naoLidas === 1 ? 'lida' : 'lidas'}` : 'Notificações'}
        aria-expanded={aberto}
        aria-controls={idPainel}
        title="Notificações"
        onClick={alternar}
      >
        <Bell size={19} />
        {contador && (
          <span className="sino-contador" aria-hidden="true">
            {contador}
          </span>
        )}
      </button>

      {aberto && (
        <div id={idPainel} className="painel-notificacoes" role="dialog" aria-label="Notificações">
          <header className="painel-notificacoes-topo">
            <h2>Notificações</h2>
          </header>
          {notificacoes.length === 0 ? (
            <EstadoVazio
              compacto
              icone={BellOff}
              titulo="Nenhuma notificação"
              texto="Avisos de prazo, atribuições e comentários dos seus chamados aparecem aqui."
            />
          ) : (
            <ul className="lista-notificacoes">
              {itensPainel.map((item) => {
                if (item.tipo === 'unica') {
                  const n = item.notificacao;
                  return (
                    <li key={n.id}>
                      <LinhaNotificacao n={n} nova={novasAoAbrir.has(n.id)} agora={agora} onAbrir={abrir} />
                    </li>
                  );
                }
                const Ic = ICONE[item.tipoNotificacao];
                const novas = item.itens.filter((n) => novasAoAbrir.has(n.id)).length;
                const expandido = gruposAbertos.has(item.chave);
                const idLista = `${idPainel}-${item.chave}`;
                const codigos = item.itens.slice(0, 3).map((n) => n.codigo).join(', ') + (item.itens.length > 3 ? '…' : '');
                return (
                  <li key={item.chave} className="notificacao-grupo">
                    <button
                      type="button"
                      className={`notificacao notificacao-${item.tipoNotificacao} ${novas > 0 ? 'nao-lida' : ''}`}
                      onClick={() => {
                        setAberto(false);
                        onAbrirFila();
                      }}
                    >
                      <span className="notificacao-icone">
                        <Ic size={16} />
                      </span>
                      <span className="notificacao-texto">
                        <strong>{item.texto}</strong>
                        <span>{codigos}</span>
                        <small>{tempoRelativo(item.criadoEm, agora)}</small>
                      </span>
                      {novas > 0 && <span className="ponto-nao-lida" aria-label="Nova" role="img" />}
                    </button>
                    <button
                      type="button"
                      className="link-acao notificacao-expandir"
                      aria-expanded={expandido}
                      aria-controls={expandido ? idLista : undefined}
                      aria-label={`${expandido ? 'Ocultar' : 'Ver'} os ${item.itens.length} avisos: ${item.texto}`}
                      onClick={() => alternarGrupo(item.chave)}
                    >
                      {expandido ? 'Ocultar' : `Ver os ${item.itens.length}`}
                    </button>
                    {expandido && (
                      <ul id={idLista} className="lista-notificacoes lista-notificacoes-grupo">
                        {item.itens.map((n) => (
                          <li key={n.id}>
                            <LinhaNotificacao n={n} nova={novasAoAbrir.has(n.id)} agora={agora} onAbrir={abrir} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
