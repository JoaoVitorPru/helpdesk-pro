import { useState, type CSSProperties } from 'react';
import { BookX, ExternalLink, Flame, ListOrdered } from 'lucide-react';
import { GovernancaBase } from './Governanca';
import { ROTA_AJUDA } from '../lib/helpcenter';
import { CATEGORIAS, buscarArtigos, parsearConteudo, type Artigo, type Categoria } from '../lib/domain';
import { buscarArtigosAproximado } from '../lib/assistente';
import { EstadoVazio } from '../componentes';
import { ICONE_CATEGORIA } from '../icones';

/** Artigos que o suporte mais indica — atalho no topo da base. */
const MAIS_CONSULTADOS = [
  'kb-senha-ad',
  'kb-outlook-senha',
  'kb-impressora-offline',
  'kb-wifi-caindo',
  'kb-email-phishing',
  'kb-windows-lento',
];

function CartaoArtigo({
  artigo,
  indice,
  onAbrir,
}: {
  artigo: Artigo;
  indice: number;
  onAbrir: (id: string) => void;
}) {
  const passos = parsearConteudo(artigo.conteudo).filter((b) => b.tipo === 'passo').length;
  const Ic = ICONE_CATEGORIA[artigo.categoria];
  return (
    <li className="entrada-escalonada" style={{ '--i': Math.min(indice, 12) } as CSSProperties}>
      <button type="button" className="cartao-artigo" onClick={() => onAbrir(artigo.id)}>
        <span className="badge status-aberto">
          <Ic size={12} strokeWidth={2.5} className="icone" />
          {artigo.categoria}
        </span>
        <strong>{artigo.titulo}</strong>
        <small className="texto-suave cartao-artigo-passos">
          <ListOrdered size={14} className="icone" />
          {passos} passos
        </small>
      </button>
    </li>
  );
}

export function BaseConhecimento({
  artigos,
  podeGerenciar = false,
  agora,
  onAbrirArtigo,
  onNovoChamado,
  onAuditar,
}: {
  artigos: Artigo[];
  podeGerenciar?: boolean;
  agora: Date;
  onAbrirArtigo: (id: string) => void;
  onNovoChamado: () => void;
  onAuditar?: (detalhe: string) => void;
}) {
  const [aba, setAba] = useState<'artigos' | 'governanca'>('artigos');
  const [termo, setTermo] = useState('');
  const [categoria, setCategoria] = useState<Categoria | 'todas'>('todas');
  // Com termo, busca aproximada: entende sinônimos (internet ≈ rede) e erro de
  // digitação de 1 letra. Sem termo, lista completa por categoria.
  const aproximados = termo.trim() ? buscarArtigosAproximado(artigos, termo, 45) : [];
  const lista = termo.trim()
    ? aproximados
        .filter((r) => categoria === 'todas' || r.artigo.categoria === categoria)
        .map((r) => r.artigo)
    : buscarArtigos(artigos, termo, categoria);
  const motivosBusca = [...new Set(aproximados.flatMap((r) => r.motivos))];
  const usadas = CATEGORIAS.filter((c) => artigos.some((a) => a.categoria === c));
  const semFiltro = !termo.trim() && categoria === 'todas';
  const maisConsultados = MAIS_CONSULTADOS.map((id) => artigos.find((a) => a.id === id)).filter(
    (a): a is Artigo => Boolean(a),
  );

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
        <div className="cabecalho-acoes">
          <a className="botao-secundario" href={ROTA_AJUDA} target="_blank" rel="noreferrer">
            <ExternalLink size={16} className="icone" />
            Central de ajuda pública
          </a>
        </div>
      </header>

      {podeGerenciar && (
        <div className="abas" role="tablist" aria-label="Base de conhecimento">
          <button type="button" role="tab" aria-selected={aba === 'artigos'} className={aba === 'artigos' ? 'ativo' : ''} onClick={() => setAba('artigos')}>
            Artigos
          </button>
          <button type="button" role="tab" aria-selected={aba === 'governanca'} className={aba === 'governanca' ? 'ativo' : ''} onClick={() => setAba('governanca')}>
            Governança
          </button>
        </div>
      )}

      {aba === 'governanca' && podeGerenciar ? (
        <GovernancaBase artigos={artigos} agora={agora} onAbrirArtigo={onAbrirArtigo} onAuditar={onAuditar} />
      ) : (
      <>

      <section className="filtros">
        <input
          id="busca-artigos"
          type="search"
          aria-label="Buscar artigos"
          placeholder="Buscar por problema, programa ou palavra-chave… (entende sinônimos)"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
        />
      </section>

      {motivosBusca.length > 0 && (
        <p className="texto-suave" role="status">
          Busca aproximada: {motivosBusca.join(' · ')}
        </p>
      )}

      <div className="filtros-salvos" role="group" aria-label="Filtrar por categoria">
        <span className={`chip ${categoria === 'todas' ? 'ativo' : ''}`}>
          <button type="button" onClick={() => setCategoria('todas')} aria-pressed={categoria === 'todas'}>
            Todas<span className="chip-contador">{artigos.length}</span>
          </button>
        </span>
        {usadas.map((c) => {
          const Ic = ICONE_CATEGORIA[c];
          const qtd = artigos.filter((a) => a.categoria === c).length;
          return (
            <span key={c} className={`chip ${categoria === c ? 'ativo' : ''}`}>
              <button
                type="button"
                onClick={() => setCategoria(categoria === c ? 'todas' : c)}
                aria-pressed={categoria === c}
              >
                <Ic size={13} className="icone" /> {c}
                <span className="chip-contador">{qtd}</span>
              </button>
            </span>
          );
        })}
      </div>

      {lista.length === 0 ? (
        <section className="painel">
          <EstadoVazio
            icone={BookX}
            titulo="Nenhum artigo encontrado"
            texto="Tente outras palavras ou outra categoria. Se não achar a solução, abra um chamado que a equipe ajuda."
            acao={{ rotulo: 'Abrir um chamado', onClick: onNovoChamado }}
          />
        </section>
      ) : semFiltro ? (
        <>
          {maisConsultados.length > 0 && (
            <section className="grupo-artigos" aria-label="Mais consultados">
              <h2 className="grupo-artigos-titulo">
                <Flame size={17} className="icone" /> Mais consultados
              </h2>
              <ul className="grade-artigos">
                {maisConsultados.map((a, i) => (
                  <CartaoArtigo key={a.id} artigo={a} indice={i} onAbrir={onAbrirArtigo} />
                ))}
              </ul>
            </section>
          )}
          {usadas.map((c) => {
            const doGrupo = lista.filter((a) => a.categoria === c);
            const Ic = ICONE_CATEGORIA[c];
            return (
              <section key={c} className="grupo-artigos" aria-label={c}>
                <h2 className="grupo-artigos-titulo">
                  <Ic size={17} className="icone" /> {c}
                  <span className="chip-contador">{doGrupo.length}</span>
                </h2>
                <ul className="grade-artigos">
                  {doGrupo.map((a, i) => (
                    <CartaoArtigo key={a.id} artigo={a} indice={i} onAbrir={onAbrirArtigo} />
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      ) : (
        <ul className="grade-artigos">
          {lista.map((a, i) => (
            <CartaoArtigo key={a.id} artigo={a} indice={i} onAbrir={onAbrirArtigo} />
          ))}
        </ul>
      )}
      </>
      )}
    </>
  );
}
