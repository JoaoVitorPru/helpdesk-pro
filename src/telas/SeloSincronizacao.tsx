// Selo de sincronização da conta real (v8.17, lente backend A12): mostra,
// sem poluir, o que ainda não chegou ao servidor — lendo a MESMA outbox
// persistente que o motor usa. Some quando está tudo enviado e online.
// A demonstração nunca mostra (não sincroniza).
import { useEffect, useId, useRef, useState } from 'react';
import { CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import {
  assinarOutbox,
  chaveOutbox,
  chaveRecusadas,
  emRetryEspacado,
  lerOutbox,
  lerRecusadas,
  limparRecusadas,
  type OperacaoOutbox,
  type Recusada,
} from '../lib/outbox';
import { ROTULO_PARTE } from '../useOperacao';
import { pilhaEsc } from '../lib/util';

/** Pendência recém-criada (o envio sai em ~1 s) não acende o selo: só a que passou disso ou já falhou. */
const CARENCIA_MS = 10_000;

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function rotuloAlvo(alvo: string): string {
  return ROTULO_PARTE[alvo] ?? alvo;
}

function useEstadoOutbox(escopo: string) {
  const [fila, setFila] = useState<OperacaoOutbox[]>(() => lerOutbox(escopo));
  const [recusadas, setRecusadas] = useState<Recusada[]>(() => lerRecusadas(escopo));
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [agora, setAgora] = useState(() => Date.now());

  useEffect(() => {
    const reler = () => {
      setFila(lerOutbox(escopo));
      setRecusadas(lerRecusadas(escopo));
      setAgora(Date.now());
    };
    reler();
    const parar = assinarOutbox((e) => {
      if (e === escopo) reler();
    });
    const aoStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === chaveOutbox(escopo) || e.key === chaveRecusadas(escopo)) reler();
    };
    const aoOnline = () => setOnline(true);
    const aoOffline = () => setOnline(false);
    window.addEventListener('storage', aoStorage);
    window.addEventListener('online', aoOnline);
    window.addEventListener('offline', aoOffline);
    return () => {
      parar();
      window.removeEventListener('storage', aoStorage);
      window.removeEventListener('online', aoOnline);
      window.removeEventListener('offline', aoOffline);
    };
  }, [escopo]);

  // Com pendência na fila, reavalia a carência de vez em quando (some/acende sozinho).
  const temFila = fila.length > 0;
  useEffect(() => {
    if (!temFila) return;
    const t = setInterval(() => setAgora(Date.now()), 5_000);
    return () => clearInterval(t);
  }, [temFila]);

  const pendentes = fila.filter(
    (o) => o.tentativas > 0 || agora - (Date.parse(o.criadaEm) || agora) > CARENCIA_MS,
  );
  return { fila, pendentes, recusadas, online };
}

export function SeloSincronizacao({ escopo, onTentarAgora, papel = 'tecnico' }: { escopo: string; onTentarAgora: () => void; papel?: 'tecnico' | 'solicitante' }) {
  const { fila, pendentes, recusadas, online } = useEstadoOutbox(escopo);
  const [aberto, setAberto] = useState(false);
  const id = useId();
  const raiz = useRef<HTMLSpanElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  const visivel = !online || pendentes.length > 0 || recusadas.length > 0;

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

  if (!visivel) return null;

  const espacadas = emRetryEspacado(fila);
  const rotulo = !online
    ? 'Sem conexão'
    : pendentes.length > 0
      ? papel === 'tecnico' ? plural(pendentes.length, 'alteração aguardando envio', 'alterações aguardando envio') : 'Enviando suas alterações…'
      : papel === 'tecnico' ? plural(recusadas.length, 'alteração não sincronizada', 'alterações não sincronizadas') : 'Uma alteração não foi enviada';
  const Icone = !online ? CloudOff : pendentes.length > 0 ? RefreshCw : TriangleAlert;
  const alvosRecusados = [...new Set(recusadas.map((r) => rotuloAlvo(r.alvo)))];

  return (
    <span className="selo-sync" ref={raiz}>
      <button
        ref={botao}
        type="button"
        className={`selo-sync-botao${recusadas.length && online && !pendentes.length ? ' selo-sync-alerta' : ''}`}
        aria-expanded={aberto}
        aria-controls={id}
        onClick={() => setAberto((a) => !a)}
      >
        <Icone size={15} aria-hidden="true" />
        <span>{rotulo}</span>
      </button>
      <span id={id} role="status" className="selo-sync-nota" hidden={!aberto}>
        {!online && (
          <span className="selo-sync-paragrafo">
            Sem conexão — o que você fez está guardado neste aparelho e será enviado sozinho quando a conexão voltar.
          </span>
        )}
        {online && pendentes.length > 0 && (
          <span className="selo-sync-paragrafo">
            {papel === 'tecnico' ? `${plural(pendentes.length, 'alteração ainda não chegou', 'alterações ainda não chegaram')} ao servidor. Elas estão guardadas neste aparelho e são reenviadas sozinhas${espacadas > 0 ? `; ${plural(espacadas, 'está', 'estão')} em nova tentativa de hora em hora` : ''}.` : 'Suas alterações estão guardadas neste aparelho e serão enviadas sozinhas. Você pode continuar usando.'}
          </span>
        )}
        {recusadas.length > 0 && (
          <span className="selo-sync-paragrafo">
            {papel === 'tecnico' ? `O servidor não aceitou ${alvosRecusados.join(', ')}. O dado continua neste navegador; edite o cadastro de novo para reenviar ou peça ajuda a quem administra.` : 'Uma alteração não foi aceita. Ela continua neste aparelho; tente de novo ou fale com a equipe de suporte.'}
          </span>
        )}
        <span className="selo-sync-acoes">
          {online && pendentes.length > 0 && (
            <button type="button" className="botao-secundario botao-pequeno" onClick={onTentarAgora}>
              Tentar agora
            </button>
          )}
          {recusadas.length > 0 && (
            <button
              type="button"
              className="link-discreto"
              onClick={() => {
                limparRecusadas(escopo);
                setAberto(false);
              }}
            >
              Entendi
            </button>
          )}
        </span>
      </span>
    </span>
  );
}
