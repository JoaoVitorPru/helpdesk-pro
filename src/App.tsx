import { useEffect, useMemo, useState } from 'react';
import {
  CATEGORIAS,
  DIAS_SEMANA,
  PERIODOS,
  PRIORIDADES,
  ROTULO_PERIODO,
  ROTULO_PRIORIDADE,
  ROTULO_SLA,
  ROTULO_STATUS,
  SLA_HORAS,
  STATUS_LIST,
  TRANSICOES,
  aplicarTransicao,
  calcularMetricas,
  estadoSla,
  filtrarChamados,
  filtrarPorPeriodo,
  formatarDuracao,
  prazoSla,
  rankingTecnicos,
  tempoRestanteSla,
  type Categoria,
  type Chamado,
  type Filtros,
  type Periodo,
  type Prioridade,
  type Status,
} from './lib/domain';
import { TECNICOS, chamadosSeed } from './lib/seed';

const CHAVE_STORAGE = 'helpdesk-pro-chamados-v1';
const CHAVE_USUARIO = 'helpdesk-pro-usuario';

interface Usuario {
  nome: string;
  papel: 'tecnico' | 'solicitante';
}

const PERFIS_DEMO: Usuario[] = [
  { nome: 'João Prudencio', papel: 'tecnico' },
  { nome: 'Fernanda Rocha', papel: 'solicitante' },
];

type Tela = 'dashboard' | 'chamados' | 'novo';

function carregarChamados(): Chamado[] {
  try {
    const salvo = localStorage.getItem(CHAVE_STORAGE);
    if (salvo) {
      const lista = JSON.parse(salvo) as Chamado[];
      // Dados salvos antes dos contadores de reabertura existirem.
      return lista.map((c) => ({
        ...c,
        reaberturas: c.reaberturas ?? 0,
        resolucoes:
          c.resolucoes ?? (c.status === 'resolvido' || c.status === 'fechado' ? 1 : 0),
      }));
    }
  } catch {
    /* ignora e usa seed */
  }
  return chamadosSeed();
}

