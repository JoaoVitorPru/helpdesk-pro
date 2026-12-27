import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Download, FilterX, Kanban, List, Plus, SearchX, SlidersHorizontal, UserPlus, X } from 'lucide-react';
import {
  CATEGORIAS,
  FILTROS_VAZIOS,
  ORDENS_FILA,
  PRIORIDADES,
  ROTULO_ORDEM,
  ROTULO_PRIORIDADE,
  ROTULO_STATUS,
  STATUS_LIST,
  chamadosParaCsv,
  filtrosIguais,
  filtrosProntos,
  aplicarTransicao,
  type Chamado,
  type Filtros,
  type FiltroSalvo,
  type OrdemFila,
  type Status,
  type Usuario,
} from '../lib/domain';
import {
  carregarFiltrosSalvos,
  carregarOrdemFila,
  escopoDaPessoa,
  filtroJaSalvo,
  gravarFiltrosSalvos,
  gravarOrdemFila,
  type VisaoChamados,
} from '../lib/armazenamento';
import { filtrarFila } from '../lib/hoje';
import { enfileirarPessoal } from '../lib/pessoalSync';
import { assumirChamado, exigeConfirmacao, podeAssumir, proximaAcao } from '../lib/fluxo';
import { ConfirmarModal, EstadoVazio, MarcadorPrioridade, MarcadorStatus, TextoSla } from '../componentes';
import { ICONE_STATUS } from '../icones';
import { baixarCsv, dataParaNomeArquivo, formatarData, pilhaEsc, prenderFocoTab, tempoRelativo } from '../lib/util';
import { useToast } from '../toast';
import { useEstavel } from '../hooks';
import { QuadroKanban } from './QuadroKanban';
import { MIN_SOLUCAO, loteExigeSolucao, previaLote, tagsEmUso, type AcaoLote } from '../lib/onda2';
import { filaDaEquipe, type AtribuicaoEquipe, type Equipe } from '../lib/equipes';

