import { useId, useMemo, useState } from 'react';
import { buscaGlobal, type Artigo, type Chamado, type ResultadoBusca } from '../lib/domain';
import { Modal } from '../componentes';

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
  const resultados = useMemo(() => buscaGlobal(chamados, artigos, termo), [chamados, artigos, termo]);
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
        autoFocus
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
              {r.tipo === 'chamado' ? 'Chamado' : 'Artigo'}
            </span>
            <span>
              <strong>{r.titulo}</strong>
              <small className="texto-suave bloco">{r.detalhe}</small>
            </span>
          </li>
        ))}
      </ul>
      {termo.trim() && resultados.length === 0 && <p className="vazio">Nada encontrado para “{termo.trim()}”.</p>}
      {!termo.trim() && (
        <p className="texto-suave dica-busca">Digite para buscar. Use ↑ ↓ para navegar e Enter para abrir.</p>
      )}
    </Modal>
  );
}
