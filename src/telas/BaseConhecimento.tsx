import { useState, type CSSProperties } from 'react';
import { BookX, ListOrdered } from 'lucide-react';
import { CATEGORIAS, buscarArtigos, parsearConteudo, type Artigo, type Categoria } from '../lib/domain';
import { EstadoVazio } from '../componentes';
import { ICONE_CATEGORIA } from '../icones';

export function BaseConhecimento({
  artigos,
  onAbrirArtigo,
  onNovoChamado,
}: {
  artigos: Artigo[];
  onAbrirArtigo: (id: string) => void;
  onNovoChamado: () => void;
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
            Soluções passo a passo para os problemas mais comuns — tente antes de abrir um chamado.{' '}
            <strong className="contagem-fila">{lista.length}</strong> {lista.length === 1 ? 'artigo' : 'artigos'}.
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
          <EstadoVazio
            icone={BookX}
            titulo="Nenhum artigo encontrado"
            texto="Tente outras palavras ou outra categoria. Se não achar a solução, abra um chamado que a equipe ajuda."
            acao={{ rotulo: 'Abrir um chamado', onClick: onNovoChamado }}
          />
        </section>
      ) : (
        <ul className="grade-artigos">
          {lista.map((a, i) => {
            const passos = parsearConteudo(a.conteudo).filter((b) => b.tipo === 'passo').length;
            const Ic = ICONE_CATEGORIA[a.categoria];
            return (
              <li key={a.id} className="entrada-escalonada" style={{ '--i': Math.min(i, 12) } as CSSProperties}>
                <button type="button" className="cartao-artigo" onClick={() => onAbrirArtigo(a.id)}>
                  <span className="badge status-aberto">
                    <Ic size={12} strokeWidth={2.5} className="icone" />
                    {a.categoria}
                  </span>
                  <strong>{a.titulo}</strong>
                  <small className="texto-suave cartao-artigo-passos">
                    <ListOrdered size={14} className="icone" />
                    {passos} passos
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
