import { useEffect, useId, useRef, useState } from 'react';
import { AlarmClock, ArrowUpCircle, ArrowRightLeft, Bell, BellOff, CheckCheck, TriangleAlert, UserPlus, Workflow, type LucideIcon } from 'lucide-react';
import type { Usuario } from '../lib/domain';
import {
  chaveLidas,
  contarNaoLidas,
  marcarLida,
  marcarTodasLidas,
  podarLidas,
  rotuloContador,
  type Notificacao,
  type TipoNotificacao,
} from '../lib/notificacoes';
import { carregarLidas, gravarLidas } from '../lib/armazenamento';
import { pilhaEsc, tempoRelativo } from '../lib/util';
import { Avatar, EstadoVazio } from '../componentes';

const ICONE: Record<Exclude<TipoNotificacao, 'comentario'>, LucideIcon> = {
  atribuido: UserPlus,
  sla_risco: AlarmClock,
  sla_vencido: TriangleAlert,
  status: ArrowRightLeft,
  escalonamento: ArrowUpCircle,
  automacao: Workflow,
};

/** Sininho + painel. Monte com `key` por usuário: as lidas são carregadas na montagem. */
export function CentralNotificacoes({
  usuario,
  notificacoes,
  agora,
  onAbrir,
}: {
  usuario: Usuario;
  notificacoes: Notificacao[];
  agora: Date;
  onAbrir: (chamadoId: string) => void;
}) {
  const chave = chaveLidas(usuario);
  const [lidas, setLidas] = useState<Set<string>>(() => carregarLidas(chave));
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const idPainel = useId();
  const naoLidas = contarNaoLidas(notificacoes, lidas);
  const contador = rotuloContador(naoLidas);

  function salvar(novas: Set<string>) {
    setLidas(novas);
    gravarLidas(chave, podarLidas(novas));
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
        onClick={() => setAberto((a) => !a)}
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
            <button
              type="button"
              className="link-acao"
              onClick={() => salvar(marcarTodasLidas(notificacoes, lidas))}
              disabled={naoLidas === 0}
            >
              <CheckCheck size={15} className="icone" />
              Marcar todas como lidas
            </button>
          </header>
          {notificacoes.length === 0 ? (
            <EstadoVazio
              compacto
              icone={BellOff}
              titulo="Nenhuma notificação"
              texto="Avisos de SLA, atribuições e comentários dos seus chamados aparecem aqui."
            />
          ) : (
            <ul className="lista-notificacoes">
              {notificacoes.map((n) => {
                const lida = lidas.has(n.id);
                const Ic = n.tipo === 'comentario' ? null : ICONE[n.tipo];
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      className={`notificacao notificacao-${n.tipo} ${lida ? '' : 'nao-lida'}`}
                      onClick={() => abrir(n)}
                    >
                      {Ic ? (
                        <span className="notificacao-icone">
                          <Ic size={16} />
                        </span>
                      ) : (
                        <Avatar nome={n.autor ?? '?'} tamanho="p" />
                      )}
                      <span className="notificacao-texto">
                        <strong>{n.texto}</strong>
                        <span>
                          {n.codigo} · {n.titulo}
                        </span>
                        <small>{tempoRelativo(n.criadoEm, agora)}</small>
                      </span>
                      {!lida && <span className="ponto-nao-lida" aria-label="Não lida" role="img" />}
                    </button>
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