export function ListaChamados({
  chamados,
  agora,
  usuario,
  podeGerenciar,
  visao,
  destacadoId,
  onMudarVisao,
  onAbrir,
  onNovo,
  onAtualizar,
  podeExportarCsv = true,
  onExportado,
  nomeEmpresa,
  onComentar,
  tecnicos = [],
  equipes = [],
  atribuicoes = [],
  onLote,
  filtroInicial = null,
  onFiltroInicialAplicado,
}: {
  chamados: Chamado[];
  agora: Date;
  usuario: Usuario;
  podeGerenciar: boolean;
  visao: VisaoChamados;
  destacadoId: string | null;
  onMudarVisao: (v: VisaoChamados) => void;
  onAbrir: (id: string) => void;
  onNovo: () => void;
  onAtualizar: (novo: Chamado, mensagem: string) => void;
  podeExportarCsv?: boolean;
  onExportado?: (nome: string) => void;
  /** Nome da empresa pelo id (CSV sai com nome, não com emp-vetor). */
  nomeEmpresa?: (id: string) => string | undefined;
  /** Registra a solução como comentário antes de resolver pela fila. */
  onComentar?: (c: Chamado, texto: string) => Promise<boolean>;
  /** Nomes para atribuir em lote. */
  tecnicos?: string[];
  equipes?: Equipe[];
  atribuicoes?: AtribuicaoEquipe[];
  /** Aplica a ação em lote nos selecionados (permissão conferida no App). */
  onLote?: (selecionados: Chamado[], acao: AcaoLote) => void;
  /** Recorte pedido por outra tela (ex.: Hoje → "Ver os outros N"). */
  filtroInicial?: Filtros | null;
  onFiltroInicialAplicado?: () => void;
}) {
  const notificar = useToast();
  const nomeUsuario = usuario.nome;
  const [confirmando, setConfirmando] = useState<{ chamado: Chamado; para: Status } | null>(null);
  const [resolvendo, setResolvendo] = useState<Chamado | null>(null);
  const [solucao, setSolucao] = useState('');
  const [assumindoDeOutro, setAssumindoDeOutro] = useState<Chamado | null>(null);
  const [filtros, setFiltros] = useState<Filtros>(() => (filtroInicial ? { ...FILTROS_VAZIOS, ...filtroInicial } : FILTROS_VAZIOS));
  useEffect(() => {
    if (filtroInicial) onFiltroInicialAplicado?.();
    // Só na montagem: o recorte vale para esta entrada na fila.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Filtros salvos são da pessoa (conta/demo), nunca do navegador inteiro.
  const escopoFiltros = escopoDaPessoa(usuario);
  // Ordem da fila: por pessoa, lembrada neste navegador. Lista e quadro usam a mesma.
  const [ordem, setOrdemEstado] = useState<OrdemFila>(() => carregarOrdemFila(escopoFiltros));
  const [escopoOrdem, setEscopoOrdem] = useState(escopoFiltros);
  if (escopoOrdem !== escopoFiltros) {
    setEscopoOrdem(escopoFiltros);
    setOrdemEstado(carregarOrdemFila(escopoFiltros));
  }
  function mudarOrdem(nova: OrdemFila) {
    setOrdemEstado(nova);
    gravarOrdemFila(escopoFiltros, nova);
  }
  const [salvos, setSalvos] = useState<FiltroSalvo[]>(() => carregarFiltrosSalvos(escopoFiltros));
  const [escopoSalvos, setEscopoSalvos] = useState(escopoFiltros);
  if (escopoSalvos !== escopoFiltros) {
    setEscopoSalvos(escopoFiltros);
    setSalvos(carregarFiltrosSalvos(escopoFiltros));
  }
  const [nomeNovo, setNomeNovo] = useState<string | null>(null);
  const [buscaDigitada, setBuscaDigitada] = useState(filtroInicial?.busca ?? '');
  useEffect(() => {
    const t = setTimeout(() => setFiltros((f) => (f.busca === buscaDigitada ? f : { ...f, busca: buscaDigitada })), 250);
    return () => clearTimeout(t);
  }, [buscaDigitada]);
  // Memo: "Mostrar mais", seleção e digitação (antes do debounce) não refiltram a lista toda.
  const lista = useMemo(
    () =>
      filtrarFila(
        filtros.equipeId ? filaDaEquipe(chamados, filtros.equipeId, equipes, atribuicoes) : chamados,
        filtros, ordem, agora, nomeUsuario,
      ),
    [chamados, filtros, ordem, agora, nomeUsuario, equipes, atribuicoes],
  );
  const [limiteGuardado, setLimiteGuardado] = useState<{ filtros: Filtros; limite: number }>({ filtros, limite: 100 });
  const limiteExibicao = limiteGuardado.filtros === filtros ? limiteGuardado.limite : 100;
  const setLimiteExibicao = (fn: (n: number) => number) =>
    setLimiteGuardado({ filtros, limite: fn(limiteExibicao) });
  const listaExibida = lista.slice(0, limiteExibicao);
  const prontos = filtrosProntos(nomeUsuario);
  const atalhos = [...prontos, ...salvos];
  // Contagem dos chips: filtrarFila por atalho a cada render custava
  // ~2 s/tecla com 3.000 chamados (medido) — só recalcula quando a base muda.
  const contagensAtalhos = useMemo(
    () =>
      new Map(
        atalhos.map((f) => [
          f.id,
          filtrarFila(chamados, { ...FILTROS_VAZIOS, ...f.filtros }, ordem, agora, nomeUsuario).length,
        ]),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chamados, salvos, ordem, agora, nomeUsuario],
  );
  const semFiltro = filtrosIguais(filtros, FILTROS_VAZIOS);
  /** Gaveta de filtros: painel lateral no computador, folha de baixo no celular (v8: em todos os tamanhos). */
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [loteTecnico, setLoteTecnico] = useState('');
  const [loteStatus, setLoteStatus] = useState('');
  const [lotePrioridade, setLotePrioridade] = useState('');
  const [loteEquipe, setLoteEquipe] = useState('');
  /** Resolver/fechar em lote: confirmação com a solução única e os códigos. */
  const [confirmandoLote, setConfirmandoLote] = useState<{ acao: AcaoLote; chamados: Chamado[] } | null>(null);
  const [solucaoLote, setSolucaoLote] = useState('');
  const [tentouLote, setTentouLote] = useState(false);
  const tags = tagsEmUso(chamados);
  const loteAtivo = podeGerenciar && Boolean(onLote);
  const selecionadosNaLista = lista.filter((c) => selecionados.has(c.id));
  function alternarSelecao(id: string) {
    setSelecionados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }
  function aplicarLote() {
    if (!onLote || selecionadosNaLista.length === 0) return;
    const acao: AcaoLote = {};
    if (loteTecnico) acao.tecnico = loteTecnico === '__nenhum__' ? null : loteTecnico;
    if (loteStatus) acao.status = loteStatus as Status;
    if (lotePrioridade) acao.prioridade = lotePrioridade as Chamado['prioridade'];
    if (loteEquipe) acao.equipeId = loteEquipe;
    if (Object.keys(acao).length === 0) {
      notificar('Escolha o que mudar nos chamados selecionados.', 'info');
      return;
    }
    // Mesma regra do individual: resolver/fechar pede a solução (vira comentário público).
    if (loteExigeSolucao(acao)) {
      setSolucaoLote('');
      setTentouLote(false);
      setConfirmandoLote({ acao, chamados: selecionadosNaLista });
      return;
    }
    enviarLote(selecionadosNaLista, acao);
  }
  function enviarLote(alvo: Chamado[], acao: AcaoLote) {
    if (!onLote) return;
    onLote(alvo, acao);
    setSelecionados(new Set());
    setLoteTecnico(''); setLoteStatus(''); setLotePrioridade(''); setLoteEquipe('');
  }
  function confirmarLote() {
    if (!confirmandoLote) return;
    if (solucaoLote.trim().length < MIN_SOLUCAO) {
      setTentouLote(true);
      return; // sem solução, não aplica
    }
    const { acao, chamados: alvo } = confirmandoLote;
    setConfirmandoLote(null);
    enviarLote(alvo, { ...acao, solucao: solucaoLote.trim() });
  }
  const botaoFiltrar = useRef<HTMLButtonElement>(null);
  const gaveta = useRef<HTMLDivElement>(null);
  const filtrosAtivos = contarFiltrosAtivos(filtros);

  useEffect(() => {
    if (!gavetaAberta) return;
    const fechar = () => {
      setGavetaAberta(false);
      botaoFiltrar.current?.focus();
    };
    pilhaEsc.push(fechar);
    gaveta.current?.querySelector<HTMLElement>('.chip-aplicar, select')?.focus();
    return () => {
      const i = pilhaEsc.lastIndexOf(fechar);
      if (i >= 0) pilhaEsc.splice(i, 1);
    };
  }, [gavetaAberta]);

  function fecharGaveta() {
    setGavetaAberta(false);
    botaoFiltrar.current?.focus();
  }

  function salvarFiltroAtual(e: React.FormEvent) {
    e.preventDefault();
    const nome = (nomeNovo ?? '').trim();
    if (!nome) return;
    if (filtroJaSalvo([...prontos, ...salvos], filtros)) {
      notificar('Essa combinação de filtros já está salva.', 'info');
      setNomeNovo(null);
      return;
    }
    const novos = [...salvos, { id: `fs-${Date.now()}`, nome, filtros }];
    setSalvos(novos);
    gravarFiltrosSalvos(escopoFiltros, novos);
    enfileirarPessoal(usuario, 'filtros', novos);
    setNomeNovo(null);
    notificar(`Filtro “${nome}” salvo.`);
  }

  function excluir(f: FiltroSalvo) {
    const novos = salvos.filter((s) => s.id !== f.id);
    setSalvos(novos);
    gravarFiltrosSalvos(escopoFiltros, novos);
    enfileirarPessoal(usuario, 'filtros', novos);
    notificar(`Filtro “${f.nome}” excluído.`, 'info');
  }

  function mover(c: Chamado, para: Status) {
    // Iniciar atendimento sem técnico atribui a quem iniciou.
    const base = para === 'em_atendimento' && c.status === 'aberto' && !c.tecnico ? assumirChamado(c, usuario) : c;
    onAtualizar(aplicarTransicao(base, para), `${c.codigo}: status alterado para ${ROTULO_STATUS[para]}.`);
  }

  /** Resolver pede a solução; fechar pede confirmação (fila e quadro). */
  function pedirMudanca(c: Chamado, para: Status) {
    if (para === 'resolvido') {
      setSolucao('');
      setResolvendo(c);
    } else if (exigeConfirmacao(para)) setConfirmando({ chamado: c, para });
    else mover(c, para);
  }

  async function confirmarResolver() {
    if (!resolvendo || solucao.trim().length < 5) return;
    const c = resolvendo;
    if (onComentar) {
      const ok = await onComentar(c, `Solução: ${solucao.trim()}`).catch(() => false);
      if (!ok) return;
    }
    setResolvendo(null);
    mover(c, 'resolvido');
  }

  function assumir(c: Chamado) {
    if (c.tecnico && c.tecnico !== usuario.nome) setAssumindoDeOutro(c);
    else onAtualizar(assumirChamado(c, usuario), `${c.codigo} atribuído a você.`);
  }

  const abrirEstavel = useEstavel(onAbrir);
  const alternarSelecaoEstavel = useEstavel(alternarSelecao);
  const assumirEstavel = useEstavel(assumir);
  const pedirMudancaEstavel = useEstavel(pedirMudanca);

  function exportar() {
    if (!podeExportarCsv) { notificar('Seu cargo não exporta relatórios (CSV).', 'erro'); return; }
    const nome = `chamados-${dataParaNomeArquivo()}.csv`;
    baixarCsv(nome, chamadosParaCsv(lista, agora, nomeEmpresa));
    onExportado?.(nome);
    notificar(`${lista.length} ${lista.length === 1 ? 'chamado exportado' : 'chamados exportados'} em CSV.`);
  }

  const total = chamados.length;
  function limparTudo() {
    setBuscaDigitada('');
    setFiltros(FILTROS_VAZIOS);
  }

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Chamados</h1>
          <p className="texto-suave fila-contagem">
            {semFiltro ? (
              <>
                <strong className="contagem-fila">{total}</strong> {total === 1 ? 'chamado' : 'chamados'}
              </>
            ) : (
              <>
                <strong className="contagem-fila">{lista.length}</strong> de {total} {total === 1 ? 'chamado' : 'chamados'}
              </>
            )}
          </p>
        </div>
        <div className="cabecalho-acoes">
          <div className="alternador-visao" role="group" aria-label="Modo de visualização">
            <button
              type="button"
              className={visao === 'lista' ? 'ativo' : ''}
              aria-pressed={visao === 'lista'}
              onClick={() => onMudarVisao('lista')}
              title="Ver em lista (atalho: 1)"
            >
              <List size={16} className="icone" />
              Lista
            </button>
            <button
              type="button"
              className={visao === 'quadro' ? 'ativo' : ''}
              aria-pressed={visao === 'quadro'}
              onClick={() => onMudarVisao('quadro')}
              title="Ver em quadro por status (atalho: 2)"
            >
              <Kanban size={16} className="icone" />
              Quadro
            </button>
          </div>
          <button className="botao-primario cabecalho-novo" onClick={onNovo} title="Novo chamado (atalho: n)">
            <Plus size={16} className="icone" />
            Novo chamado
          </button>
        </div>
      </header>

      <div className="fila-controles">
      <section className="filtros" aria-label="Busca e filtros">
        <input
          id="busca-fila"
          type="search"
          aria-label="Buscar chamados"
          placeholder="Buscar por código, título ou pessoa  ( / )"
          maxLength={120}
          value={buscaDigitada}
          onChange={(e) => setBuscaDigitada(e.target.value)}
        />
        <button
          ref={botaoFiltrar}
          type="button"
          className={`botao-secundario botao-filtrar ${filtrosAtivos > 0 ? 'com-filtros' : ''}`}
          aria-expanded={gavetaAberta}
          aria-controls="gaveta-filtros"
          onClick={() => setGavetaAberta(true)}
        >
          <SlidersHorizontal size={18} className="icone" />
          Filtrar
          {filtrosAtivos > 0 && (
            <span className="filtrar-contador" aria-label={`${filtrosAtivos} ${filtrosAtivos === 1 ? 'ativo' : 'ativos'}`}>
              {filtrosAtivos}
            </span>
          )}
        </button>
        <label className="fila-ordem">
          <span className="visualmente-oculto">Ordenar por</span>
          <select aria-label="Ordenar por" value={ordem} onChange={(e) => mudarOrdem(e.target.value as OrdemFila)}>
            {ORDENS_FILA.map((o) => (
              <option key={o} value={o}>
                {ROTULO_ORDEM[o]}
              </option>
            ))}
          </select>
        </label>
        {(!semFiltro || podeExportarCsv) && (
          <span className="filtros-extras">
            {!semFiltro && (
              <button type="button" className="link-acao" onClick={limparTudo}>
                <FilterX size={15} className="icone" />
                Limpar filtros
              </button>
            )}
            {podeExportarCsv && (
              <button
                type="button"
                className="link-acao"
                onClick={exportar}
                disabled={lista.length === 0}
                title="Exporta os chamados filtrados"
                aria-label="Exportar CSV"
              >
                <Download size={15} className="icone" />
                Exportar CSV
              </button>
            )}
          </span>
        )}
        {gavetaAberta && <div className="gaveta-fundo" onClick={fecharGaveta} aria-hidden="true" />}
        <div
          ref={gaveta}
          id="gaveta-filtros"
          className={`filtros-gaveta ${gavetaAberta ? 'aberta' : ''}`}
          role={gavetaAberta ? 'dialog' : undefined}
          aria-modal={gavetaAberta ? true : undefined}
          aria-labelledby={gavetaAberta ? 'gaveta-filtros-titulo' : undefined}
          onKeyDown={gavetaAberta ? prenderFocoTab : undefined}
          hidden={!gavetaAberta}
        >
          <header className="gaveta-topo">
            <span className="gaveta-alca" aria-hidden="true" />
            <h2 id="gaveta-filtros-titulo">
              Filtros
              {filtrosAtivos > 0 && <span className="chip-contador">{filtrosAtivos}</span>}
            </h2>
            <button type="button" className="modal-fechar" aria-label="Fechar filtros" onClick={fecharGaveta}>
              <X size={20} />
            </button>
          </header>

          <section className={`filtros-salvos ${nomeNovo !== null ? 'editando' : ''}`} aria-label="Filtros salvos">
            <h3 className="gaveta-subtitulo">Filtros rápidos</h3>
            <div className="filtros-salvos-chips">
            {atalhos.map((f) => {
              const ativo = filtrosIguais(filtros, f.filtros);
              const qtd = contagensAtalhos.get(f.id) ?? 0;
              return (
                <span key={f.id} className={`chip ${ativo ? 'ativo' : ''}`}>
                  <button
                    type="button"
                    className="chip-aplicar"
                    aria-pressed={ativo}
                    onClick={() => {
                      const aplicados = { ...FILTROS_VAZIOS, ...f.filtros };
                      setFiltros(aplicados);
                      setBuscaDigitada(aplicados.busca);
                    }}
                    title={`${qtd} ${qtd === 1 ? 'chamado' : 'chamados'}`}
                  >
                    {f.nome}
                    <span className="chip-contador">{qtd}</span>
                  </button>
                  {!f.pronto && (
                    <button
                      type="button"
                      className="chip-excluir"
                      aria-label={`Excluir filtro ${f.nome}`}
                      onClick={() => excluir(f)}
                    >
                      <X size={14} />
                    </button>
                  )}
                </span>
              );
            })}
            </div>
            {nomeNovo === null ? (
              <button
                type="button"
                className="link-acao"
                onClick={() => setNomeNovo('')}
                disabled={semFiltro}
                title={semFiltro ? 'Defina algum filtro para poder salvá-lo' : undefined}
              >
                Salvar filtro atual
              </button>
            ) : (
              <form className="salvar-filtro" onSubmit={salvarFiltroAtual}>
                <input
                  autoFocus
                  aria-label="Nome do filtro"
                  placeholder="Nome do filtro"
                  maxLength={40}
                  value={nomeNovo}
                  onChange={(e) => setNomeNovo(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setNomeNovo(null);
                    }
                  }}
                />
                <button type="submit" className="botao-secundario botao-pequeno" disabled={!nomeNovo.trim()}>
                  Salvar
                </button>
                <button type="button" className="link-acao" onClick={() => setNomeNovo(null)}>
                  Cancelar
                </button>
              </form>
            )}
          </section>

          <h3 className="gaveta-subtitulo">Mostrar só</h3>
          <select
            aria-label="Filtrar por status"
            value={filtros.status}
            onChange={(e) => setFiltros({ ...filtros, status: e.target.value as Filtros['status'] })}
          >
            <option value="todos">Todos os status</option>
            {STATUS_LIST.map((s) => (
              <option key={s} value={s}>
                {ROTULO_STATUS[s]}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar por prioridade"
            value={filtros.prioridade}
            onChange={(e) => setFiltros({ ...filtros, prioridade: e.target.value as Filtros['prioridade'] })}
          >
            <option value="todas">Todas as prioridades</option>
            {PRIORIDADES.map((p) => (
              <option key={p} value={p}>
                {ROTULO_PRIORIDADE[p]}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar por categoria"
            value={filtros.categoria}
            onChange={(e) => setFiltros({ ...filtros, categoria: e.target.value as Filtros['categoria'] })}
          >
            <option value="todas">Todas as categorias</option>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          {equipes.length > 0 && (
            <select
              aria-label="Filtrar por equipe"
              value={filtros.equipeId ?? ''}
              onChange={(e) => setFiltros({ ...filtros, equipeId: e.target.value })}
            >
              <option value="">Todas as equipes</option>
              {equipes.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.nome}
                </option>
              ))}
            </select>
          )}
          {tags.length > 0 && (
            <select
              aria-label="Filtrar por tag"
              value={filtros.tag ?? ''}
              onChange={(e) => setFiltros({ ...filtros, tag: e.target.value })}
            >
              <option value="">Todas as tags</option>
              {tags.map(({ tag, quantidade }) => (
                <option key={tag} value={tag}>
                  #{tag} ({quantidade})
                </option>
              ))}
            </select>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={filtros.apenasAtivos}
              onChange={(e) => setFiltros({ ...filtros, apenasAtivos: e.target.checked })}
            />
            Só ativos
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(filtros.semTecnico)}
              onChange={(e) => setFiltros({ ...filtros, semTecnico: e.target.checked })}
            />
            Sem técnico
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(filtros.urgentes)}
              onChange={(e) => setFiltros({ ...filtros, urgentes: e.target.checked })}
            />
            Alta/crítica
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={filtros.responsavel === nomeUsuario}
              onChange={(e) => setFiltros({ ...filtros, responsavel: e.target.checked ? nomeUsuario : '' })}
            />
            Só meus
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(filtros.precisaDeVoce)}
              onChange={(e) => setFiltros({ ...filtros, precisaDeVoce: e.target.checked })}
            />
            Precisa de você agora
          </label>
          {podeExportarCsv && (
            <button
              type="button"
              className="link-acao gaveta-exportar"
              onClick={exportar}
              disabled={lista.length === 0}
              aria-label="Exportar CSV"
            >
              <Download size={16} className="icone" />
              Exportar estes {lista.length} em CSV
            </button>
          )}
          <footer className="gaveta-rodape">
            <button
              type="button"
              className="botao-secundario"
              onClick={() => setFiltros({ ...FILTROS_VAZIOS, busca: filtros.busca })}
              disabled={filtrosAtivos === 0}
            >
              <FilterX size={16} className="icone" />
              Limpar
            </button>
            <button type="button" className="botao-primario" onClick={fecharGaveta}>
              Ver {lista.length} {lista.length === 1 ? 'chamado' : 'chamados'}
            </button>
          </footer>
        </div>
      </section>
      </div>

      {loteAtivo && selecionadosNaLista.length > 0 && (
        <section className="barra-lote" aria-label="Ações em lote">
          <strong>
            {selecionadosNaLista.length} {selecionadosNaLista.length === 1 ? 'selecionado' : 'selecionados'}
          </strong>
          <select aria-label="Atribuir em lote" value={loteTecnico} onChange={(e) => setLoteTecnico(e.target.value)}>
            <option value="">Atribuir para…</option>
            <option value="__nenhum__">Ninguém (remover)</option>
            {tecnicos.map((nome) => (
              <option key={nome} value={nome}>{nome}</option>
            ))}
          </select>
          <select aria-label="Status em lote" value={loteStatus} onChange={(e) => setLoteStatus(e.target.value)}>
            <option value="">Mudar status…</option>
            {STATUS_LIST.map((st) => (
              <option key={st} value={st}>{ROTULO_STATUS[st]}</option>
            ))}
          </select>
          <select aria-label="Prioridade em lote" value={lotePrioridade} onChange={(e) => setLotePrioridade(e.target.value)}>
            <option value="">Prioridade…</option>
            {PRIORIDADES.map((pr) => (
              <option key={pr} value={pr}>{ROTULO_PRIORIDADE[pr]}</option>
            ))}
          </select>
          {equipes.length > 0 && (
            <select aria-label="Equipe em lote" value={loteEquipe} onChange={(e) => setLoteEquipe(e.target.value)}>
              <option value="">Mover para equipe…</option>
              {equipes.map((eq) => (
                <option key={eq.id} value={eq.id}>{eq.nome}</option>
              ))}
            </select>
          )}
          <button type="button" className="botao-primario botao-pequeno" onClick={aplicarLote}>
            Aplicar nos {selecionadosNaLista.length}
          </button>
          <button type="button" className="link-acao" onClick={() => setSelecionados(new Set())}>
            Limpar seleção
          </button>
        </section>
      )}

      {lista.length === 0 ? (
        <section className="painel">
          <EstadoVazio
            icone={semFiltro ? Plus : SearchX}
            titulo={semFiltro ? 'Nenhum chamado por aqui' : 'Nenhum chamado encontrado'}
            texto={
              semFiltro
                ? 'Quando alguém abrir um chamado, ele aparece nesta fila.'
                : 'Nenhum chamado combina com esses filtros. Tente outras palavras ou limpe os filtros.'
            }
            acao={
              semFiltro
                ? { rotulo: 'Abrir um chamado', onClick: onNovo, icone: Plus }
                : { rotulo: 'Limpar filtros', onClick: limparTudo, icone: FilterX }
            }
          />
        </section>
      ) : visao === 'quadro' ? (
        <QuadroKanban
          chamados={lista}
          agora={agora}
          usuario={usuario}
          podeGerenciar={podeGerenciar}
          destacadoId={destacadoId}
          onAbrir={abrirEstavel}
          onMover={pedirMudancaEstavel}
          onAssumir={assumirEstavel}
          onVerNaLista={(status) => {
            setFiltros({ ...filtros, status });
            onMudarVisao('lista');
          }}
        />
      ) : (
        <section className="painel sem-padding">
          <div className="tabela-wrap">
            <table className="tabela tabela-fila">
              <thead>
                <tr>
                  {loteAtivo && (
                    <th scope="col" className="coluna-selecao">
                      <input
                        type="checkbox"
                        aria-label="Selecionar todos os chamados exibidos"
                        checked={listaExibida.length > 0 && listaExibida.every((c) => selecionados.has(c.id))}
                        onChange={(e) =>
                          setSelecionados(e.target.checked ? new Set(listaExibida.map((c) => c.id)) : new Set())
                        }
                      />
                    </th>
                  )}
                  <th scope="col" className="coluna-chamado">Chamado</th>
                  <th scope="col">Status</th>
                  <th scope="col">Prioridade</th>
                  <th scope="col">SLA</th>
                  <th scope="col">Responsável</th>
                  {podeGerenciar && (
                    <th scope="col" className="coluna-acoes">
                      <span className="visualmente-oculto">Ação</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {listaExibida.map((c, i) => (
                  <LinhaChamado
                    key={c.id}
                    chamado={c}
                    indice={i}
                    agora={agora}
                    usuario={usuario}
                    podeGerenciar={podeGerenciar}
                    loteAtivo={loteAtivo}
                    destacado={c.id === destacadoId}
                    selecionado={selecionados.has(c.id)}
                    onAbrir={abrirEstavel}
                    onAlternarSelecao={alternarSelecaoEstavel}
                    onAssumir={assumirEstavel}
                    onPedirMudanca={pedirMudancaEstavel}
                  />
                ))}
              </tbody>
            </table>
          </div>
          {lista.length > limiteExibicao && (
            <div className="tabela-rodape">
              <span>Mostrando {limiteExibicao} de {lista.length} chamados.</span>
              <button type="button" className="botao-secundario botao-pequeno" onClick={() => setLimiteExibicao((n) => n + 100)}>
                Mostrar mais 100
              </button>
            </div>
          )}
        </section>
      )}

      {confirmandoLote && (() => {
        const encerra = confirmandoLote.acao.status === 'fechado' ? 'fechar' : 'resolver';
        const previa = previaLote(confirmandoLote.chamados, confirmandoLote.acao);
        const n = previa.vaoMudar.length;
        const curta = solucaoLote.trim().length < MIN_SOLUCAO;
        return (
          <ConfirmarModal
            titulo={`${encerra === 'fechar' ? 'Fechar' : 'Resolver'} ${n} ${n === 1 ? 'chamado' : 'chamados'}?`}
            mensagem={
              <>
                <p>
                  {n > 0 ? (
                    <>
                      Vão para {encerra === 'fechar' ? 'Fechado' : 'Resolvido'}: <strong data-testid="lote-codigos">{previa.vaoMudar.join(', ')}</strong>.
                    </>
                  ) : (
                    'Nenhum dos selecionados pode ir para esse status agora.'
                  )}
                </p>
                {previa.ficamDeFora.length > 0 && (
                  <p className="texto-suave">
                    Ficam de fora: {previa.ficamDeFora.map((i) => `${i.codigo} (${i.motivo})`).join('; ')}.
                  </p>
                )}
                <label>
                  Solução aplicada
                  <textarea
                    maxLength={20000}
                    rows={4}
                    autoFocus
                    value={solucaoLote}
                    onChange={(e) => setSolucaoLote(e.target.value)}
                    placeholder="Ex.: troquei o cabo de rede do andar e testei com cada pessoa."
                  />
                </label>
                <p className="texto-suave">A mesma solução vai como comentário para quem abriu cada chamado, antes de mudar o status.</p>
                {curta && (tentouLote || solucaoLote.trim().length > 0) && (
                  <p className="erro-campo" role="alert">Descreva a solução com pelo menos {MIN_SOLUCAO} caracteres. Sem ela, nada muda.</p>
                )}
              </>
            }
            rotuloConfirmar={`Registrar solução e ${encerra}`}
            onCancelar={() => setConfirmandoLote(null)}
            onConfirmar={confirmarLote}
          />
        );
      })()}
      {confirmando && (
        <ConfirmarModal
          titulo="Fechar chamado?"
          mensagem={
            <p>
              <strong>
                {confirmando.chamado.codigo} · {confirmando.chamado.titulo}
              </strong>{' '}
              será fechado e sai da fila ativa. Ele só volta se alguém reabrir.
            </p>
          }
          rotuloConfirmar="Fechar chamado"
          onCancelar={() => setConfirmando(null)}
          onConfirmar={() => {
            const { chamado, para } = confirmando;
            setConfirmando(null);
            mover(chamado, para);
          }}
        />
      )}
      {resolvendo && (
        <ConfirmarModal
          titulo="Resolver chamado"
          mensagem={
            <>
              <p>
                O que foi feito em <strong>{resolvendo.codigo}</strong>? A solução vai como comentário para{' '}
                {resolvendo.solicitante}.
              </p>
              <label>
                Solução aplicada
                <textarea
                  maxLength={20000}
                  rows={4}
                  autoFocus
                  value={solucao}
                  onChange={(e) => setSolucao(e.target.value)}
                  placeholder="Ex.: reinstalei o driver da impressora e testei com o usuário."
                />
              </label>
              {solucao.trim().length > 0 && solucao.trim().length < 5 && (
                <p className="erro-campo" role="alert">Descreva a solução com pelo menos 5 caracteres.</p>
              )}
            </>
          }
          rotuloConfirmar="Registrar solução e resolver"
          onCancelar={() => setResolvendo(null)}
          onConfirmar={() => void confirmarResolver()}
        />
      )}
      {assumindoDeOutro && (
        <ConfirmarModal
          titulo="Assumir chamado de outra pessoa?"
          mensagem={
            <p>
              <strong>{assumindoDeOutro.codigo}</strong> está com <strong>{assumindoDeOutro.tecnico}</strong>. Assumir
              mesmo assim? A troca fica registrada no histórico.
            </p>
          }
          rotuloConfirmar="Assumir mesmo assim"
          onCancelar={() => setAssumindoDeOutro(null)}
          onConfirmar={() => {
            const c = assumindoDeOutro;
            setAssumindoDeOutro(null);
            onAtualizar(assumirChamado(c, usuario), `${c.codigo} atribuído a você.`);
          }}
        />
      )}
    </>
  );
}

/**
 * Linha da fila memoizada: "Mostrar mais", marcar seleção ou digitar na busca
 * não re-renderizam as linhas já exibidas (só a que mudou). Callbacks vêm
 * estáveis do pai (useEstavel); `agora` muda a cada minuto (SLA ao vivo).
 */
const LinhaChamado = memo(function LinhaChamado({
  chamado: c,
  indice,
  agora,
  usuario,
  podeGerenciar,
  loteAtivo,
  destacado,
  selecionado,
  onAbrir,
  onAlternarSelecao,
  onAssumir,
  onPedirMudanca,
}: {
  chamado: Chamado;
  indice: number;
  agora: Date;
  usuario: Usuario;
  podeGerenciar: boolean;
  loteAtivo: boolean;
  destacado: boolean;
  selecionado: boolean;
  onAbrir: (id: string) => void;
  onAlternarSelecao: (id: string) => void;
  onAssumir: (c: Chamado) => void;
  onPedirMudanca: (c: Chamado, para: Status) => void;
}) {
  // Uma ação por linha: sem responsável, Assumir; com responsável, o próximo passo
  // do fluxo (Iniciar, Resolver, Fechar). Assumir de outra pessoa fica no detalhe.
  const assume = podeGerenciar && !c.tecnico && podeAssumir(c, usuario);
  const acao = podeGerenciar && !assume ? proximaAcao(c) : null;
  const IcAcao = acao ? ICONE_STATUS[acao.para] : null;
  return (
    <tr
      onClick={() => onAbrir(c.id)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onAbrir(c.id);
        }
      }}
      tabIndex={0}
      aria-label={`Abrir chamado ${c.codigo}: ${c.titulo}`}
      className={`linha-clicavel entrada-escalonada ${destacado ? 'destaque' : ''}`}
      style={{ '--i': Math.min(indice, 12) } as CSSProperties}
    >
      {loteAtivo && (
        <td
          className="celula-selecao"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <input
            type="checkbox"
            aria-label={`Selecionar chamado ${c.codigo}`}
            checked={selecionado}
            onChange={() => onAlternarSelecao(c.id)}
          />
        </td>
      )}
      <td className="celula-principal">
        <span className="titulo-chamado">{c.titulo}</span>
        <small className="fila-meta">
          <span className="codigo">{c.codigo}</span>
          {' · '}
          {c.solicitante}
          {' · '}
          {c.categoria}
          {' · '}
          <time dateTime={c.criadoEm} title={`Aberto em ${formatarData(c.criadoEm)}`}>
            {tempoRelativo(c.criadoEm, agora)}
          </time>
          {c.tags && c.tags.length > 0 && (
            <span className="fila-tags"> · {c.tags.map((t) => `#${t}`).join(' ')}</span>
          )}
        </small>
      </td>
      <td data-label="Status">
        <MarcadorStatus status={c.status} />
      </td>
      <td data-label="Prioridade">
        <MarcadorPrioridade prioridade={c.prioridade} />
      </td>
      <td data-label="SLA">
        <TextoSla chamado={c} agora={agora} />
      </td>
      <td data-label="Responsável" className="celula-responsavel">
        {c.tecnico ? c.tecnico : <span className="texto-suave">Ninguém ainda</span>}
      </td>
      {podeGerenciar && (
        <td
          className="celula-acoes"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {assume && (
            <button
              type="button"
              className="botao-acao"
              onClick={() => onAssumir(c)}
              aria-label={`Assumir chamado ${c.codigo}`}
              title="Atribuir a mim"
            >
              <UserPlus size={14} className="icone" />
              Assumir
            </button>
          )}
          {acao && IcAcao && (
            <button
              type="button"
              className="botao-acao"
              onClick={() => onPedirMudanca(c, acao.para)}
              aria-label={`${acao.descricao}: ${c.codigo}`}
              title={acao.descricao}
            >
              <IcAcao size={14} className="icone" />
              {acao.rotulo}
            </button>
          )}
        </td>
      )}
    </tr>
  );
});

/** Quantos filtros da gaveta (status, prioridade, categoria e caixas) estão ligados — a busca fica de fora. */
function contarFiltrosAtivos(f: Filtros): number {
  return [
    f.status !== 'todos',
    f.prioridade !== 'todas',
    f.categoria !== 'todas',
    f.apenasAtivos,
    Boolean(f.semTecnico),
    Boolean(f.urgentes),
    Boolean(f.responsavel),
    Boolean(f.tag),
    Boolean(f.precisaDeVoce),
    Boolean(f.equipeId),
  ].filter(Boolean).length;
}