function formatarData(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function iniciais(nome: string): string {
  return nome
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}

export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(() => {
    try {
      const salvo = localStorage.getItem(CHAVE_USUARIO);
      return salvo ? (JSON.parse(salvo) as Usuario) : null;
    } catch {
      return null;
    }
  });
  const [chamados, setChamados] = useState<Chamado[]>(carregarChamados);
  const [tela, setTela] = useState<Tela>('dashboard');
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [agora, setAgora] = useState(new Date());

  useEffect(() => {
    localStorage.setItem(CHAVE_STORAGE, JSON.stringify(chamados));
  }, [chamados]);

  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const selecionado = chamados.find((c) => c.id === selecionadoId) ?? null;
  const metricas = useMemo(() => calcularMetricas(chamados, agora), [chamados, agora]);

  function entrar(u: Usuario) {
    setUsuario(u);
    localStorage.setItem(CHAVE_USUARIO, JSON.stringify(u));
  }

  function sair() {
    setUsuario(null);
    localStorage.removeItem(CHAVE_USUARIO);
    setSelecionadoId(null);
    setTela('dashboard');
  }

  function atualizarChamado(novo: Chamado) {
    setChamados((lista) => lista.map((c) => (c.id === novo.id ? novo : c)));
  }

  function criarChamado(dados: {
    titulo: string;
    descricao: string;
    categoria: Categoria;
    prioridade: Prioridade;
    departamento: string;
  }) {
    if (!usuario) return;
    const numero = 1049 + chamados.filter((c) => !c.id.startsWith('seed-')).length;
    const iso = new Date().toISOString();
    const novo: Chamado = {
      id: `ch-${Date.now()}`,
      codigo: `CH-${numero}`,
      ...dados,
      status: 'aberto',
      solicitante: usuario.nome,
      tecnico: null,
      criadoEm: iso,
      atualizadoEm: iso,
      resolvidoEm: null,
      reaberturas: 0,
      resolucoes: 0,
      comentarios: [],
      historico: [
        { id: `ev-${Date.now()}`, descricao: `Chamado aberto por ${usuario.nome}`, criadoEm: iso },
      ],
    };
    setChamados((lista) => [novo, ...lista]);
    setSelecionadoId(novo.id);
    setTela('chamados');
  }

  function restaurarDemo() {
    setChamados(chamadosSeed());
    setSelecionadoId(null);
  }

  if (!usuario) return <TelaLogin onEntrar={entrar} />;

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="marca">
          <div className="marca-icone">H</div>
          <div>
            <strong>HelpDesk Pro</strong>
            <span>Suporte de TI</span>
          </div>
        </div>
        <nav>
          <button
            className={tela === 'dashboard' && !selecionado ? 'ativo' : ''}
            onClick={() => {
              setTela('dashboard');
              setSelecionadoId(null);
            }}
          >
            Dashboard
          </button>
          <button
            className={tela === 'chamados' ? 'ativo' : ''}
            onClick={() => {
              setTela('chamados');
              setSelecionadoId(null);
            }}
          >
            Chamados
            <span className="contador">{metricas.ativos}</span>
          </button>
          <button
            className={tela === 'novo' ? 'ativo' : ''}
            onClick={() => {
              setTela('novo');
              setSelecionadoId(null);
            }}
          >
            Novo chamado
          </button>
        </nav>
        <div className="sidebar-rodape">
          <div className="usuario">
            <span className="avatar">{iniciais(usuario.nome)}</span>
            <div>
              <strong>{usuario.nome}</strong>
              <span>{usuario.papel === 'tecnico' ? 'Técnico de suporte' : 'Solicitante'}</span>
            </div>
          </div>
          <button className="link-sair" onClick={sair}>
            Sair
          </button>
          <button className="link-sair" onClick={restaurarDemo}>
            Restaurar dados de exemplo
          </button>
        </div>
      </aside>

      <main className="conteudo">
        {selecionado ? (
          <DetalheChamado
            chamado={selecionado}
            usuario={usuario}
            agora={agora}
            onVoltar={() => setSelecionadoId(null)}
            onAtualizar={atualizarChamado}
          />
        ) : tela === 'dashboard' ? (
          <Dashboard
            chamados={chamados}
            agora={agora}
            onAbrir={(id) => setSelecionadoId(id)}
            onVerChamados={() => setTela('chamados')}
          />
        ) : tela === 'chamados' ? (
          <ListaChamados
            chamados={chamados}
            agora={agora}
            onAbrir={(id) => setSelecionadoId(id)}
            onNovo={() => setTela('novo')}
          />
        ) : (
          <NovoChamado onCriar={criarChamado} onCancelar={() => setTela('chamados')} />
        )}
      </main>
    </div>
  );
}

function TelaLogin({ onEntrar }: { onEntrar: (u: Usuario) => void }) {
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!email.includes('@')) {
      setErro('Informe um e-mail válido para continuar.');
      return;
    }
    const nome = email
      .split('@')[0]
      .split(/[._-]/)
      .filter(Boolean)
      .map((p) => p[0].toUpperCase() + p.slice(1))
      .join(' ');
    onEntrar({ nome: nome || 'Usuário', papel: 'solicitante' });
  }

  return (
    <div className="login-fundo">
      <div className="login-caixa">
        <div className="marca marca-login">
          <div className="marca-icone">H</div>
          <div>
            <strong>HelpDesk Pro</strong>
            <span>Central de suporte de TI</span>
          </div>
        </div>
        <h1>Acesse a central de chamados</h1>
        <p className="texto-suave">
          Ambiente de demonstração: entre com um perfil de exemplo ou qualquer e-mail para testar
          abertura, atendimento e SLA de chamados.
        </p>
        <div className="perfis-demo">
          {PERFIS_DEMO.map((p) => (
            <button key={p.nome} className="perfil-demo" onClick={() => onEntrar(p)}>
              <span className="avatar">{iniciais(p.nome)}</span>
              <span>
                <strong>{p.nome}</strong>
                <small>
                  {p.papel === 'tecnico' ? 'Técnico de suporte' : 'Solicitante · Financeiro'}
                </small>
              </span>
            </button>
          ))}
        </div>
        <form onSubmit={enviar} className="login-form">
          <label>
            Ou entre com seu e-mail
            <input
              type="email"
              placeholder="voce@empresa.com.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {erro && <p className="erro">{erro}</p>}
          <button type="submit" className="botao-primario">
            Entrar
          </button>
        </form>
      </div>
    </div>
  );
}

