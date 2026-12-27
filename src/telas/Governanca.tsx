import { useMemo, useState } from 'react';
import { CalendarCheck, ThumbsDown } from 'lucide-react';
import { CATEGORIAS, type Artigo, type Categoria, type Chamado } from '../lib/domain';
import {
  LIMITE_DESATUALIZADO_DIAS,
  MIN_VOTOS_UTILIDADE,
  governanca,
  marcarRevisado,
  type LinhaGovernanca,
} from '../lib/helpcenter';
import {
  artigosEfetivos,
  estadoValidade,
  lacunasBase,
  validadePadrao,
  validarArtigoGovernado,
  type ArtigoGovernado,
  type DadosOnda3,
  type EstadoArtigo,
} from '../lib/onda3';
import type { Empresa } from '../lib/empresas';
import { carregarEstatisticas, salvarEstatisticas } from '../lib/estatisticasAjuda';
import { EstadoVazio, SecaoRecolhivel } from '../componentes';

const pct = (n: number | null) => (n === null ? '—' : `${Math.round(n)}%`);
const dataBr = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};
const ROTULO_ESTADO: Record<EstadoArtigo, string> = {
  rascunho: 'Rascunho',
  publicado: 'Publicado',
  arquivado: 'Arquivado',
};

function seloValidade(a: ArtigoGovernado, agora: Date): string {
  const v = estadoValidade(a, agora);
  if (v.estado === 'sem-validade') return 'sem validade definida';
  if (v.estado === 'vencido') return `validade vencida em ${dataBr(a.validadeEm)}`;
  if (v.estado === 'vence-em-breve')
    return `vence em ${v.diasRestantes} ${v.diasRestantes === 1 ? 'dia' : 'dias'} (${dataBr(a.validadeEm)})`;
  return `válido até ${dataBr(a.validadeEm)}`;
}

function Linha({ l, detalhe, onAbrir, acao }: {
  l: LinhaGovernanca;
  detalhe: string;
  onAbrir: (id: string) => void;
  acao?: React.ReactNode;
}) {
  return (
    <li className="gov-linha">
      <button type="button" className="gov-titulo" onClick={() => onAbrir(l.artigo.id)}>
        <strong>{l.artigo.titulo}</strong>
        <small className="texto-suave">{l.artigo.categoria}</small>
      </button>
      <span className="gov-detalhe">{detalhe}</span>
      {acao}
    </li>
  );
}

/**
 * Governança da base (onda 3): dono e validade por artigo com alerta de
 * vencido, busca sem resultado, lacunas, rascunhos e editor completo
 * (criar/editar/publicar/arquivar) para quem tem conhecimento.gerenciar.
 */
