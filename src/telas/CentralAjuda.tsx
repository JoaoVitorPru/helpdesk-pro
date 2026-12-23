import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Eye, LogIn, MessageCircle, Moon, Search, Sun, ThumbsDown, ThumbsUp } from 'lucide-react';
import { ARTIGOS } from '../lib/artigos';
import { CATEGORIAS, buscarArtigos, type Categoria } from '../lib/domain';
import { buscarArtigosAproximado } from '../lib/assistente';
import { hashDoArtigo, percentualUtil, registrarVisualizacao, registrarVoto } from '../lib/helpcenter';
import { carregarEstatisticas, salvarEstatisticas } from '../lib/operacao';
import { salvarTema, temaInicial, type Tema } from '../lib/armazenamento';
import { ArtigoLeitura, EstadoVazio, MarcaIcone, Modal } from '../componentes';
import { WidgetChat, useConversasPublicas } from './Chat';
import { ICONE_CATEGORIA } from '../icones';

const CHAVE_VISTOS = 'helpdesk-pro-ajuda-vistos';
const CHAVE_VOTOS = 'helpdesk-pro-ajuda-votos';

function lerSet(chave: string, armazenamento: Storage): Set<string> {
  try {
    return new Set(JSON.parse(armazenamento.getItem(chave) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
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
  const [votos, setVotos] = useState(() => lerSet(CHAVE_VOTOS, localStorage));
  const artigo = artigoId ? ARTIGOS.find((a) => a.id === artigoId) ?? null : null;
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
    () => (termo.trim() ? buscarArtigosAproximado(ARTIGOS, termo, 45) : []),
    [termo],
  );
  const lista = useMemo(
    () =>
      termo.trim()
        ? aproximados
            .filter((r) => categoria === 'todas' || r.artigo.categoria === categoria)
            .map((r) => r.artigo)
        : buscarArtigos(ARTIGOS, termo, categoria),
    [termo, categoria, aproximados],
  );
  const motivosBusca = [...new Set(aproximados.flatMap((r) => r.motivos))];
  const usadas = CATEGORIAS.filter((c) => ARTIGOS.some((a) => a.categoria === c));

  function votar(util: boolean) {
    if (!artigo || votos.has(artigo.id)) return;
    const novo = registrarVoto(stats, artigo.id, util);
    setStats(novo);
    salvarEstatisticas(novo);
    const v = new Set(votos);
    v.add(artigo.id);
    setVotos(v);
    localStorage.setItem(CHAVE_VOTOS, JSON.stringify([...v]));
    localStorage.setItem(`${CHAVE_VOTOS}:${artigo.id}`, util ? 'sim' : 'nao');
  }

  const votoDado = artigo ? localStorage.getItem(`${CHAVE_VOTOS}:${artigo.id}`) : null;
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
            <LogIn size={16} className="icone" />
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
            </p>
            <div className="painel">
              <ArtigoLeitura artigo={artigo} />
            </div>
            <section className="ajuda-voto painel" aria-labelledby="titulo-voto">
              {votos.has(artigo.id) ? (
                <div role="status">
                  <h2 id="titulo-voto">{votoDado === 'nao' ? 'Obrigado por avisar.' : 'Que bom que resolveu!'}</h2>
                  {votoDado === 'nao' ? (
                    <p>
                      Vamos revisar este artigo. Se o problema continua, entre no HelpDesk e abra um chamado — o técnico
                      já vai saber o que você tentou.{' '}
                      <a href="./#">Entrar e abrir chamado</a>
                    </p>
                  ) : (
                    <p className="texto-suave">Seu voto ajuda a equipe a saber quais artigos funcionam.</p>
                  )}
                </div>
              ) : (
                <>
                  <h2 id="titulo-voto">Isso resolveu seu problema?</h2>
                  <div className="ajuda-voto-botoes">
                    <button type="button" className="botao-secundario" onClick={() => votar(true)}>
                      <ThumbsUp size={16} className="icone" /> Sim, resolveu
                    </button>
                    <button type="button" className="botao-secundario" onClick={() => votar(false)}>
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
              <p>Soluções passo a passo para os problemas mais comuns de computador, e-mail, rede e impressora.</p>
              <label className="ajuda-busca">
                <Search size={18} aria-hidden="true" />
                <input maxLength={120}
                  type="search"
                  aria-label="Buscar na central de ajuda"
                  placeholder="Ex.: impressora offline"
                  value={termo}
                  onChange={(e) => setTermo(e.target.value)}
                />
              </label>
              <button type="button" className="botao-secundario ajuda-chat-botao" onClick={() => setChatAberto(true)}>
                <MessageCircle size={16} className="icone" /> Conversar com a TI
              </button>
            </section>
            {motivosBusca.length > 0 && (
              <p className="texto-suave" role="status">
                Busca aproximada: {motivosBusca.join(' · ')}
              </p>
            )}
            <div className="filtros-salvos" role="group" aria-label="Filtrar por categoria">
              <span className={`chip ${categoria === 'todas' ? 'ativo' : ''}`}>
                <button type="button" onClick={() => setCategoria('todas')} aria-pressed={categoria === 'todas'}>
                  Todas<span className="chip-contador">{ARTIGOS.length}</span>
                </button>
              </span>
              {usadas.map((c) => {
                const Ic = ICONE_CATEGORIA[c];
                return (
                  <span key={c} className={`chip ${categoria === c ? 'ativo' : ''}`}>
                    <button type="button" onClick={() => setCategoria(categoria === c ? 'todas' : c)} aria-pressed={categoria === c}>
                      <Ic size={13} className="icone" /> {c}
                    </button>
                  </span>
                );
              })}
            </div>
            <p className="texto-suave ajuda-contagem" aria-live="polite">
              {termo.trim() && lista.length > 0 && buscarArtigos(ARTIGOS, termo, categoria).length === 0
                ? `Nenhum artigo com todas essas palavras — ${lista.length} parecido${lista.length === 1 ? '' : 's'}:`
                : `${lista.length} ${lista.length === 1 ? 'artigo' : 'artigos'}`}
            </p>
            {lista.length === 0 ? (
              <div className="painel">
                <EstadoVazio
                  icone={Search}
                  titulo="Nada encontrado com essas palavras"
                  texto={
                    <>
                      Tente termos mais simples ou <a href="./#">entre e abra um chamado</a>.
                    </>
                  }
                />
              </div>
            ) : (
              <ul className="ajuda-lista">
                {lista.map((a) => {
                  const Ic = ICONE_CATEGORIA[a.categoria];
                  return (
                    <li key={a.id}>
                      <a href={hashDoArtigo(a.id)} className="ajuda-item">
                        <Ic size={18} className="icone" aria-hidden="true" />
                        <span>
                          <strong>{a.titulo}</strong>
                          <small>{a.categoria}</small>
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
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
            avisoEscopo="Demonstração: a conversa fica neste navegador. Um técnico responde ao entrar no HelpDesk em outra aba (Ferramentas → Chat ao vivo); você também pode simular a resposta — ela aparece marcada como simulada."
          />
        </Modal>
      )}
      <footer className="ajuda-rodape texto-suave">
        Central pública de demonstração · contagens e votos ficam neste navegador.
      </footer>
    </div>
  );
}