function BadgePrioridade({ prioridade }: { prioridade: Prioridade }) {
  return <span className={`badge prioridade-${prioridade}`}>{ROTULO_PRIORIDADE[prioridade]}</span>;
}

function BadgeStatus({ status }: { status: Status }) {
  return <span className={`badge status-${status}`}>{ROTULO_STATUS[status]}</span>;
}

function BadgeSla({ chamado, agora }: { chamado: Chamado; agora: Date }) {
  const estado = estadoSla(chamado, agora);
  return (
    <span className={`badge sla-${estado}`} title={tempoRestanteSla(chamado, agora)}>
      {ROTULO_SLA[estado]}
    </span>
  );
}

function Dashboard({
  chamados,
  agora,
  onAbrir,
  onVerChamados,
}: {
  chamados: Chamado[];
  agora: Date;
  onAbrir: (id: string) => void;
  onVerChamados: () => void;
}) {
  const [periodo, setPeriodo] = useState<Periodo>('tudo');
  const doPeriodo = filtrarPorPeriodo(chamados, periodo, agora);
  const m = calcularMetricas(doPeriodo, agora);
  const ranking = rankingTecnicos(chamados, periodo, agora);
  const vencidos = doPeriodo
    .filter((c) => estadoSla(c, agora) === 'vencido')
    .sort((a, b) => prazoSla(a).getTime() - prazoSla(b).getTime());
  const urgentes = filtrarChamados(doPeriodo, {
    busca: '',
    status: 'todos',
    prioridade: 'todas',
    categoria: 'todas',
    apenasAtivos: true,
  }).slice(0, 5);
  const maxPrioridade = Math.max(1, ...Object.values(m.porPrioridade));
  const categoriasOrdenadas = CATEGORIAS.map((c) => [c, m.porCategoria[c]] as const)
    .filter(([, q]) => q > 0)
    .sort((a, b) => b[1] - a[1]);
  const maxCategoria = Math.max(1, ...categoriasOrdenadas.map(([, q]) => q));
  const maxDiaSemana = Math.max(1, ...m.porDiaSemana);
  const maxTempoCategoria = Math.max(1, ...m.tempoMedioPorCategoria.map((t) => t.mediaHoras));
  const maxRanking = Math.max(1, ...ranking.map((r) => r.resolvidos));

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Dashboard</h1>
          <p className="texto-suave">
            Visão geral da fila de suporte e dos prazos de SLA
            {periodo !== 'tudo' ? ' — chamados abertos no período selecionado' : ''}.
          </p>
        </div>
        <div className="cabecalho-acoes">
          <div className="seletor-periodo" role="group" aria-label="Período do dashboard">
            {PERIODOS.map((p) => (
              <button
                key={p}
                className={periodo === p ? 'ativo' : ''}
                onClick={() => setPeriodo(p)}
              >
                {ROTULO_PERIODO[p]}
              </button>
            ))}
          </div>
          <button className="botao-primario" onClick={onVerChamados}>
            Ver chamados
          </button>
        </div>
      </header>

      {vencidos.length > 0 && (
        <section className="alerta-sla" role="alert">
          <span className="alerta-icone" aria-hidden="true">
            !
          </span>
          <div className="alerta-conteudo">
            <strong>
              {vencidos.length}{' '}
              {vencidos.length === 1 ? 'chamado com SLA vencido' : 'chamados com SLA vencido'}
            </strong>
            <ul>
              {vencidos.slice(0, 3).map((c) => (
                <li key={c.id}>
                  <button onClick={() => onAbrir(c.id)}>
                    {c.codigo} · {c.titulo}
                    <small>
                      {' '}
                      — {tempoRestanteSla(c, agora).toLowerCase()}
                      {c.tecnico ? ` · com ${c.tecnico}` : ' · sem técnico'}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
            {vencidos.length > 3 && (
              <small className="texto-suave">
                e mais {vencidos.length - 3} na fila de chamados.
              </small>
            )}
          </div>
        </section>
      )}

      <section className="cartoes">
        <div className="cartao-metrica">
          <span>Chamados ativos</span>
          <strong>{m.ativos}</strong>
          <small>
            {m.abertos} abertos · {m.emAtendimento} em atendimento
          </small>
        </div>
        <div className="cartao-metrica">
          <span>SLA vencido</span>
          <strong className={m.slaVencidos > 0 ? 'texto-perigo' : ''}>{m.slaVencidos}</strong>
          <small>{m.slaEmRisco} em risco de vencer</small>
        </div>
        <div className="cartao-metrica">
          <span>Tempo médio de resolução</span>
          <strong>
            {m.tempoMedioResolucaoHoras !== null
              ? formatarDuracao(m.tempoMedioResolucaoHoras)
              : '—'}
          </strong>
          <small>{m.resolvidos + m.fechados} chamados encerrados</small>
        </div>
        <div className="cartao-metrica">
          <span>SLA cumprido</span>
          <strong>
            {m.percentualSlaCumprido !== null ? `${Math.round(m.percentualSlaCumprido)}%` : '—'}
          </strong>
          <small>dos chamados encerrados no prazo</small>
        </div>
        <div className="cartao-metrica">
          <span>Taxa de reabertura</span>
          <strong>
            {m.taxaReaberturaPercentual !== null
              ? `${Math.round(m.taxaReaberturaPercentual)}%`
              : '—'}
          </strong>
          <small>
            {m.reaberturas} {m.reaberturas === 1 ? 'reabertura' : 'reaberturas'} em {m.resolucoes}{' '}
            {m.resolucoes === 1 ? 'resolução' : 'resoluções'}
          </small>
        </div>
      </section>

      <div className="grade-2">
        <div className="coluna">
          <section className="painel">
            <h2>Prioridade na fila</h2>
            {urgentes.length === 0 ? (
              <p className="texto-suave">Nenhum chamado ativo no período. Fila limpa!</p>
            ) : (
              <ul className="lista-urgentes">
                {urgentes.map((c) => (
                  <li key={c.id}>
                    <button onClick={() => onAbrir(c.id)}>
                      <span className="urgente-info">
                        <strong>
                          {c.codigo} · {c.titulo}
                        </strong>
                        <small>
                          {c.solicitante} · {c.departamento} ·{' '}
                          {c.tecnico ? `com ${c.tecnico}` : 'sem técnico'}
                        </small>
                      </span>
                      <span className="urgente-badges">
                        <BadgePrioridade prioridade={c.prioridade} />
                        <BadgeSla chamado={c} agora={agora} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="painel">
            <h2>Chamados abertos por dia da semana</h2>
            <div className="grafico-semana">
              {DIAS_SEMANA.map((dia, i) => (
                <div key={dia} className="coluna-dia">
                  <strong>{m.porDiaSemana[i]}</strong>
                  <div className="coluna-trilha">
                    <div
                      className="coluna-preenchimento"
                      style={{ height: `${(m.porDiaSemana[i] / maxDiaSemana) * 100}%` }}
                    />
                  </div>
                  <span>{dia}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="coluna">
          <section className="painel">
            <h2>Chamados por prioridade</h2>
            {PRIORIDADES.map((p) => (
              <div key={p} className="barra-linha">
                <span>
                  {ROTULO_PRIORIDADE[p]} <small>(SLA {SLA_HORAS[p]}h)</small>
                </span>
                <div className="barra-trilha">
                  <div
                    className={`barra-preenchimento prioridade-bg-${p}`}
                    style={{ width: `${(m.porPrioridade[p] / maxPrioridade) * 100}%` }}
                  />
                </div>
                <strong>{m.porPrioridade[p]}</strong>
              </div>
            ))}
          </section>
          <section className="painel">
            <h2>Chamados por categoria</h2>
            {categoriasOrdenadas.length === 0 ? (
              <p className="texto-suave">Nenhum chamado no período.</p>
            ) : (
              categoriasOrdenadas.map(([categoria, qtd]) => (
                <div key={categoria} className="barra-linha">
                  <span>{categoria}</span>
                  <div className="barra-trilha">
                    <div
                      className="barra-preenchimento categoria-bg"
                      style={{ width: `${(qtd / maxCategoria) * 100}%` }}
                    />
                  </div>
                  <strong>{qtd}</strong>
                </div>
              ))
            )}
          </section>
        </div>
      </div>

      <div className="grade-2 grade-inferior">
        <section className="painel">
          <h2>Tempo médio de resolução por categoria</h2>
          {m.tempoMedioPorCategoria.length === 0 ? (
            <p className="texto-suave">Nenhum chamado encerrado no período.</p>
          ) : (
            m.tempoMedioPorCategoria.map((t) => (
              <div key={t.categoria} className="barra-linha barra-linha-larga">
                <span>
                  {t.categoria}{' '}
                  <small>
                    ({t.quantidade} {t.quantidade === 1 ? 'chamado' : 'chamados'})
                  </small>
                </span>
                <div className="barra-trilha">
                  <div
                    className="barra-preenchimento tempo-bg"
                    style={{ width: `${(t.mediaHoras / maxTempoCategoria) * 100}%` }}
                  />
                </div>
                <strong>{formatarDuracao(t.mediaHoras)}</strong>
              </div>
            ))
          )}
        </section>

        <section className="painel">
          <h2>Ranking de técnicos</h2>
          <p className="texto-suave painel-sub">
            Chamados resolvidos {periodo === 'tudo' ? 'no total' : 'no período'}.
          </p>
          {ranking.length === 0 ? (
            <p className="texto-suave">Nenhuma resolução no período.</p>
          ) : (
            <ol className="ranking">
              {ranking.map((r, i) => (
                <li key={r.tecnico}>
                  <span className="ranking-posicao">{i + 1}º</span>
                  <span className="avatar avatar-pequeno">{iniciais(r.tecnico)}</span>
                  <span className="ranking-info">
                    <strong>{r.tecnico}</strong>
                    <small>
                      tempo médio de {formatarDuracao(r.tempoMedioHoras)}
                    </small>
                    <span className="barra-trilha ranking-barra">
                      <span
                        className="barra-preenchimento categoria-bg"
                        style={{ width: `${(r.resolvidos / maxRanking) * 100}%` }}
                      />
                    </span>
                  </span>
                  <strong className="ranking-total">
                    {r.resolvidos}
                    <small>{r.resolvidos === 1 ? ' resolvido' : ' resolvidos'}</small>
                  </strong>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}

function ListaChamados({
  chamados,
  agora,
  onAbrir,
  onNovo,
}: {
  chamados: Chamado[];
  agora: Date;
  onAbrir: (id: string) => void;
  onNovo: () => void;
}) {
  const [filtros, setFiltros] = useState<Filtros>({
    busca: '',
    status: 'todos',
    prioridade: 'todas',
    categoria: 'todas',
    apenasAtivos: false,
  });
  const lista = filtrarChamados(chamados, filtros);

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Chamados</h1>
          <p className="texto-suave">
            {lista.length} de {chamados.length} chamados · ativos e mais urgentes primeiro
          </p>
        </div>
        <button className="botao-primario" onClick={onNovo}>
          + Novo chamado
        </button>
      </header>

      <section className="filtros">
        <input
          type="search"
          placeholder="Buscar por código, título, solicitante ou técnico…"
          value={filtros.busca}
          onChange={(e) => setFiltros({ ...filtros, busca: e.target.value })}
        />
        <select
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
          value={filtros.prioridade}
          onChange={(e) =>
            setFiltros({ ...filtros, prioridade: e.target.value as Filtros['prioridade'] })
          }
        >
          <option value="todas">Todas as prioridades</option>
          {PRIORIDADES.map((p) => (
            <option key={p} value={p}>
              {ROTULO_PRIORIDADE[p]}
            </option>
          ))}
        </select>
        <select
          value={filtros.categoria}
          onChange={(e) =>
            setFiltros({ ...filtros, categoria: e.target.value as Filtros['categoria'] })
          }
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
      </section>

      <section className="painel sem-padding">
        {lista.length === 0 ? (
          <p className="vazio">Nenhum chamado encontrado com esses filtros.</p>
        ) : (
          <div className="tabela-wrap">
            <table className="tabela">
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
                  <tr key={c.id} onClick={() => onAbrir(c.id)} className="linha-clicavel">
                    <td>
                      <strong className="codigo">{c.codigo}</strong>
                      <span className="titulo-chamado">{c.titulo}</span>
                      <small className="texto-suave">
                        {c.solicitante} · {c.departamento}
                      </small>
                    </td>
                    <td>{c.categoria}</td>
                    <td>
                      <BadgePrioridade prioridade={c.prioridade} />
                    </td>
                    <td>
                      <BadgeStatus status={c.status} />
                    </td>
                    <td>
                      <BadgeSla chamado={c} agora={agora} />
                      <small className="texto-suave bloco">{tempoRestanteSla(c, agora)}</small>
                    </td>
                    <td>{c.tecnico ?? <span className="texto-suave">Não atribuído</span>}</td>
                    <td>{formatarData(c.criadoEm)}</td>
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

function DetalheChamado({
  chamado,
  usuario,
  agora,
  onVoltar,
  onAtualizar,
}: {
  chamado: Chamado;
  usuario: Usuario;
  agora: Date;
  onVoltar: () => void;
  onAtualizar: (c: Chamado) => void;
}) {
  const [comentario, setComentario] = useState('');

  function mudarStatus(para: Status) {
    onAtualizar(aplicarTransicao(chamado, para));
  }

  function atribuir(tecnico: string) {
    const iso = new Date().toISOString();
    onAtualizar({
      ...chamado,
      tecnico: tecnico || null,
      atualizadoEm: iso,
      historico: [
        ...chamado.historico,
        {
          id: `ev-${Date.now()}`,
          descricao: tecnico ? `Atribuído para ${tecnico}` : 'Atribuição removida',
          criadoEm: iso,
        },
      ],
    });
  }

  function enviarComentario(e: React.FormEvent) {
    e.preventDefault();
    const texto = comentario.trim();
    if (!texto) return;
    const iso = new Date().toISOString();
    onAtualizar({
      ...chamado,
      atualizadoEm: iso,
      comentarios: [
        ...chamado.comentarios,
        { id: `cm-${Date.now()}`, autor: usuario.nome, papel: usuario.papel, texto, criadoEm: iso },
      ],
    });
    setComentario('');
  }

  return (
    <>
      <button className="link-voltar" onClick={onVoltar}>
        ← Voltar para chamados
      </button>
      <header className="cabecalho">
        <div>
          <p className="codigo-grande">{chamado.codigo}</p>
          <h1>{chamado.titulo}</h1>
          <p className="texto-suave">
            Aberto por {chamado.solicitante} · {chamado.departamento} ·{' '}
            {formatarData(chamado.criadoEm)}
          </p>
        </div>
        <div className="acoes-status">
          {TRANSICOES[chamado.status].map((para) => (
            <button
              key={para}
              className={para === 'resolvido' ? 'botao-primario' : 'botao-secundario'}
              onClick={() => mudarStatus(para)}
            >
              {para === 'em_atendimento' && chamado.status === 'aberto'
                ? 'Iniciar atendimento'
                : para === 'resolvido'
                  ? 'Marcar como resolvido'
                  : para === 'fechado'
                    ? 'Fechar chamado'
                    : para === 'aberto'
                      ? chamado.status === 'fechado'
                        ? 'Reabrir chamado'
                        : 'Voltar para a fila'
                      : 'Voltar para atendimento'}
            </button>
          ))}
        </div>
      </header>

      <div className="grade-detalhe">
        <div className="coluna">
          <section className="painel">
            <h2>Descrição</h2>
            <p className="descricao">{chamado.descricao}</p>
          </section>

          <section className="painel">
            <h2>Comentários</h2>
            {chamado.comentarios.length === 0 ? (
              <p className="texto-suave">Nenhum comentário ainda.</p>
            ) : (
              <ul className="comentarios">
                {chamado.comentarios.map((cm) => (
                  <li key={cm.id} className={cm.papel === 'tecnico' ? 'de-tecnico' : ''}>
                    <span className="avatar avatar-pequeno">{iniciais(cm.autor)}</span>
                    <div>
                      <strong>{cm.autor}</strong>
                      <small className="texto-suave">
                        {' '}
                        · {cm.papel === 'tecnico' ? 'Técnico' : 'Solicitante'} ·{' '}
                        {formatarData(cm.criadoEm)}
                      </small>
                      <p>{cm.texto}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={enviarComentario} className="form-comentario">
              <textarea
                rows={3}
                placeholder={`Responder como ${usuario.nome}…`}
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
              />
              <button type="submit" className="botao-primario" disabled={!comentario.trim()}>
                Enviar comentário
              </button>
            </form>
          </section>
        </div>

        <div className="coluna">
          <section className="painel">
            <h2>Detalhes</h2>
            <dl className="detalhes">
              <div>
                <dt>Status</dt>
                <dd>
                  <BadgeStatus status={chamado.status} />
                </dd>
              </div>
              <div>
                <dt>Prioridade</dt>
                <dd>
                  <BadgePrioridade prioridade={chamado.prioridade} />
                </dd>
              </div>
              <div>
                <dt>Categoria</dt>
                <dd>{chamado.categoria}</dd>
              </div>
              <div>
                <dt>SLA</dt>
                <dd>
                  <BadgeSla chamado={chamado} agora={agora} />
                  <small className="texto-suave bloco">
                    {tempoRestanteSla(chamado, agora)} · prazo de {SLA_HORAS[chamado.prioridade]}h
                  </small>
                </dd>
              </div>
              <div>
                <dt>Técnico responsável</dt>
                <dd>
                  <select value={chamado.tecnico ?? ''} onChange={(e) => atribuir(e.target.value)}>
                    <option value="">Não atribuído</option>
                    {TECNICOS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </dd>
              </div>
              <div>
                <dt>Última atualização</dt>
                <dd>{formatarData(chamado.atualizadoEm)}</dd>
              </div>
            </dl>
          </section>

          <section className="painel">
            <h2>Histórico</h2>
            <ul className="historico">
              {[...chamado.historico].reverse().map((ev) => (
                <li key={ev.id}>
                  <span className="ponto" />
                  <div>
                    <p>{ev.descricao}</p>
                    <small className="texto-suave">{formatarData(ev.criadoEm)}</small>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

function NovoChamado({
  onCriar,
  onCancelar,
}: {
  onCriar: (dados: {
    titulo: string;
    descricao: string;
    categoria: Categoria;
    prioridade: Prioridade;
    departamento: string;
  }) => void;
  onCancelar: () => void;
}) {
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState<Categoria>('Windows');
  const [prioridade, setPrioridade] = useState<Prioridade>('media');
  const [departamento, setDepartamento] = useState('Administrativo');
  const [erro, setErro] = useState('');

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (titulo.trim().length < 8) {
      setErro('Dê um título claro ao problema (mínimo de 8 caracteres).');
      return;
    }
    if (descricao.trim().length < 20) {
      setErro(
        'Descreva o problema com mais detalhes (mínimo de 20 caracteres): o que acontece, desde quando e o que você já tentou.',
      );
      return;
    }
    onCriar({
      titulo: titulo.trim(),
      descricao: descricao.trim(),
      categoria,
      prioridade,
      departamento,
    });
  }

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Novo chamado</h1>
          <p className="texto-suave">
            Descreva o problema com detalhes — quanto melhor a descrição, mais rápido o atendimento.
          </p>
        </div>
      </header>
      <form className="painel form-novo" onSubmit={enviar}>
        <label>
          Título do problema
          <input
            placeholder="Ex.: Outlook não sincroniza e pede senha toda hora"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
          />
        </label>
        <label>
          Descrição
          <textarea
            rows={5}
            placeholder="O que está acontecendo? Desde quando? Aparece alguma mensagem de erro? O que você já tentou?"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </label>
        <div className="grade-form">
          <label>
            Categoria
            <select value={categoria} onChange={(e) => setCategoria(e.target.value as Categoria)}>
              {CATEGORIAS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label>
            Prioridade
            <select value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade)}>
              {PRIORIDADES.map((p) => (
                <option key={p} value={p}>
                  {ROTULO_PRIORIDADE[p]} — SLA de {SLA_HORAS[p]}h
                </option>
              ))}
            </select>
          </label>
          <label>
            Departamento
            <select value={departamento} onChange={(e) => setDepartamento(e.target.value)}>
              {[
                'Administrativo',
                'Comercial',
                'Diretoria',
                'Expedição',
                'Financeiro',
                'Marketing',
                'Recursos Humanos',
              ].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
        </div>
        {erro && <p className="erro">{erro}</p>}
        <div className="acoes-form">
          <button type="button" className="botao-secundario" onClick={onCancelar}>
            Cancelar
          </button>
          <button type="submit" className="botao-primario">
            Abrir chamado
          </button>
        </div>
      </form>
    </>
  );
}
