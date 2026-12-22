import { useState } from 'react';
import { CATEGORIAS, buscarArtigos, parsearConteudo, type Artigo, type Categoria } from '../lib/domain';

export function BaseConhecimento({
  artigos,
  onAbrirArtigo,
}: {
  artigos: Artigo[];
  onAbrirArtigo: (id: string) => void;
}) {
  const [termo, setTermo] = useState('');
  const [categoria, setCategoria] = useState<Categoria | 'todas'>('todas');
  const lista = buscarArtigos(artigos, termo, categoria);
  const usadas = CATEGORIAS.filter((c) => artigos.some((a) => a.categoria === c));

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Base de conhecimento</h1>
          <p className="texto-suave">
            Soluções passo a passo para os problemas mais comuns — tente antes de abrir um chamado.
          </p>
        </div>
      </header>

      <section className="filtros">
        <input
          id="busca-artigos"
          type="search"
          aria-label="Buscar artigos"
          placeholder="Buscar por problema, programa ou palavra-chave…"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
        />
        <select
          aria-label="Filtrar por categoria"
          value={categoria}
          onChange={(e) => setCategoria(e.target.value as Categoria | 'todas')}
        >
          <option value="todas">Todas as categorias</option>
          {usadas.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </section>

      {lista.length === 0 ? (
        <section className="painel">
          <p className="vazio">Nenhum artigo encontrado. Tente outras palavras ou abra um chamado.</p>
        </section>
      ) : (
        <ul className="grade-artigos">
          {lista.map((a) => {
            const passos = parsearConteudo(a.conteudo).filter((b) => b.tipo === 'passo').length;
            return (
              <li key={a.id}>
                <button type="button" className="cartao-artigo" onClick={() => onAbrirArtigo(a.id)}>
                  <span className="badge status-aberto">{a.categoria}</span>
                  <strong>{a.titulo}</strong>
                  <small className="texto-suave">{passos} passos</small>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
