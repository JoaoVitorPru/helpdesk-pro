import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Eye, Moon, Search, Sun, ThumbsDown, ThumbsUp } from 'lucide-react';
import { ARTIGOS } from '../lib/artigos';
import { CATEGORIAS, buscarArtigos, type Artigo, type Categoria } from '../lib/domain';
import { buscarArtigosAproximado } from '../lib/assistente';
import { governanca, guardarContextoArtigo, hashDoArtigo, percentualUtil, registrarVisualizacao, registrarVoto } from '../lib/helpcenter';
import { carregarParte, salvarParte } from '../lib/operacao';
import { carregarEstatisticas, salvarEstatisticas } from '../lib/estatisticasAjuda';
import { artigosEfetivos, registrarBuscaSemResultado } from '../lib/onda3';
import { carregarVotosAjuda, gravarVotosAjuda, salvarTema, temaInicial, type EscopoPessoa, type Tema, type VotosAjuda } from '../lib/armazenamento';
import { ArtigoLeitura, EstadoVazio, MarcaIcone, Modal } from '../componentes';
import { WidgetChat, useConversasPublicas } from './Chat';
import { registrarBuscaPublicaNoBanco } from '../lib/sincronizacao';
import { escopoVotosAtual, registrarVotoArtigoBanco } from '../lib/pessoalSync';

const CHAVE_VISTOS = 'helpdesk-pro-ajuda-vistos';