export function GovernancaBase({
  artigos,
  agora,
  onAbrirArtigo,
  onAuditar,
  dados,
  chamados = [],
  empresas = [],
  podeEditar = false,
  usuarioNome = '',
  onSalvar,
}: {
  artigos: Artigo[];
  agora: Date;
  onAbrirArtigo: (id: string) => void;
  onAuditar?: (detalhe: string) => void;
  dados?: DadosOnda3;
  chamados?: Chamado[];
  empresas?: Empresa[];
  podeEditar?: boolean;
  usuarioNome?: string;
  onSalvar?: (dados: DadosOnda3, detalhe: string) => void;
}) {
  const [stats, setStats] = useState(() => carregarEstatisticas(agora));
  const [editando, setEditando] = useState<ArtigoGovernado | null>(null);
  const [erroEditor, setErroEditor] = useState<string | null>(null);
  const g = governanca(artigos, stats, agora);

  const todos = useMemo<ArtigoGovernado[]>(() => {
    if (!dados) return [];
    const publicados = artigosEfetivos(artigos, dados.artigos).map((a) => {
      // Artigo de fábrica sem camada editada: validade = última revisão + 180
      // dias (o mesmo limite de "desatualizado"), para o alerta ser real.
      if (a.validadeEm || dados.artigos.some((x) => x.id === a.id)) return a;
      const revisadoEm = stats[a.id]?.revisadoEm;
      if (!revisadoEm) return a;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(revisadoEm);
      if (!m) return a;
      const validade = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 180);
      const iso = `${validade.getFullYear()}-${String(validade.getMonth() + 1).padStart(2, '0')}-${String(validade.getDate()).padStart(2, '0')}`;
      return { ...a, validadeEm: iso };
    });
    const ids = new Set(publicados.map((a) => a.id));
    const resto = dados.artigos.filter((a) => a.estado !== 'publicado' && !ids.has(a.id));
    return [...publicados, ...resto];
  }, [artigos, dados, stats]);

  const vencidos = todos.filter((a) => a.estado === 'publicado' && estadoValidade(a, agora).estado === 'vencido');
  const vencendo = todos.filter((a) => a.estado === 'publicado' && estadoValidade(a, agora).estado === 'vence-em-breve');
  const rascunhos = todos.filter((a) => a.estado === 'rascunho');
  const lacunas = useMemo(() => lacunasBase(chamados, artigos), [chamados, artigos]);
  const buscas = dados?.buscasSemResultado ?? [];

  function revisar(l: LinhaGovernanca) {
    const novo = marcarRevisado(stats, l.artigo.id, agora);
    setStats(novo);
    salvarEstatisticas(novo);
    onAuditar?.(`artigo “${l.artigo.titulo}” marcado como revisado`);
  }

  function gravarArtigo(artigo: ArtigoGovernado, detalhe: string) {
    if (!dados || !onSalvar) return;
    const artigosNovos = dados.artigos.some((a) => a.id === artigo.id)
      ? dados.artigos.map((a) => (a.id === artigo.id ? artigo : a))
      : [...dados.artigos, artigo];
    onSalvar({ ...dados, artigos: artigosNovos }, detalhe);
  }

  function salvarArtigo(estado: EstadoArtigo) {
    if (!editando || !dados) return;
    const artigo: ArtigoGovernado = {
      ...editando,
      titulo: editando.titulo.trim(),
      dono: editando.dono.trim(),
      estado,
      validadeEm: estado === 'publicado' && !editando.validadeEm ? validadePadrao(agora) : editando.validadeEm,
      atualizadoEm: agora.toISOString(),
    };
    const erro = validarArtigoGovernado(artigo, dados.artigos);
    if (erro) {
      setErroEditor(erro);
      return;
    }
    gravarArtigo(
      artigo,
      `artigo “${artigo.titulo}” ${estado === 'publicado' ? 'publicado' : estado === 'arquivado' ? 'arquivado' : 'salvo como rascunho'}`,
    );
    setEditando(null);
    setErroEditor(null);
  }

  function novoArtigo(titulo = '') {
    setErroEditor(null);
    setEditando({
      id: `kb-${agora.getTime().toString(36)}`,
      titulo,
      categoria: 'Outro',
      palavrasChave: [],
      conteudo: 'Sintomas: \n1. ',
      dono: usuarioNome,
      validadeEm: validadePadrao(agora),
      estado: 'rascunho',
      empresaId: null,
      origemChamadoCodigo: null,
      atualizadoEm: agora.toISOString(),
    });
  }

  return (
    <div className="governanca">
      <dl className="faixa-sla-numeros gov-numeros">
        <div>
          <dt>Visualizações</dt>
          <dd>{g.totalVisualizacoes.toLocaleString('pt-BR')}</dd>
        </div>
        <div>
          <dt>Disseram que resolveu</dt>
          <dd>
            {pct(g.percentualUtilGeral)}{' '}
            <small className="texto-suave">de {g.totalVotos.toLocaleString('pt-BR')} votos “resolveu?”</small>
          </dd>
        </div>
        <div>
          <dt>Validade vencida</dt>
          <dd className={vencidos.length ? 'texto-perigo' : ''}>{vencidos.length}</dd>
        </div>
      </dl>

      {(vencidos.length > 0 || vencendo.length > 0) && (
        <section className="gov-secao" aria-label="Artigos com validade vencida ou vencendo">
          <h2>Precisa revisar</h2>
          <p className="texto-suave gov-explica">
            Artigo publicado com validade vencida continua no ar, mas pode estar errado. O dono revisa e renova.
          </p>
          <ul className="gov-lista">
            {[...vencidos, ...vencendo].slice(0, 8).map((a) => (
              <li key={a.id} className="gov-linha">
                <button type="button" className="gov-titulo" onClick={() => onAbrirArtigo(a.id)}>
                  <strong>{a.titulo}</strong>
                  <small className="texto-suave">dono: {a.dono} · {seloValidade(a, agora)}</small>
                </button>
                {podeEditar && (
                  <span className="gov-acoes">
                    <button type="button" className="botao-secundario botao-pequeno" onClick={() => { setEditando(a); setErroEditor(null); }}>
                      Revisar
                    </button>
                    <button
                      type="button"
                      className="botao-secundario botao-pequeno"
                      onClick={() =>
                        gravarArtigo(
                          { ...a, validadeEm: validadePadrao(agora), atualizadoEm: agora.toISOString() },
                          `validade do artigo “${a.titulo}” renovada por 6 meses`,
                        )
                      }
                    >
                      Renovar validade
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          {vencidos.length + vencendo.length > 8 && (
            <p className="texto-suave">
              E mais {vencidos.length + vencendo.length - 8} artigos na lista completa abaixo.
            </p>
          )}
        </section>
      )}

      {dados && (
        <SecaoRecolhivel
          id="gov-editor"
          titulo="Artigos: dono, validade e publicação"
          resumo={`${todos.filter((a) => a.estado === 'publicado').length} publicados · ${rascunhos.length} ${rascunhos.length === 1 ? 'rascunho' : 'rascunhos'}`}
          abertaInicial={rascunhos.length > 0}
        >
          {podeEditar && !editando && (
            <p>
              <button type="button" className="botao-secundario" onClick={() => novoArtigo()}>
                Novo artigo
              </button>
            </p>
          )}
          {!podeEditar && (
            <p className="texto-suave">
              Seu cargo lê a governança, mas não edita artigos (permissão “Editar e publicar artigos da base”).
            </p>
          )}
          {editando && podeEditar ? (
            <form
              className="gov-editor"
              onSubmit={(e) => {
                e.preventDefault();
                salvarArtigo('rascunho');
              }}
            >
              <h3>{dados.artigos.some((a) => a.id === editando.id) ? 'Editar artigo' : 'Novo artigo'}</h3>
              {editando.origemChamadoCodigo && (
                <p className="texto-suave">
                  Rascunho gerado do chamado {editando.origemChamadoCodigo} pelo método local (copia a solução
                  pública, sem IA generativa). Revise antes de publicar.
                </p>
              )}
              <label>
                Título
                <input maxLength={120} value={editando.titulo} onChange={(e) => setEditando({ ...editando, titulo: e.target.value })} required />
              </label>
              <div className="gov-editor-grade">
                <label>
                  Categoria
                  <select value={editando.categoria} onChange={(e) => setEditando({ ...editando, categoria: e.target.value as Categoria })}>
                    {CATEGORIAS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Dono (quem mantém certo)
                  <input maxLength={120} value={editando.dono} onChange={(e) => setEditando({ ...editando, dono: e.target.value })} required />
                </label>
                <label>
                  Validade (revisar até)
                  <input type="date" value={editando.validadeEm} onChange={(e) => setEditando({ ...editando, validadeEm: e.target.value })} />
                </label>
                <label>
                  Empresa
                  <select
                    value={editando.empresaId ?? ''}
                    onChange={(e) => setEditando({ ...editando, empresaId: e.target.value || null })}
                  >
                    <option value="">Todas (vai para a central pública)</option>
                    {empresas.map((emp) => (
                      <option key={emp.id} value={emp.id}>Só {emp.nome}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Palavras-chave (separadas por vírgula)
                <input
                  maxLength={300}
                  value={editando.palavrasChave.join(', ')}
                  onChange={(e) =>
                    setEditando({
                      ...editando,
                      palavrasChave: e.target.value.split(',').map((p) => p.trim()).filter(Boolean).slice(0, 30),
                    })
                  }
                  placeholder="ex.: vpn, home office, não conecta"
                />
              </label>
              <label>
                Conteúdo (sintomas e passo a passo numerado, um passo por linha)
                <textarea rows={10} maxLength={20000} value={editando.conteudo} onChange={(e) => setEditando({ ...editando, conteudo: e.target.value })} required />
              </label>
              {erroEditor && <p className="texto-perigo" role="alert">{erroEditor}</p>}
              <div className="acoes-form">
                <button type="button" className="botao-secundario" onClick={() => setEditando(null)}>Cancelar</button>
                {editando.estado !== 'arquivado' && (
                  <button type="button" className="botao-secundario" onClick={() => salvarArtigo('arquivado')}>Arquivar</button>
                )}
                <button type="submit" className="botao-secundario">Salvar rascunho</button>
                <button type="button" className="botao-primario" onClick={() => salvarArtigo('publicado')}>Publicar</button>
              </div>
            </form>
          ) : (
            <ul className="gov-lista">
              {todos.map((a) => (
                <li key={a.id} className="gov-linha">
                  <span className="gov-titulo gov-titulo-texto">
                    <strong>{a.titulo}</strong>
                    <small className="texto-suave">
                      {ROTULO_ESTADO[a.estado]} · {a.categoria} · dono: {a.dono} · {seloValidade(a, agora)}
                      {a.empresaId ? ` · só ${empresas.find((e) => e.id === a.empresaId)?.nome ?? a.empresaId}` : ''}
                      {a.origemChamadoCodigo ? ` · veio do ${a.origemChamadoCodigo}` : ''}
                    </small>
                  </span>
                  {podeEditar && (
                    <button type="button" className="botao-secundario botao-pequeno" onClick={() => { setEditando(a); setErroEditor(null); }}>
                      {a.estado === 'rascunho' ? 'Revisar e publicar' : 'Editar'}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SecaoRecolhivel>
      )}

      {dados && (
        <SecaoRecolhivel
          id="gov-buscas"
          titulo="Procuraram e não acharam"
          resumo={buscas.length ? `${buscas.length} termos sem resultado` : 'nenhuma busca frustrada registrada'}
        >
          <p className="texto-suave gov-explica">
            Buscas sem resultado na base interna e na central pública de quem está logado. É a pauta do próximo artigo.
          </p>
          {buscas.length === 0 ? (
            <EstadoVazio compacto icone={CalendarCheck} titulo="Nenhuma busca sem resultado ainda" />
          ) : (
            <ul className="gov-lista">
              {buscas.slice(0, 15).map((b) => (
                <li key={`${b.origem}:${b.termo}`} className="gov-linha">
                  <span className="gov-titulo gov-titulo-texto">
                    <strong>“{b.termo}”</strong>
                    <small className="texto-suave">
                      {b.vezes} {b.vezes === 1 ? 'vez' : 'vezes'} · {b.origem === 'publica' ? 'central pública' : 'base interna'}
                    </small>
                  </span>
                  {podeEditar && (
                    <button type="button" className="botao-secundario botao-pequeno" onClick={() => novoArtigo(b.termo)}>
                      Criar artigo
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SecaoRecolhivel>
      )}

      {chamados.length > 0 && (
        <SecaoRecolhivel
          id="gov-lacunas"
          titulo="Lacunas da base"
          resumo={
            lacunas.some((l) => l.lacuna)
              ? `${lacunas.filter((l) => l.lacuna).length} categorias com muito chamado e pouco artigo`
              : 'nenhuma lacuna forte'
          }
        >
          <ul className="gov-lista">
            {lacunas.slice(0, 8).map((l) => (
              <li key={l.categoria} className="gov-linha">
                <span className="gov-titulo gov-titulo-texto">
                  <strong>{l.categoria}</strong>
                  <small className="texto-suave">
                    {l.chamados} chamados · {l.artigos} artigos publicados
                    {l.lacuna ? ' · lacuna: vale escrever artigo aqui' : ''}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </SecaoRecolhivel>
      )}

      <div className="grade-2 gov-grade">
        <section className="gov-secao">
          <h2>Mais vistos</h2>
          <ol className="gov-lista">
            {g.maisVistos.map((l) => (
              <Linha key={l.artigo.id} l={l} onAbrir={onAbrirArtigo} detalhe={`${l.estat.visualizacoes} visualizações · ${pct(l.percentualUtil)} útil`} />
            ))}
          </ol>
        </section>
        <section className="gov-secao">
          <h2>Menos úteis</h2>
          <p className="texto-suave gov-explica">Com pelo menos {MIN_VOTOS_UTILIDADE} votos — candidatos a reescrever.</p>
          {g.menosUteis.length === 0 ? (
            <EstadoVazio compacto icone={ThumbsDown} titulo="Sem votos suficientes ainda" />
          ) : (
            <ol className="gov-lista">
              {g.menosUteis.map((l) => (
                <Linha
                  key={l.artigo.id}
                  l={l}
                  onAbrir={onAbrirArtigo}
                  detalhe={`${pct(l.percentualUtil)} útil · ${l.estat.naoUtil} “não resolveu”`}
                />
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="gov-secao">
        <h2>Desatualizados</h2>
        <p className="texto-suave gov-explica">Sem revisão há mais de {LIMITE_DESATUALIZADO_DIAS} dias, do mais antigo para o mais novo.</p>
        {g.desatualizados.length === 0 ? (
          <EstadoVazio compacto icone={CalendarCheck} titulo="Toda a base foi revisada nos últimos seis meses" />
        ) : (
          <ul className="gov-lista">
            {g.desatualizados.map((l) => (
              <Linha
                key={l.artigo.id}
                l={l}
                onAbrir={onAbrirArtigo}
                detalhe={`revisado há ${l.diasDesdeRevisao} dias`}
                acao={
                  <button type="button" className="botao-secundario botao-pequeno" onClick={() => revisar(l)}>
                    Marcar revisado
                  </button>
                }
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
