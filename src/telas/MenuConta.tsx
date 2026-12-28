// Menu da conta no rodapé da barra lateral (v8).
// Padrão "menu button" do WAI-ARIA APG: o botão abre um menu; setas/Home/End
// andam entre os itens, Esc fecha e devolve o foco ao botão, Tab fecha.

import { ExternalLink, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { pilhaEsc } from '../lib/util';

export interface ItemConta {
  id: string;
  rotulo: string;
  icone: LucideIcon;
  /** Itens com o mesmo grupo ficam juntos; muda o grupo, entra um separador. */
  grupo: number;
  /** Folha Mais do solicitante: atendimento separado da conta. */
  secao?: 'atendimento' | 'conta';
  /** Link externo (abre em outra aba). */
  href?: string;
  onSelecionar?: () => void;
  ativo?: boolean;
}

export function MenuConta({
  rotuloBotao,
  conteudoBotao,
  cabecalho,
  itens,
}: {
  /** Texto para leitor de tela antes do conteúdo visível (ex.: "Conta:"). */
  rotuloBotao: string;
  conteudoBotao: ReactNode;
  cabecalho?: ReactNode;
  itens: ItemConta[];
}) {
  const id = useId();
  const idBotao = `${id}-botao`;
  const idMenu = `${id}-menu`;
  const [aberto, setAberto] = useState(false);
  /** Qual item recebe o foco ao abrir: primeiro ou último (seta para cima). */
  const [focoInicial, setFocoInicial] = useState<'primeiro' | 'ultimo'>('primeiro');
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);

  const itensDoMenu = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

  useEffect(() => {
    if (!aberto) return;
    const lista = itensDoMenu();
    (focoInicial === 'ultimo' ? lista[lista.length - 1] : lista[0])?.focus();
    // Esc passa pela pilha global: fecha o menu antes de qualquer outra coisa.
    const fechar = () => {
      setAberto(false);
      botao.current?.focus();
    };
    pilhaEsc.push(fechar);
    const aoClicarFora = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('mousedown', aoClicarFora);
    return () => {
      const i = pilhaEsc.lastIndexOf(fechar);
      if (i >= 0) pilhaEsc.splice(i, 1);
      document.removeEventListener('mousedown', aoClicarFora);
    };
  }, [aberto, focoInicial]);

  function abrir(onde: 'primeiro' | 'ultimo') {
    setFocoInicial(onde);
    setAberto(true);
  }

  function aoTeclarBotao(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      abrir(e.key === 'ArrowUp' ? 'ultimo' : 'primeiro');
    }
  }

  function aoTeclarMenu(e: KeyboardEvent<HTMLUListElement>) {
    const lista = itensDoMenu();
    const atual = lista.indexOf(document.activeElement as HTMLElement);
    let alvo: HTMLElement | undefined;
    if (e.key === 'ArrowDown') alvo = lista[(atual + 1) % lista.length];
    else if (e.key === 'ArrowUp') alvo = lista[(atual - 1 + lista.length) % lista.length];
    else if (e.key === 'Home') alvo = lista[0];
    else if (e.key === 'End') alvo = lista[lista.length - 1];
    else if (e.key === 'Tab') setAberto(false);
    if (alvo) {
      e.preventDefault();
      alvo.focus();
    }
  }

  function escolher(item: ItemConta) {
    setAberto(false);
    // Foco volta ao botão antes da ação: um modal aberto por ela devolve o foco aqui.
    botao.current?.focus();
    item.onSelecionar?.();
  }

  return (
    <div className="conta" ref={raiz}>
      <button
        ref={botao}
        id={idBotao}
        type="button"
        className="conta-botao"
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={idMenu}
        onClick={() => (aberto ? setAberto(false) : abrir('primeiro'))}
        onKeyDown={aoTeclarBotao}
      >
        <span className="visualmente-oculto">{rotuloBotao} </span>
        {conteudoBotao}
      </button>
      <div className="conta-popover" hidden={!aberto}>
        {cabecalho && <div className="conta-cabecalho">{cabecalho}</div>}
        <ul ref={menu} id={idMenu} role="menu" aria-labelledby={idBotao} onKeyDown={aoTeclarMenu}>
          {itens.map((item, i) => {
            const Ic = item.icone;
            const separar = i > 0 && itens[i - 1].grupo !== item.grupo;
            return (
              <li key={item.id} role="none" className={separar ? 'conta-item-novo-grupo' : undefined}>
                {item.href ? (
                  <a
                    role="menuitem"
                    tabIndex={-1}
                    href={item.href}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setAberto(false)}
                  >
                    <Ic size={17} className="icone" aria-hidden="true" />
                    <span>{item.rotulo}</span>
                    <ExternalLink size={13} className="conta-externo" aria-hidden="true" />
                    <span className="visualmente-oculto"> (abre em outra aba)</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    aria-current={item.ativo ? 'page' : undefined}
                    className={item.ativo ? 'ativo' : undefined}
                    onClick={() => escolher(item)}
                  >
                    <Ic size={17} className="icone" aria-hidden="true" />
                    <span>{item.rotulo}</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** Os mesmos itens da conta, como lista simples na folha "Mais" do celular (um diálogo). */
export function ListaContaFolha({ itens, onFechar }: { itens: ItemConta[]; onFechar: () => void }) {
  return (
    <ul className="folha-mais-lista">
      {itens.map((item) => {
        const Ic = item.icone;
        return (
          <li key={item.id}>
            {item.href ? (
              <a href={item.href} target="_blank" rel="noreferrer">
                <Ic size={18} className="icone" aria-hidden="true" />
                <span>{item.rotulo}</span>
                <ExternalLink size={13} className="folha-mais-externo" aria-hidden="true" />
                <span className="visualmente-oculto"> (abre em outra aba)</span>
              </a>
            ) : (
              <button
                type="button"
                className={item.ativo ? 'ativo' : ''}
                aria-current={item.ativo ? 'page' : undefined}
                onClick={() => {
                  // Fecha a folha antes: modais abertos pela ação (atalhos, restaurar) não empilham.
                  onFechar();
                  item.onSelecionar?.();
                }}
              >
                <Ic size={18} className="icone" aria-hidden="true" />
                <span>{item.rotulo}</span>
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
