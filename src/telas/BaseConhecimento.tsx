import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookX, ExternalLink, Search } from 'lucide-react';
import { GovernancaBase } from './Governanca';
import { ROTA_AJUDA } from '../lib/helpcenter';
import { CATEGORIAS, buscarArtigos, type Artigo, type Categoria } from '../lib/domain';
import { buscarArtigosAproximado } from '../lib/assistente';
import type { DadosOnda3 } from '../lib/onda3';
import type { Chamado } from '../lib/domain';
import type { Empresa } from '../lib/empresas';
import { EstadoVazio, TituloComSelo } from '../componentes';

/** Categoria na língua de quem pede (o dado continua o mesmo). */
const ROTULO_CATEGORIA_SIMPLES: Partial<Record<Categoria, string>> = {
  'Active Directory': 'Senha e acesso à rede (Active Directory)',
};
const rotuloCategoria = (c: Categoria, simples: boolean) =>
  simples ? (ROTULO_CATEGORIA_SIMPLES[c] ?? c) : c;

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
  simples = false,
  onAbrir,
}: {
  artigos: Artigo[];
  /** Só na busca (lista misturada); dentro do grupo a categoria já é o título. */
  comCategoria?: boolean;
  /** Solicitante: categoria explicada, sem jargão solto. */
  simples?: boolean;
  onAbrir: (id: string) => void;
}) {
  return (
    <ul className="base-lista">
      {artigos.map((a) => (
        <li key={a.id}>
          <button type="button" className="base-item" onClick={() => onAbrir(a.id)}>
            <span className="base-item-titulo">{a.titulo}</span>
            {comCategoria && <span className="base-item-categoria">{rotuloCategoria(a.categoria, simples)}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function BaseConhecimento({
  artigos,
  podeGerenciar = false,
  podeEditar = false,
  agora,
  onAbrirArtigo,
  onNovoChamado,
  onAuditar,
  dadosOnda3,
  chamados = [],
  empresas = [],
  usuarioNome = '',
  abrirGovernanca = 0,
  onSalvarOnda3,
  onBuscaSemResultado,
}: {
  artigos: Artigo[];
  podeGerenciar?: boolean;
  podeEditar?: boolean;
  agora: Date;
  onAbrirArtigo: (id: string) => void;
  onNovoChamado: () => void;
  onAuditar?: (detalhe: string) => void;
  dadosOnda3?: DadosOnda3;
  chamados?: Chamado[];
  empresas?: Empresa[];
  usuarioNome?: string;
  /** Sinal externo (ex.: rascunho criado no chamado) para abrir a governança. */
  abrirGovernanca?: number;
  onSalvarOnda3?: (dados: DadosOnda3, detalhe: string) => void;
  onBuscaSemResultado?: (termo: string) => void;
}) {
  const [vista, setVista] = useState<'artigos' | 'governanca'>(
    abrirGovernanca > 0 && podeGerenciar ? 'governanca' : 'artigos',
  );
  const [termo, setTermo] = useState('');
  const comTermo = Boolean(termo.trim());
  // Com termo, busca aproximada: entende sinônimos (internet ≈ rede) e erro de
  // digitação de 1 letra. Sem termo, lista completa agrupada por categoria.
  const aproximados = comTermo ? buscarArtigosAproximado(artigos, termo, 45) : [];
  const lista = comTermo ? aproximados.map((r) => r.artigo) : buscarArtigos(artigos, '', 'todas');
  const motivosBusca = [...new Set(aproximados.flatMap((r) => r.motivos))];
  const usadas = CATEGORIAS.filter((c) => artigos.some((a) => a.categoria === c));

  // Rascunho criado a partir de um chamado: cai direto na governança
  // (ajuste durante a renderização, como o hub automático do App).
  const [sinalAnterior, setSinalAnterior] = useState(abrirGovernanca);
  if (abrirGovernanca !== sinalAnterior) {
    setSinalAnterior(abrirGovernanca);
    if (podeGerenciar) setVista('governanca');
  }

  // Busca interna sem resultado entra na governança (uma vez por termo,
  // depois de a pessoa parar de digitar).
  const registrados = useRef(new Set<string>());
  useEffect(() => {
    const t = termo.trim();
    if (t.length < 3 || lista.length > 0 || registrados.current.has(t.toLowerCase())) return;
    const timer = setTimeout(() => {
      registrados.current.add(t.toLowerCase());
      onBuscaSemResultado?.(t);
    }, 900);
    return () => clearTimeout(timer);
  }, [termo, lista.length, onBuscaSemResultado]);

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
              explicacao="Números de exemplo da demonstração, somados ao que for lido e votado neste navegador. Voto de quem está logado também fica salvo na conta."
            />
          </div>
        </header>
        <GovernancaBase
          artigos={artigos}
          agora={agora}
          onAbrirArtigo={onAbrirArtigo}
          onAuditar={onAuditar}
          dados={dadosOnda3}
          chamados={chamados}
          empresas={empresas}
          podeEditar={podeEditar}
          usuarioNome={usuarioNome}
          onSalvar={onSalvarOnda3}
        />
      </>
    );
  }

  return (
    <div className="base">
      <header className="cabecalho base-cabecalho">
        <h1>{podeGerenciar || podeEditar ? 'Base de conhecimento' : 'Ajuda'}</h1>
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
        <ListaTitulos artigos={lista} comCategoria simples={!(podeGerenciar || podeEditar)} onAbrir={onAbrirArtigo} />
      ) : (
        <>
          <nav className="base-categorias" aria-label="Categorias">
            <ul>
              {usadas.map((c) => (
                <li key={c}>
                  <button type="button" className="base-categoria-link" onClick={() => irParaCategoria(c)}>
                    {rotuloCategoria(c, !(podeGerenciar || podeEditar))}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="base-grupos">
            {usadas.map((c) => (
              <section key={c} className="base-grupo" aria-labelledby={`${idDoGrupo(c)}-titulo`}>
                <h2 id={`${idDoGrupo(c)}-titulo`} tabIndex={-1}>
                  {rotuloCategoria(c, !(podeGerenciar || podeEditar))}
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
