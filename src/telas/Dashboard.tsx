import { useMemo, useState, type CSSProperties } from 'react';
import { ArrowRight, Award, CalendarClock, CircleCheck, Download, FileText, Pause, Play, Plus, TriangleAlert, type LucideIcon } from 'lucide-react';
import {
  CATEGORIAS,
  DIAS_SEMANA,
  PERIODOS,
  PRIORIDADES,
  ROTULO_PERIODO,
  ROTULO_PRIORIDADE,
  SLA_HORAS,
  calcularMetricas,
  estadoSla,
  filtrarChamados,
  filtrarPorPeriodo,
  formatarDuracao,
  prazoSla,
  rankingTecnicos,
  rodapeSlaVencido,
  resumoParaCsv,
  tempoRestanteSla,
  resumoPrimeiraResposta,
  FILTROS_VAZIOS,
  type Chamado,
  type Periodo,
  type PoliticaSla,
} from '../lib/domain';
import { descreverExpediente, ehHorarioUtil, feriadoDoDia, proximoInicioExpediente, rotuloRetomada } from '../lib/expediente';
import { Avatar, BadgePrioridade, BadgeSla, EstadoVazio, Estrelas } from '../componentes';
import { baixarCsv, dataParaNomeArquivo } from '../lib/util';
import { useToast } from '../toast';
import { useContagem } from '../hooks';
import { Relatorio } from './Relatorio';
import { medirQualidadeParecidos, preverEstouroSla, preverVolume } from '../lib/assistente';

/** Número que "conta" até o valor (respeita prefers-reduced-motion via useContagem). */
function Contagem({ valor, formatar = (n) => String(Math.round(n)) }: { valor: number; formatar?: (n: number) => string }) {
  const v = useContagem(valor);
  return <>{formatar(v)}</>;
}

const virgula = (n: number, casas = 1) => n.toFixed(casas).replace('.', ',');

function CartaoMetrica({
  i,
  rotulo,
  children,
  rodape,
  testId,
}: {
  i: number;
  rotulo: string;
  children: React.ReactNode;
  rodape: React.ReactNode;
  testId?: string;
}) {
  return (
    <div className="cartao-metrica entrada-escalonada" style={{ '--i': i } as CSSProperties} data-testid={testId}>
      <span>{rotulo}</span>
      {children}
      {rodape}
    </div>
  );
}

function SemDados({ icone, texto }: { icone: LucideIcon; texto: string }) {
  return <EstadoVazio compacto icone={icone} titulo={texto} />;
}

