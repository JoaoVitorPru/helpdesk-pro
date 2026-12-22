import { useState, type CSSProperties } from 'react';
import { Download, FilterX, Kanban, List, Plus, SearchX, UserPlus, X } from 'lucide-react';
import {
  CATEGORIAS,
  FILTROS_VAZIOS,
  PRIORIDADES,
  ROTULO_PRIORIDADE,
  ROTULO_STATUS,
  STATUS_LIST,
  chamadosParaCsv,
  filtrarChamados,
  filtrosIguais,
  filtrosProntos,
  aplicarTransicao,
  tempoRestanteSla,
  type Chamado,
  type Filtros,
  type FiltroSalvo,
  type Status,
  type Usuario,
} from '../lib/domain';
import { carregarFiltrosSalvos, filtroJaSalvo, gravarFiltrosSalvos, type VisaoChamados } from '../lib/armazenamento';
import { assumirChamado, exigeConfirmacao, podeAssumir, proximaAcao } from '../lib/fluxo';
import {
  Avatar,
  BadgePrioridade,
  BadgeSla,
  BadgeStatus,
  ConfirmarModal,
  EstadoVazio,
  RotuloCategoria,
} from '../componentes';
import { ICONE_STATUS } from '../icones';
import { baixarCsv, dataParaNomeArquivo, formatarData } from '../lib/util';
import { useToast } from '../toast';
import { QuadroKanban } from './QuadroKanban';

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
}) {
  const notificar = useToast();
  const nomeUsuario = usuario.nome;
  const [confirmando, setConfirmando] = useState<{ chamado: Chamado; para: Status } | null>(null);
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VAZIOS);
  const [salvos, setSalvos] = useState<FiltroSalvo[]>(carregarFiltrosSalvos);
  const [nomeNovo, setNomeNovo] = useState<string | null>(null);
  const lista = filtrarChamados(chamados, filtros);
  const prontos = filtrosProntos(nomeUsuario);
  const atalhos = [...prontos, ...salvos];
  const semFiltro = filtrosIguais(filtros, FILTROS_VAZIOS);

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
    gravarFiltrosSalvos(novos);
    setNomeNovo(null);
    notificar(`Filtro “${nome}” salvo.`);
  }

  function excluir(f: FiltroSalvo) {
    const novos = salvos.filter((s) => s.id !== f.id);
    setSalvos(novos);
    gravarFiltrosSalvos(novos);
    notificar(`Filtro “${f.nome}” excluído.`, 'info');
  }

  function mover(c: Chamado, para: Status) {
    onAtualizar(aplicarTransicao(c, para), `${c.codigo}: status alterado para ${ROTULO_STATUS[para]}.`);
  }

  /** Mudança de status vinda das ações rápidas ou do quadro; fechar pede confirmação. */
  function pedirMudanca(c: Chamado, para: Status) {
    if (exigeConfirmacao(para)) setConfirmando({ chamado: c, para });
    else mover(c, para);
  }

  function assumir(c: Chamado) {
    onAtualizar(assumirChamado(c, usuario), `${c.codigo} atribuído a você.`);
  }

  function exportar() {
    baixarCsv(`chamados-${dataParaNomeArquivo()}.csv`, chamadosParaCsv(lista, agora));
    notificar(`${lista.length} ${lista.length === 1 ? 'chamado exportado' : 'chamados exportados'} em CSV.`);
  }

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Chamados</h1>
          <p className="texto-suave">
            <strong className="contagem-fila">{lista.length}</strong> de {chamados.length} chamados · ativos e mais
            urgentes primeiro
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
          <button className="botao-secundario" onClick={exportar} disabled={lista.length === 0} title="Exporta os chamados filtrados">
            <Download size={16} className="icone" />
            Exportar CSV
          </button>
          <button className="botao-primario" onClick={onNovo} title="Novo chamado (atalho: n)">
            <Plus size={16} className="icone" />
            Novo chamado
          </button>
        </div>
      </header>

      <section className="filtros-salvos" aria-label="Filtros salvos">
        <span className="texto-suave">Filtros rápidos:</span>
        {atalhos.map((f) => {
          const ativo = filtrosIguais(filtros, f.filtros);
          const qtd = filtrarChamados(chamados, { ...FILTROS_VAZIOS, ...f.filtros }).length;
          return (
            <span key={f.id} className={`chip ${ativo ? 'ativo' : ''}`}>
              <button
                type="button"
                className="chip-aplicar"
                aria-pressed={ativo}
                onClick={() => setFiltros({ ...FILTROS_VAZIOS, ...f.filtros })}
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
        {nomeNovo === null ? (
          <button
            type="button"
            className="botao-secundario botao-pequeno"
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
            <button type="submit" className="botao-primario botao-pequeno" disabled={!nomeNovo.trim()}>
              Salvar
            </button>
            <button type="button" className="botao-secundario botao-pequeno" onClick={() => setNomeNovo(null)}>
              Cancelar
            </button>
          </form>
        )}
        {!semFiltro && (
          <button type="button" className="link-limpar" onClick={() => setFiltros(FILTROS_VAZIOS)}>
            Limpar filtros
          </button>
        )}
      </section>

      <section className="filtros">
        <input
          id="busca-fila"
          type="search"
          aria-label="Buscar chamados"
          placeholder="Buscar por código, título, solicitante ou técnico…  ( / )"
          value={filtros.busca}
          onChange={(e) => setFiltros({ ...filtros, busca: e.target.value })}
        />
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
      </section>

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
                : { rotulo: 'Limpar filtros', onClick: () => setFiltros(FILTROS_VAZIOS), icone: FilterX }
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
          onAbrir={onAbrir}
          onMover={pedirMudanca}
          onAssumir={assumir}
        />
      ) : (
        <section className="painel sem-padding">
          <div className="tabela-wrap">
            <table className="tabela tabela-cartoes">
              <thead>
                <tr>
                  <th>Chamado</th>
                  <th>Categoria</th>
                  <th>Prioridade</th>
                  <th>Status</th>
                  <th>SLA</th>
                  <th>Técnico</th>
                  <th>Aberto em</th>
                  {podeGerenciar && <th className="coluna-acoes">Ações</th>}
                </tr>
              </thead>
              <tbody>
                {lista.map((c, i) => {
                  const acao = podeGerenciar ? proximaAcao(c) : null;
                  const IcAcao = acao ? ICONE_STATUS[acao.para] : null;
                  const assume = podeGerenciar && podeAssumir(c, usuario);
                  return (
                    <tr
                      key={c.id}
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
                      className={`linha-clicavel entrada-escalonada ${c.id === destacadoId ? 'destaque' : ''}`}
                      style={{ '--i': Math.min(i, 12) } as CSSProperties}
                    >
                      <td className="celula-principal">
                        <strong className="codigo">{c.codigo}</strong>
                        <span className="titulo-chamado">{c.titulo}</span>
                        <small className="texto-suave">
                          {c.solicitante} · {c.departamento}
                        </small>
                      </td>
                      <td data-label="Categoria">
                        <RotuloCategoria categoria={c.categoria} />
                      </td>
                      <td data-label="Prioridade">
                        <BadgePrioridade prioridade={c.prioridade} />
                      </td>
                      <td data-label="Status">
                        <BadgeStatus status={c.status} />
                      </td>
                      <td data-label="SLA">
                        <BadgeSla chamado={c} agora={agora} />
                        <small className="texto-suave bloco">{tempoRestanteSla(c, agora)}</small>
                      </td>
                      <td data-label="Técnico">
                        {c.tecnico ? (
                          <span className="pessoa">
                            <Avatar nome={c.tecnico} tamanho="p" />
                            {c.tecnico}
                          </span>
                        ) : (
                          <span className="texto-suave">Não atribuído</span>
                        )}
                      </td>
                      <td data-label="Aberto em">{formatarData(c.criadoEm)}</td>
                      {podeGerenciar && (
                        <td
                          data-label="Ações"
                          className="celula-acoes"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <span className="acoes-rapidas">
                            {assume && (
                              <button
                                type="button"
                                className="botao-acao"
                                onClick={() => assumir(c)}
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
                                className="botao-acao botao-acao-principal"
                                onClick={() => pedirMudanca(c, acao.para)}
                                aria-label={`${acao.descricao}: ${c.codigo}`}
                                title={acao.descricao}
                              >
                                <IcAcao size={14} className="icone" />
                                {acao.rotulo}
                              </button>
                            )}
                          </span>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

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
    </>
  );
}