function lerSet(chave: string, armazenamento: Storage): Set<string> {
  try {
    return new Set(JSON.parse(armazenamento.getItem(chave) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

function ListaArtigos({ artigos, comCategoria = false }: { artigos: Artigo[]; comCategoria?: boolean }) {
  return (
    <ul className="ajuda-lista">
      {artigos.map((a) => (
        <li key={a.id}>
          <a href={hashDoArtigo(a.id)} className="ajuda-item">
            <strong>{a.titulo}</strong>
            {comCategoria && <small>{a.categoria}</small>}
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * Central de ajuda pública (#/ajuda), sem login: busca nos artigos, leitura,
 * "isso resolveu?" e contagem de visualizações (uma por artigo por sessão).
 */
export function CentralAjuda({ artigoId }: { artigoId?: string }) {
  const [tema, setTema] = useState<Tema>(temaInicial);
  const [termo, setTermo] = useState('');
  const [categoria, setCategoria] = useState<Categoria | 'todas'>('todas');
  const [stats, setStats] = useState(() => carregarEstatisticas());
  // Voto é por escopo+pessoa (conta/demo/público), resolvido ao abrir:
  // votar numa conta não bloqueia o voto de outra pessoa neste navegador.
  const [escopoVoto, setEscopoVoto] = useState<EscopoPessoa | null>(null);
  const [votos, setVotos] = useState<VotosAjuda>({});
  useEffect(() => {
    let ativo = true;
    escopoVotosAtual().then((escopo) => {
      if (!ativo) return;
      setEscopoVoto(escopo);
      setVotos(carregarVotosAjuda(escopo));
    }).catch(() => undefined);
    return () => { ativo = false; };
  }, []);
  // Artigos publicados no app (onda 3) valem aqui também; rascunho, arquivado
  // e artigo de uma empresa só não aparecem na central pública.
  const [onda3, setOnda3] = useState(() => carregarParte('demo', 'onda3'));
  const artigosPublicos = useMemo(
    () => artigosEfetivos(ARTIGOS, onda3.artigos, { publico: true }),
    [onda3.artigos],
  );
  const artigo = artigoId ? artigosPublicos.find((a) => a.id === artigoId) ?? null : null;
  const [chatAberto, setChatAberto] = useState(false);
  const [conversas, atualizarConversas] = useConversasPublicas();

  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    salvarTema(tema);
  }, [tema]);

  useEffect(() => {
    document.title = artigo ? `${artigo.titulo} · Central de ajuda` : 'Central de ajuda · HelpDesk Pro';
    return () => {
      document.title = 'HelpDesk Pro';
    };
  }, [artigo]);

  // Uma visualização por artigo por sessão do navegador (recarregar não infla o número).
  useEffect(() => {
    if (!artigo) return;
    const vistos = lerSet(CHAVE_VISTOS, sessionStorage);
    if (vistos.has(artigo.id)) return;
    vistos.add(artigo.id);
    sessionStorage.setItem(CHAVE_VISTOS, JSON.stringify([...vistos]));
    setStats((atual) => {
      const novo = registrarVisualizacao(atual, artigo.id);
      salvarEstatisticas(novo);
      return novo;
    });
    window.scrollTo({ top: 0 });
  }, [artigo]);

  // Busca aproximada com termo: sinônimos e erro de digitação de 1 letra.
  const aproximados = useMemo(
    () => (termo.trim() ? buscarArtigosAproximado(artigosPublicos, termo, 45) : []),
    [termo, artigosPublicos],
  );
  const lista = useMemo(
    () =>
      termo.trim()
        ? aproximados
            .filter((r) => categoria === 'todas' || r.artigo.categoria === categoria)
            .map((r) => r.artigo)
        : buscarArtigos(artigosPublicos, termo, categoria),
    [termo, categoria, aproximados, artigosPublicos],
  );
  const motivosBusca = [...new Set(aproximados.flatMap((r) => r.motivos))];
  const usadas = CATEGORIAS.filter((c) => artigosPublicos.some((a) => a.categoria === c));

  // Busca pública sem resultado: registra para a governança da base
  // (neste navegador), uma vez por termo depois de parar de digitar.
  const registrados = useRef(new Set<string>());
  useEffect(() => {
    const t = termo.trim();
    if (t.length < 3 || lista.length > 0 || registrados.current.has(t.toLowerCase())) return;
    const timer = setTimeout(() => {
      registrados.current.add(t.toLowerCase());
      // Logado, a busca pública também entra na pauta do banco (RPC v12);
      // sem login fica só neste navegador — anon não escreve no banco.
      void registrarBuscaPublicaNoBanco(t);
      setOnda3((atual) => {
        const novo = { ...atual, buscasSemResultado: registrarBuscaSemResultado(atual.buscasSemResultado, t, 'publica') };
        salvarParte('demo', 'onda3', novo);
        return novo;
      });
    }, 900);
    return () => clearTimeout(timer);
  }, [termo, lista.length]);
  // Os 6 mais lidos (contagem de exemplo + visualizações deste navegador). O resto, pela busca ou categoria.
  const [abertaEm] = useState(() => new Date());
  const maisConsultados = useMemo(
    () => governanca(artigosPublicos, stats, abertaEm, 6).maisVistos.map((l) => l.artigo),
    [stats, abertaEm, artigosPublicos],
  );
  const semFiltro = !termo.trim() && categoria === 'todas';

  function votar(util: boolean) {
    if (!artigo || !escopoVoto || votos[artigo.id]) return;
    const novo = registrarVoto(stats, artigo.id, util);
    setStats(novo);
    salvarEstatisticas(novo);
    const v: VotosAjuda = { ...votos, [artigo.id]: util ? 'sim' : 'nao' };
    setVotos(v);
    gravarVotosAjuda(escopoVoto, v);
    void registrarVotoArtigoBanco(artigo.id, util);
    // Não resolveu: o artigo tentado vai para a descrição do Novo chamado.
    if (!util) guardarContextoArtigo(sessionStorage, artigo.titulo);
  }

  const votoDado = artigo ? (votos[artigo.id] ?? null) : null;
  const estat = artigo ? stats[artigo.id] : undefined;

  return (
    <div className="ajuda">
      <header className="ajuda-topo">
        <a className="ajuda-marca" href={hashDoArtigo()}>
          <MarcaIcone />
          <span>
            <strong>Central de ajuda</strong>
            <small>HelpDesk Pro · Suporte de TI</small>
          </span>
        </a>
        <div className="ajuda-topo-acoes">
          <button
            type="button"
            className="botao-icone ajuda-tema"
            onClick={() => setTema(tema === 'escuro' ? 'claro' : 'escuro')}
            aria-label={tema === 'escuro' ? 'Mudar para o tema claro' : 'Mudar para o tema escuro'}
          >
            {tema === 'escuro' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <a className="botao-secundario" href="./#">
            Entrar
          </a>
        </div>
      </header>

      <main className="ajuda-conteudo" id="conteudo">
        {artigo ? (
          <article className="ajuda-artigo">
            <a className="link-voltar" href={hashDoArtigo()}>
              <ArrowLeft size={16} className="icone" />
              Todos os artigos
            </a>
            <h1>{artigo.titulo}</h1>
            <p className="texto-suave ajuda-meta">
              <Eye size={14} aria-hidden="true" /> {estat?.visualizacoes ?? 0} visualizações
              {percentualUtil(estat) !== null && ` · ${Math.round(percentualUtil(estat)!)}% disseram que resolveu`}
              {' · números de exemplo da demonstração'}
            </p>
            <ArtigoLeitura artigo={artigo} />
            <section className="ajuda-voto" aria-labelledby="titulo-voto">
              {votoDado ? (
                <div role="status">
                  <h2 id="titulo-voto">{votoDado === 'nao' ? 'Obrigado por avisar.' : 'Que bom que resolveu!'}</h2>
                  {votoDado === 'nao' ? (
                    <p>
                      Vamos revisar este artigo. Se o problema continua, abra um chamado: a descrição já começa
                      contando que você tentou este guia.{' '}
                      <a href="./#/novo" onClick={() => guardarContextoArtigo(sessionStorage, artigo.titulo)}>
                        Entrar e abrir chamado
                      </a>
                    </p>
                  ) : (
                    <p className="texto-suave">Seu voto ajuda a equipe a saber quais artigos funcionam.</p>
                  )}
                </div>
              ) : (
                <>
                  <h2 id="titulo-voto">Isso resolveu seu problema?</h2>
                  <div className="ajuda-voto-botoes">
                    <button type="button" className="botao-secundario" disabled={!escopoVoto} onClick={() => votar(true)}>
                      <ThumbsUp size={16} className="icone" /> Sim, resolveu
                    </button>
                    <button type="button" className="botao-secundario" disabled={!escopoVoto} onClick={() => votar(false)}>
                      <ThumbsDown size={16} className="icone" /> Não resolveu
                    </button>
                  </div>
                </>
              )}
            </section>
          </article>
        ) : (
          <>
            <section className="ajuda-hero">
              <h1>Como podemos ajudar?</h1>
              <label className="ajuda-busca">
                <Search size={20} aria-hidden="true" />
                <input maxLength={120}
                  type="search"
                  aria-label="Buscar na central de ajuda"
                  placeholder="Ex.: impressora offline"
                  value={termo}
                  onChange={(e) => setTermo(e.target.value)}
                />
              </label>
              <p className="ajuda-contagem" aria-live="polite">
                {semFiltro
                  ? `${artigosPublicos.length} artigos em ${usadas.length} categorias`
                  : lista.length > 0 && buscarArtigos(artigosPublicos, termo, categoria).length === 0
                    ? `Nenhum artigo com todas essas palavras — ${lista.length} parecido${lista.length === 1 ? '' : 's'}:`
                    : `${lista.length} ${lista.length === 1 ? 'artigo' : 'artigos'}`}
                {motivosBusca.length > 0 && <> · Busca aproximada: {motivosBusca.join(' · ')}</>}
              </p>
            </section>

            {semFiltro ? (
              <div className="ajuda-inicio">
                <section aria-labelledby="ajuda-mais-titulo">
                  <h2 id="ajuda-mais-titulo">Mais consultados</h2>
                  <ListaArtigos artigos={maisConsultados} />
                </section>
                <nav aria-labelledby="ajuda-cat-titulo" className="ajuda-categorias">
                  <h2 id="ajuda-cat-titulo">Categorias</h2>
                  <ul>
                    {usadas.map((c) => (
                      <li key={c}>
                        <button type="button" className="ajuda-categoria-link" onClick={() => setCategoria(c)}>
                          {c}
                        </button>
                      </li>
                    ))}
                  </ul>
                </nav>
              </div>
            ) : (
              <section aria-labelledby="ajuda-resultado-titulo">
                {categoria !== 'todas' && (
                  <>
                    <button type="button" className="link-voltar" onClick={() => setCategoria('todas')}>
                      <ArrowLeft size={16} className="icone" />
                      Todas as categorias
                    </button>
                    <h2 id="ajuda-resultado-titulo">{categoria}</h2>
                  </>
                )}
                {categoria === 'todas' && (
                  <h2 id="ajuda-resultado-titulo" className="visualmente-oculto">
                    Resultado da busca
                  </h2>
                )}
                {lista.length === 0 ? (
                  <EstadoVazio
                    icone={Search}
                    titulo="Nada encontrado com essas palavras"
                    texto={
                      <>
                        Tente termos mais simples ou <a href="./#">entre e abra um chamado</a>.
                      </>
                    }
                  />
                ) : (
                  <ListaArtigos artigos={lista} comCategoria={categoria === 'todas'} />
                )}
              </section>
            )}

            <p className="ajuda-chat">
              Não achou?{' '}
              <button type="button" className="link-acao" onClick={() => setChatAberto(true)}>
                Conversar com a TI
              </button>
            </p>
          </>
        )}
      </main>
      {chatAberto && (
        <Modal titulo="Chat com a TI" onFechar={() => setChatAberto(false)}>
          <WidgetChat
            conversas={conversas}
            onAtualizar={atualizarConversas}
            origem="central"
            demo
            avisoEscopo="Demonstração: a conversa fica neste navegador. Um técnico responde ao entrar no HelpDesk em outra aba (Entrada → Chat); você também pode simular a resposta — ela aparece marcada como simulada."
          />
        </Modal>
      )}
      <footer className="ajuda-rodape texto-suave">
        Central pública de demonstração · os números são de exemplo e as contagens ficam neste navegador; voto de quem está logado também fica salvo na conta.
      </footer>
    </div>
  );
}
