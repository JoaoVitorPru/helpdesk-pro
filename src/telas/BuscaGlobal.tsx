import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { BookOpen, SearchX, Ticket } from 'lucide-react';
import { buscaGlobal, type Artigo, type Chamado, type ResultadoBusca } from '../lib/domain';
import { EstadoVazio, Modal } from '../componentes';

export function BuscaGlobal({
  chamados,
  artigos,
  onFechar,
  onEscolher,
}: {
  chamados: Chamado[];
  artigos: Artigo[];
  onFechar: () => void;
  onEscolher: (r: ResultadoBusca) => void;
}) {
  const [termo, setTermo] = useState('');
  const [indice, setIndice] = useState(0);
  const idLista = useId();
  const [termoDebounced, setTermoDebounced] = useState('');
  useEffect(() => { const t = setTimeout(() => setTermoDebounced(termo), 150); return () => clearTimeout(t); }, [termo]);
  const resultados = useMemo(() => buscaGlobal(chamados, artigos, termoDebounced), [chamados, artigos, termoDebounced]);
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => { campo.current?.focus(); }, []);
  const ativo = Math.min(indice, Math.max(0, resultados.length - 1));

  function aoTeclar(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndice((ativo + 1) % Math.max(1, resultados.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndice((ativo - 1 + resultados.length) % Math.max(1, resultados.length));
    } else if (e.key === 'Enter' && resultados[ativo]) {
      e.preventDefault();
      onEscolher(resultados[ativo]);
    }
  }

  return (
    <Modal titulo="Busca rápida" onFechar={onFechar}>
      <input
        ref={campo}
        data-autofocus
        autoFocus
        maxLength={120}
        type="search"
        role="combobox"
        aria-expanded={resultados.length > 0}
        aria-controls={idLista}
        aria-activedescendant={resultados[ativo] ? `${idLista}-${ativo}` : undefined}
        aria-label="Buscar chamados e artigos"
        placeholder="Código, título do chamado ou artigo…"
        value={termo}
        onChange={(e) => {
          setTermo(e.target.value);
          setIndice(0);
        }}
        onKeyDown={aoTeclar}
      />
      <ul id={idLista} role="listbox" className="resultados-busca" aria-label="Resultados">
        {resultados.map((r, i) => (
          <li
            key={`${r.tipo}-${r.id}`}
            id={`${idLista}-${i}`}
            role="option"
            aria-selected={i === ativo}
            className={i === ativo ? 'ativo' : ''}
            onMouseEnter={() => setIndice(i)}
            onClick={() => onEscolher(r)}
          >
            <span className={`badge ${r.tipo === 'chamado' ? 'status-aberto' : 'status-resolvido'}`}>
              {r.tipo === 'chamado' ? <Ticket size={12} className="icone" /> : <BookOpen size={12} className="icone" />}
              {r.tipo === 'chamado' ? 'Chamado' : 'Artigo'}
            </span>
            <span>
              <strong>{r.titulo}</strong>
              <small className="texto-suave bloco">{r.detalhe}</small>
            </span>
          </li>
        ))}
      </ul>
      {termo.trim() && resultados.length === 0 && (
        <EstadoVazio
          compacto
          icone={SearchX}
          titulo={`Nada encontrado para “${termo.trim()}”`}
          texto="Busque pelo código (CH-1048), parte do título ou o nome de um artigo."
        />
      )}
      {!termo.trim() && (
        <p className="texto-suave dica-busca">Digite para buscar. Use ↑ ↓ para navegar e Enter para abrir.</p>
      )}
    </Modal>
  );
}
