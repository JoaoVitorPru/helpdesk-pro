import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  ROTULO_NOTA,
  ROTULO_PRIORIDADE,
  ROTULO_SLA,
  ROTULO_STATUS,
  estadoSla,
  parsearConteudo,
  tempoRestanteSla,
  validarImagem,
  type Anexo,
  type Artigo,
  type Chamado,
  type Prioridade,
  type Status,
} from './lib/domain';
import { pilhaEsc } from './lib/util';

// ---------------------------------------------------------------------------
// Ícones (SVG simples, decorativos)
// ---------------------------------------------------------------------------

const CAMINHOS: Record<string, string> = {
  dashboard: 'M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6v-9h-6v9Zm0-16v5h6V4h-6Z',
  chamados: 'M4 6h16M4 12h16M4 18h10',
  novo: 'M12 5v14M5 12h14',
  livro: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Zm0 13a3 3 0 0 1 3-3h11',
  busca: 'm20 20-4.2-4.2M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13Z',
  sol: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-14v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4',
  lua: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z',
  sair: 'M10 5H5v14h5M15 8l4 4-4 4M9 12h10',
};

export function Icone({ nome }: { nome: keyof typeof CAMINHOS }) {
  return (
    <svg
      className="icone"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={CAMINHOS[nome]} />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Badges
// ---------------------------------------------------------------------------

export function BadgePrioridade({ prioridade }: { prioridade: Prioridade }) {
  return <span className={`badge prioridade-${prioridade}`}>{ROTULO_PRIORIDADE[prioridade]}</span>;
}

export function BadgeStatus({ status }: { status: Status }) {
  return <span className={`badge status-${status}`}>{ROTULO_STATUS[status]}</span>;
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
    caixa.current?.focus();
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
          <button type="button" className="modal-fechar" aria-label="Fechar" onClick={onFechar}>
            ×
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
  const intro = blocos.filter((b) => b.tipo === 'texto');
  return (
    <article className="artigo">
      <span className="badge status-aberto">{artigo.categoria}</span>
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
      {onAbrirChamado && (
        <footer className="artigo-rodape">
          <span className="texto-suave">Seguiu os passos e o problema continua?</span>
          <button type="button" className="botao-primario" onClick={onAbrirChamado}>
            Abrir um chamado
          </button>
        </footer>
      )}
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
            onMouseEnter={() => setPassando(n)}
            onFocus={() => setPassando(n)}
            onBlur={() => setPassando(0)}
            onClick={() => onAvaliar?.(n)}
          >
            ★
          </button>
        ) : (
          <span key={n} className={`estrela ${n <= valor ? 'cheia' : ''}`} aria-hidden="true">
            ★
          </span>
        ),
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Anexos de imagem
// ---------------------------------------------------------------------------

export function SeletorImagens({
  anexos,
  onChange,
  enviar,
  rotulo = 'Anexar imagem',
  max = 3,
}: {
  anexos: Anexo[];
  onChange: (lista: Anexo[]) => void;
  enviar: (arquivo: File) => Promise<Anexo>;
  rotulo?: string;
  max?: number;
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
    if (anexos.length + arquivos.length > max) {
      setErro(`Você pode anexar até ${max} imagens.`);
      return;
    }
    for (const a of arquivos) {
      const problema = validarImagem(a);
      if (problema) {
        setErro(problema);
        return;
      }
    }
    setEnviando(true);
    try {
      const novos: Anexo[] = [];
      for (const a of arquivos) novos.push(await enviar(a));
      onChange([...anexos, ...novos]);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível anexar a imagem.');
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
          accept="image/*"
          multiple
          className="anexador-input"
          onChange={escolher}
        />
        <label htmlFor={idEntrada} className="botao-secundario botao-pequeno anexador-botao">
          {enviando ? 'Enviando…' : rotulo}
        </label>
        <small className="texto-suave">Só imagens, até 5 MB cada (máx. {max}).</small>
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
              <img src={a.url} alt={`Pré-visualização de ${a.nome}`} />
              <button
                type="button"
                aria-label={`Remover ${a.nome}`}
                onClick={() => onChange(anexos.filter((x) => x.id !== a.id))}
              >
                ×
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
            <button type="button" className="miniatura-botao" onClick={() => setAberto(a)} aria-label={`Ampliar imagem ${a.nome}`}>
              <img src={a.url} alt={a.nome} loading="lazy" />
            </button>
          </li>
        ))}
      </ul>
      {aberto && (
        <Modal titulo={aberto.nome} onFechar={() => setAberto(null)} largo>
          <img className="imagem-ampliada" src={aberto.url} alt={aberto.nome} />
        </Modal>
      )}
    </>
  );
}