export function Dashboard({
  chamados,
  agora,
  politica,
  onAbrir,
  onVerChamados,
  onVerExpediente,
  podeExportarCsv = true,
  onExportado,
  onNovo,
}: {
  chamados: Chamado[];
  agora: Date;
  politica?: PoliticaSla;
  onAbrir: (id: string) => void;
  onVerChamados: () => void;
  onVerExpediente?: () => void;
  podeExportarCsv?: boolean;
  onExportado?: (nome: string) => void;
  /** Novo chamado saiu da navegação (v8): vira ação no topo de Hoje. Ausente = cargo sem permissão. */
  onNovo?: () => void;
}) {
  const notificar = useToast();
  const [periodo, setPeriodo] = useState<Periodo>('tudo');
  const [relatorioAberto, setRelatorioAberto] = useState(false);
  const doPeriodo = filtrarPorPeriodo(chamados, periodo, agora);
  const m = calcularMetricas(doPeriodo, agora);
  const ranking = rankingTecnicos(chamados, periodo, agora);
  const vencidos = doPeriodo
    .filter((c) => estadoSla(c, agora) === 'vencido')
    .sort((a, b) => prazoSla(a).getTime() - prazoSla(b).getTime());
  const urgentes = filtrarChamados(doPeriodo, { ...FILTROS_VAZIOS, apenasAtivos: true }).slice(0, 5);
  const maxPrioridade = Math.max(1, ...Object.values(m.porPrioridade));
  const categoriasOrdenadas = CATEGORIAS.map((c) => [c, m.porCategoria[c]] as const)
    .filter(([, q]) => q > 0)
    .sort((a, b) => b[1] - a[1]);
  const maxCategoria = Math.max(1, ...categoriasOrdenadas.map(([, q]) => q));
  const maxDiaSemana = Math.max(1, ...m.porDiaSemana);
  const maxTempoCategoria = Math.max(1, ...m.tempoMedioPorCategoria.map((t) => t.mediaHoras));
  const maxRanking = Math.max(1, ...ranking.map((r) => r.resolvidos));
  const primeira = politica ? resumoPrimeiraResposta(doPeriodo, agora, politica.expediente) : null;
  // Onda 3: previsões simples sobre todos os chamados visíveis (não só o período).
  const riscos = useMemo(() => preverEstouroSla(chamados, agora), [chamados, agora]);
  const volume = useMemo(() => preverVolume(chamados, agora), [chamados, agora]);
  // Memoizado: sem isso, o tick de 60s recalculava TF-IDF O(n²) a cada render.
  const qualidade = useMemo(() => medirQualidadeParecidos(chamados), [chamados]);
  const noExpediente = politica ? ehHorarioUtil(agora, politica.expediente) : true;
  const feriadoHoje = politica ? feriadoDoDia(agora, politica.expediente) : null;

  function exportar() {
    if (!podeExportarCsv) { notificar('Seu cargo não exporta relatórios (CSV).', 'erro'); return; }
    const nome = `resumo-dashboard-${periodo}-${dataParaNomeArquivo()}.csv`;
    baixarCsv(nome, resumoParaCsv(m));
    onExportado?.(nome);
    notificar('Resumo do dashboard exportado em CSV.');
  }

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
                aria-pressed={periodo === p}
                onClick={() => setPeriodo(p)}
              >
                {ROTULO_PERIODO[p]}
              </button>
            ))}
          </div>
          {podeExportarCsv && (<>
          <button
            className="botao-secundario botao-exportar"
            onClick={exportar}
            title="Baixa o resumo do período em CSV"
            aria-label="Exportar CSV"
          >
            <Download size={16} className="icone" />
            <span className="rotulo-opcional">Exportar CSV</span>
          </button>
          <button
            className="botao-secundario botao-exportar"
            onClick={() => setRelatorioAberto(true)}
            title="Abre o relatório do período para imprimir ou salvar em PDF"
            aria-label="Relatório do período"
          >
            <FileText size={16} className="icone" />
            <span className="rotulo-opcional">Relatório</span>
          </button>
          </>)}
          {onNovo && (
            <button className="botao-secundario" onClick={onNovo} title="Novo chamado (atalho: n)">
              <Plus size={16} className="icone" />
              Novo chamado
            </button>
          )}
          <button className="botao-primario" onClick={onVerChamados}>
            Ver chamados
            <ArrowRight size={16} className="icone" />
          </button>
        </div>
      </header>

      {vencidos.length > 0 && (
        <section className="alerta-sla" role="alert">
          <span className="alerta-icone" aria-hidden="true">
            <TriangleAlert size={17} />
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
              <small className="texto-suave">e mais {vencidos.length - 3} na fila de chamados.</small>
            )}
          </div>
        </section>
      )}

      <section className="cartoes">
        <CartaoMetrica
          i={0}
          rotulo="Chamados ativos"
          rodape={
            <small>
              {m.abertos} abertos · {m.emAtendimento} em atendimento
            </small>
          }
        >
          <strong>
            <Contagem valor={m.ativos} />
          </strong>
        </CartaoMetrica>
        <CartaoMetrica i={1} rotulo="SLA vencido" rodape={<small>{rodapeSlaVencido(m.slaVencidos, m.slaEmRisco)}</small>}>
          <strong className={m.slaVencidos > 0 ? 'texto-perigo' : ''}>
            <Contagem valor={m.slaVencidos} />
          </strong>
        </CartaoMetrica>
        <CartaoMetrica
          i={2}
          rotulo="Tempo médio de resolução"
          rodape={<small>média dos {m.resolvidos + m.fechados} chamados encerrados</small>}
        >
          <strong>
            {m.tempoMedioResolucaoHoras !== null ? formatarDuracao(m.tempoMedioResolucaoHoras) : '—'}
          </strong>
        </CartaoMetrica>
        <CartaoMetrica i={3} rotulo="SLA cumprido" rodape={<small>encerrados no prazo ÷ {m.resolvidos + m.fechados} encerrados</small>}>
          <strong>
            {m.percentualSlaCumprido !== null ? (
              <Contagem valor={m.percentualSlaCumprido} formatar={(n) => `${Math.round(n)}%`} />
            ) : (
              '—'
            )}
          </strong>
        </CartaoMetrica>
        <CartaoMetrica
          i={4}
          rotulo="Taxa de reabertura"
          rodape={
            <small>
              {m.reaberturas} {m.reaberturas === 1 ? 'reabertura' : 'reaberturas'} em {m.resolucoes}{' '}
              {m.resolucoes === 1 ? 'resolução' : 'resoluções'}
            </small>
          }
        >
          <strong>
            {m.taxaReaberturaPercentual !== null ? (
              <Contagem valor={m.taxaReaberturaPercentual} formatar={(n) => `${Math.round(n)}%`} />
            ) : (
              '—'
            )}
          </strong>
        </CartaoMetrica>
        <CartaoMetrica
          i={5}
          rotulo="Satisfação média"
          testId="cartao-satisfacao"
          rodape={
            <>
              {m.satisfacaoMedia !== null && <Estrelas nota={Math.round(m.satisfacaoMedia)} />}
              <small>
                {m.avaliacoes} {m.avaliacoes === 1 ? 'avaliação' : 'avaliações'}
              </small>
            </>
          }
        >
          <strong>
            {m.satisfacaoMedia !== null ? (
              <Contagem valor={m.satisfacaoMedia} formatar={(n) => `${virgula(n)} / 5`} />
            ) : (
              '—'
            )}
          </strong>
        </CartaoMetrica>
      </section>

      {politica && primeira && (
        <section className="faixa-sla" aria-label="Primeira resposta e expediente">
          <div className="faixa-sla-relogio">
            <span className={`faixa-sla-estado ${noExpediente ? 'correndo' : 'pausado'}`}>
              {noExpediente ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
              {noExpediente ? 'No expediente' : 'Fora do expediente'}
            </span>
            <span className="texto-suave">
              {descreverExpediente(politica.expediente)}
              {feriadoHoje ? ` · hoje é feriado (${feriadoHoje.nome})` : ''}
              {!noExpediente && ` · relógio volta ${rotuloRetomada(proximoInicioExpediente(agora, politica.expediente), agora)}`}
            </span>
          </div>
          <dl className="faixa-sla-numeros">
            <div>
              <dt>1ª resposta no prazo</dt>
              <dd>{primeira.percentualNoPrazo !== null ? `${Math.round(primeira.percentualNoPrazo)}%` : '—'}</dd>
            </div>
            <div>
              <dt>Média até 1ª resposta</dt>
              <dd>{primeira.mediaHorasUteis !== null ? `${formatarDuracao(primeira.mediaHorasUteis)} úteis` : '—'}</dd>
            </div>
            <div>
              <dt>Aguardando / atrasados</dt>
              <dd>
                {primeira.aguardando} / <span className={primeira.atrasados ? 'texto-perigo' : ''}>{primeira.atrasados}</span>
              </dd>
            </div>
            <div>
              <dt>SLA de resolução</dt>
              <dd>{politica.modo === 'comercial' ? 'Horário comercial' : '24×7 corrido'}</dd>
            </div>
          </dl>
          {onVerExpediente && (
            <button type="button" className="botao-secundario botao-pequeno" onClick={onVerExpediente}>
              <CalendarClock size={15} className="icone" />
              Expediente e feriados
            </button>
          )}
        </section>
      )}

      <div className="grade-2">
        <div className="coluna">
          <section className="painel">
            <h2>Prioridade na fila</h2>
            {urgentes.length === 0 ? (
              <EstadoVazio
                compacto
                icone={CircleCheck}
                titulo="Fila limpa"
                texto="Nenhum chamado ativo no período."
              />
            ) : (
              <ul className="lista-urgentes">
                {urgentes.map((c) => (
                  <li key={c.id}>
                    <button onClick={() => onAbrir(c.id)}>
                      <span className="urgente-info">
                        <strong>
                          {c.codigo} · {c.titulo}
                        </strong>
                        <small className="pessoa">
                          {c.tecnico && <Avatar nome={c.tecnico} tamanho="p" />}
                          {c.solicitante} · {c.departamento} · {c.tecnico ? `com ${c.tecnico}` : 'sem técnico'}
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
              <SemDados icone={CircleCheck} texto="Nenhum chamado no período." />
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
            <SemDados icone={CircleCheck} texto="Nenhum chamado encerrado no período." />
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
            <SemDados icone={Award} texto="Nenhuma resolução no período." />
          ) : (
            <ol className="ranking">
              {ranking.map((r, i) => (
                <li key={r.tecnico}>
                  <span className="ranking-posicao">{i + 1}º</span>
                  <Avatar nome={r.tecnico} />
                  <span className="ranking-info">
                    <strong>{r.tecnico}</strong>
                    <small>tempo médio de {formatarDuracao(r.tempoMedioHoras)}</small>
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
      <div className="grade-previsoes">
        <section className="painel" aria-labelledby="titulo-risco-sla">
          <h2 id="titulo-risco-sla">Quem tende a estourar o SLA</h2>
          <p className="texto-suave painel-sub">
            Estimativa pelo prazo já consumido, prioridade, responsável e primeira resposta.
            Não é certeza — é onde olhar primeiro.
          </p>
          {riscos.length === 0 ? (
            <SemDados icone={CircleCheck} texto="Nenhum chamado em risco alto agora." />
          ) : (
            <ul className="risco-lista">
              {riscos.map(({ chamado: c, probabilidade, motivos }) => (
                <li key={c.id}>
                  <div className="risco-topo">
                    <button type="button" onClick={() => onAbrir(c.id)}>
                      {c.codigo} · {c.titulo}
                    </button>
                    <span className="risco-prob">{probabilidade}%</span>
                  </div>
                  <div className="risco-barra" role="progressbar" aria-label={`Risco estimado de ${c.codigo}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={probabilidade}>
                    <div style={{ width: `${probabilidade}%` }} />
                  </div>
                  <span className="risco-motivos">{motivos.join(' · ')}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="painel" aria-labelledby="titulo-volume">
          <h2 id="titulo-volume">Volume esperado</h2>
          <p className="texto-suave painel-sub">
            Média de {virgula(volume.mediaDiaria)} chamados por dia
            {volume.tendenciaPct !== null &&
              ` · ${volume.tendenciaPct >= 0 ? 'alta' : 'queda'} de ${Math.abs(volume.tendenciaPct)}% na última semana`}
            . {volume.base}
          </p>
          <ul className="volume-dias">
            {volume.porDia.map((d) => (
              <li key={d.data}>
                <span>
                  {new Date(`${d.data}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' })}
                </span>
                <strong>{virgula(d.esperado)} esperados</strong>
              </li>
            ))}
          </ul>
          {qualidade.percentual !== null && (
            <p className="texto-suave volume-memoria">
              Memória de casos: nos {qualidade.avaliados} chamados resolvidos, o caso parecido nº 1
              era da mesma categoria em {qualidade.percentual}% das vezes (medido nestes dados).
            </p>
          )}
        </section>
      </div>

      {relatorioAberto && (
        <Relatorio
          chamados={chamados}
          periodo={periodo}
          agora={agora}
          onFechar={() => setRelatorioAberto(false)}
        />
      )}
    </>
  );
}