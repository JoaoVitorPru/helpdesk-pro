import { useState } from 'react';
import { ArrowLeft, BookX, ExternalLink, Search } from 'lucide-react';
import { GovernancaBase } from './Governanca';
import { ROTA_AJUDA } from '../lib/helpcenter';
import { CATEGORIAS, buscarArtigos, type Artigo, type Categoria } from '../lib/domain';
import { buscarArtigosAproximado } from '../lib/assistente';
import { EstadoVazio, TituloComSelo } from '../componentes';

/** id estável do grupo, para a âncora de categoria rolar até ele. */
const idDoGrupo = (c: Categoria) =>
  `base-grupo-${c
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')}`;

function ListaTitulos({
  artigos,
  comCategoria = false,
  onAbrir,
}: {
  artigos: Artigo[];
  /** Só na busca (lista misturada); dentro do grupo a categoria já é o título. */
  comCategoria?: boolean;
  onAbrir: (id: string) => void;
}) {
  return (
    <ul className="base-lista">
      {artigos.map((a) => (
        <li key={a.id}>
          <button type="button" className="base-item" onClick={() => onAbrir(a.id)}>
            <span className="base-item-titulo">{a.titulo}</span>
            {comCategoria && <span className="base-item-categoria">{a.categoria}</span>}
          </button>
        </li>
      ))}
    </ul>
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
  const [vista, setVista] = useState<'artigos' | 'governanca'>('artigos');
  const [termo, setTermo] = useState('');
  const comTermo = Boolean(termo.trim());
  // Com termo, busca aproximada: entende sinônimos (internet ≈ rede) e erro de
  // digitação de 1 letra. Sem termo, lista completa agrupada por categoria.
  const aproximados = comTermo ? buscarArtigosAproximado(artigos, termo, 45) : [];
  const lista = comTermo ? aproximados.map((r) => r.artigo) : buscarArtigos(artigos, '', 'todas');
  const motivosBusca = [...new Set(aproximados.flatMap((r) => r.motivos))];
  const usadas = CATEGORIAS.filter((c) => artigos.some((a) => a.categoria === c));

  function irParaCategoria(c: Categoria) {
    const titulo = document.getElementById(`${idDoGrupo(c)}-titulo`);
    titulo?.scrollIntoView({ block: 'start' });
    titulo?.focus({ preventScroll: true });
  }

  if (vista === 'governanca' && podeGerenciar) {
    return (
      <>
        <button type="button" className="link-voltar" onClick={() => setVista('artigos')}>
          <ArrowLeft size={16} className="icone" />
          Voltar aos artigos
        </button>
        <header className="cabecalho">
          <div>
            <TituloComSelo
              titulo="Governança da base"
              explicacao="Números de exemplo somados ao que for lido e votado na central de ajuda pública neste navegador. Em produção, iriam para o banco (supabase/v4.sql)."
            />
          </div>
        </header>
        <GovernancaBase artigos={artigos} agora={agora} onAbrirArtigo={onAbrirArtigo} onAuditar={onAuditar} />
      </>
    );
  }

  return (
    <div className="base">
      <header className="cabecalho base-cabecalho">
        <h1>Base de conhecimento</h1>
        {podeGerenciar && (
          <button type="button" className="link-acao base-gov-link" onClick={() => setVista('governanca')}>
            Governança da base
          </button>
        )}
      </header>

      <section className="base-busca" aria-label="Buscar na base">
        <label className="base-busca-campo">
          <Search size={20} aria-hidden="true" />
          <input
            maxLength={120}
            id="busca-artigos"
            type="search"
            aria-label="Buscar artigos"
            placeholder="Ex.: impressora offline"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
          />
        </label>
        <p className="base-busca-apoio" aria-live="polite">
          {comTermo
            ? `${lista.length} ${lista.length === 1 ? 'artigo encontrado' : 'artigos encontrados'}`
            : `${artigos.length} artigos em ${usadas.length} categorias`}
          {motivosBusca.length > 0 && <> · Busca aproximada: {motivosBusca.join(' · ')}</>}
        </p>
      </section>

      {lista.length === 0 ? (
        <EstadoVazio
          icone={BookX}
          titulo="Nenhum artigo encontrado"
          texto="Tente outras palavras. Se não achar a solução, abra um chamado que a equipe ajuda."
          acao={{ rotulo: 'Abrir um chamado', onClick: onNovoChamado }}
        />
      ) : comTermo ? (
        <ListaTitulos artigos={lista} comCategoria onAbrir={onAbrirArtigo} />
      ) : (
        <>
          <nav className="base-categorias" aria-label="Categorias">
            <ul>
              {usadas.map((c) => (
                <li key={c}>
                  <button type="button" className="base-categoria-link" onClick={() => irParaCategoria(c)}>
                    {c}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="base-grupos">
            {usadas.map((c) => (
              <section key={c} className="base-grupo" aria-labelledby={`${idDoGrupo(c)}-titulo`}>
                <h2 id={`${idDoGrupo(c)}-titulo`} tabIndex={-1}>
                  {c}
                </h2>
                <ListaTitulos artigos={lista.filter((a) => a.categoria === c)} onAbrir={onAbrirArtigo} />
              </section>
            ))}
          </div>
        </>
      )}

      <footer className="base-rodape">
        <a className="link-acao" href={ROTA_AJUDA} target="_blank" rel="noreferrer">
          Central de ajuda pública
          <ExternalLink size={14} className="icone" aria-hidden="true" />
        </a>
      </footer>
    </div>
  );
}
