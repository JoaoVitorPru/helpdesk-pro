import { useState } from 'react';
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
  tempoRestanteSla,
  type Chamado,
  type Filtros,
  type FiltroSalvo,
} from '../lib/domain';
import { carregarFiltrosSalvos, filtroJaSalvo, gravarFiltrosSalvos } from '../lib/armazenamento';
import { BadgePrioridade, BadgeSla, BadgeStatus } from '../componentes';
import { baixarCsv, dataParaNomeArquivo, formatarData } from '../lib/util';
import { useToast } from '../toast';

export function ListaChamados({
  chamados,
  agora,
  nomeUsuario,
  onAbrir,
  onNovo,
}: {
  chamados: Chamado[];
  agora: Date;
  nomeUsuario: string;
  onAbrir: (id: string) => void;
  onNovo: () => void;
}) {
  const notificar = useToast();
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
            {lista.length} de {chamados.length} chamados · ativos e mais urgentes primeiro
          </p>
        </div>
        <div className="cabecalho-acoes">
          <button className="botao-secundario" onClick={exportar} disabled={lista.length === 0}>
            Exportar CSV
          </button>
          <button className="botao-primario" onClick={onNovo}>
            + Novo chamado
          </button>
        </div>
      </header>

      <section className="filtros-salvos" aria-label="Filtros salvos">
        <span className="texto-suave">Filtros rápidos:</span>
        {atalhos.map((f) => {
          const ativo = filtrosIguais(filtros, f.filtros);
          return (
            <span key={f.id} className={`chip ${ativo ? 'ativo' : ''}`}>
              <button
                type="button"
                className="chip-aplicar"
                aria-pressed={ativo}
                onClick={() => setFiltros({ ...FILTROS_VAZIOS, ...f.filtros })}
              >
                {f.nome}
              </button>
              {!f.pronto && (
                <button
                  type="button"
                  className="chip-excluir"
                  aria-label={`Excluir filtro ${f.nome}`}
                  onClick={() => excluir(f)}
                >
                  ×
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

      <section className="painel sem-padding">
        {lista.length === 0 ? (
          <p className="vazio">Nenhum chamado encontrado com esses filtros.</p>
        ) : (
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
                </tr>
              </thead>
              <tbody>
                {lista.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => onAbrir(c.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onAbrir(c.id);
                      }
                    }}
                    tabIndex={0}
                    aria-label={`Abrir chamado ${c.codigo}: ${c.titulo}`}
                    className="linha-clicavel"
                  >
                    <td className="celula-principal">
                      <strong className="codigo">{c.codigo}</strong>
                      <span className="titulo-chamado">{c.titulo}</span>
                      <small className="texto-suave">
                        {c.solicitante} · {c.departamento}
                      </small>
                    </td>
                    <td data-label="Categoria">{c.categoria}</td>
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
                    <td data-label="Técnico">{c.tecnico ?? <span className="texto-suave">Não atribuído</span>}</td>
                    <td data-label="Aberto em">{formatarData(c.criadoEm)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
