import { useMemo, useState } from 'react';
import { ArrowRight, Award, CalendarClock, ChevronDown, CircleCheck, Download, FileText, Plus, type LucideIcon } from 'lucide-react';
import {
  CATEGORIAS,
  DIAS_SEMANA,
  PERIODOS,
  PRIORIDADES,
  ROTULO_PERIODO,
  ROTULO_PRIORIDADE,
  SLA_HORAS,
  FILTROS_VAZIOS,
  formatarDuracao,
  rankingTecnicos,
  rodapeSlaVencido,
  resumoParaCsv,
  resumoPrimeiraResposta,
  type Chamado,
  type Filtros,
  type Periodo,
  type PoliticaSla,
} from '../lib/domain';
import { descreverExpediente, ehHorarioUtil, feriadoDoDia, proximoInicioExpediente, rotuloRetomada } from '../lib/expediente';
import { Avatar, EstadoVazio, Estrelas, MarcadorPrioridade, TextoSla } from '../componentes';
import { baixarCsv, dataParaNomeArquivo } from '../lib/util';
import { useToast } from '../toast';
import { Relatorio } from './Relatorio';
import { medirQualidadeParecidos, preverEstouroSla, preverVolume } from '../lib/assistente';
import { LIMIAR_SEM_TECNICO_HORAS, precisaDeVoce, rotuloMotivo } from '../lib/hoje';
import { explicacaoSlaCumprido, numerosDoPainel } from '../lib/relatorios';

const virgula = (n: number, casas = 1) => n.toFixed(casas).replace('.', ',');

/** Quantos itens a lista "Precisa de você agora" mostra antes do link para a fila. */
const LIMITE_FILA = 6;
const CHAVE_NUMEROS_ABERTOS = 'helpdesk-pro-hoje-numeros-v8';

function SemDados({ icone, texto }: { icone: LucideIcon; texto: string }) {
  return <EstadoVazio compacto icone={icone} titulo={texto} />;
}

function lerAberto(): boolean {
  try {
    return localStorage.getItem(CHAVE_NUMEROS_ABERTOS) === '1';
  } catch {
    return false;
  }
}

export function Dashboard({
  chamados,
  agora,
  politica,
  nomeUsuario,
  onAbrir,
  onVerChamados,
  onVerExpediente,
  onVerRelatorios,
  podeExportarCsv = true,
  onExportado,
  onNovo,
}: {
  chamados: Chamado[];
  agora: Date;
  politica?: PoliticaSla;
  /** Quem está usando: define "minha fila" na lista de Hoje. */
  nomeUsuario?: string;
  onAbrir: (id: string) => void;
  /** Vai para a fila; com filtro, abre já com o recorte aplicado. */
  onVerChamados: (filtro?: Filtros) => void;
  onVerExpediente?: () => void;
  /** Relatórios personalizados; ausente = cargo sem acesso à tela. */
  onVerRelatorios?: () => void;
  podeExportarCsv?: boolean;
  onExportado?: (nome: string) => void;
  /** Novo chamado saiu da navegação (v8): vira ação no topo de Hoje. Ausente = cargo sem permissão. */
  onNovo?: () => void;
}) {
  const notificar = useToast();
  const [periodo, setPeriodo] = useState<Periodo>('tudo');
  const [relatorioAberto, setRelatorioAberto] = useState(false);
  const [numerosAbertos, setNumerosAbertos] = useState(lerAberto);
  // Cada número pelo seu fato (lib/relatorios.ts): ativos/vencidos são foto de
  // agora; SLA cumprido conta os resolvidos no período (data da resolução).
  const numeros = numerosDoPainel(chamados, periodo, agora);
  const m = numeros.criados;
  const fila = useMemo(() => precisaDeVoce(chamados, agora, nomeUsuario), [chamados, agora, nomeUsuario]);
  const filaVisivel = fila.slice(0, LIMITE_FILA);
  const maisUrgente = fila[0]?.chamado;

  function alternarNumeros() {
    const novo = !numerosAbertos;
    setNumerosAbertos(novo);
    try {
      localStorage.setItem(CHAVE_NUMEROS_ABERTOS, novo ? '1' : '0');
    } catch {
      /* armazenamento indisponível: só não lembra a escolha */
    }
  }

  function exportar() {
    if (!podeExportarCsv) { notificar('Seu cargo não exporta relatórios (CSV).', 'erro'); return; }
    const nome = `resumo-dashboard-${periodo}-${dataParaNomeArquivo()}.csv`;
    // CSV do resumo: volume dos abertos no período; fila/SLA de agora e
    // resolução/satisfação pelos seus próprios fatos (mesma conta da tela).
    baixarCsv(
      nome,
      resumoParaCsv({
        ...m,
        slaVencidos: numeros.agora.slaVencidos,
        slaEmRisco: numeros.agora.slaEmRisco,
        tempoMedioResolucaoHoras: numeros.resolvidos.tempoMedioResolucaoHoras,
        tempoMedioPorCategoria: numeros.resolvidos.tempoMedioPorCategoria,
        percentualSlaCumprido: numeros.resolvidos.percentualSlaCumprido,
        slaCumpridos: numeros.resolvidos.slaCumpridos,
        slaEncerrados: numeros.resolvidos.slaEncerrados,
        satisfacaoMedia: numeros.avaliados.satisfacaoMedia,
        avaliacoes: numeros.avaliados.avaliacoes,
      }),
    );
    onExportado?.(nome);
    notificar('Resumo do dashboard exportado em CSV.');
  }

  return (
    <>
      <header className="cabecalho">
        <h1>Hoje</h1>
        <div className="cabecalho-acoes">
          {onNovo && (
            <button className="botao-secundario cabecalho-novo" onClick={onNovo} title="Novo chamado (atalho: n)">
              <Plus size={16} className="icone" />
              Novo chamado
            </button>
          )}
          {maisUrgente && (
            <button
              className="botao-primario"
              onClick={() => onAbrir(maisUrgente.id)}
              aria-label={`Abrir o mais urgente: ${maisUrgente.codigo}`}
            >
              Abrir o mais urgente
              <ArrowRight size={16} className="icone" />
            </button>
          )}
        </div>
      </header>

      <section className="painel sem-padding hoje-fila" aria-labelledby="titulo-hoje-fila">
        <header className="hoje-fila-topo">
          <h2 id="titulo-hoje-fila">Precisa de você agora</h2>
          {fila.length > 0 && <span className="texto-suave hoje-fila-total">{fila.length}</span>}
        </header>
        {fila.length === 0 ? (
          <EstadoVazio
            compacto
            icone={CircleCheck}
            titulo="Nada precisa de você agora"
            texto={`Olhamos prazo vencido, 1ª resposta atrasada, sem técnico há mais de ${LIMIAR_SEM_TECNICO_HORAS} h, aguardando resposta com prazo vencido, prazo perto de vencer e a sua fila: nada agora.`}
          />
        ) : (
          <ol className="hoje-lista">
            {filaVisivel.map((item) => {
              const { chamado: c, motivo } = item;
              return (
              <li key={c.id}>
                <button type="button" className="hoje-item" onClick={() => onAbrir(c.id)}>
                  <span className="hoje-item-texto">
                    <span className="hoje-item-titulo">{c.titulo}</span>
                    <small>
                      <span className="codigo">{c.codigo}</span> · {c.solicitante} ·{' '}
                      {motivo === 'meu' || motivo === 'sem_tecnico'
                        ? rotuloMotivo(item, agora)
                        : `${rotuloMotivo(item, agora)} · ${c.tecnico ? `com ${c.tecnico}` : 'sem técnico'}`}
                    </small>
                  </span>
                  <MarcadorPrioridade prioridade={c.prioridade} />
                  <TextoSla chamado={c} agora={agora} />
                </button>
              </li>
              );
            })}
          </ol>
        )}
        <footer className="hoje-fila-rodape">
          <button
            type="button"
            className="link-acao"
            onClick={() => (fila.length > LIMITE_FILA ? onVerChamados({ ...FILTROS_VAZIOS, precisaDeVoce: true }) : onVerChamados())}
          >
            {fila.length > LIMITE_FILA ? `Ver os outros ${fila.length - LIMITE_FILA} na fila de chamados` : 'Ver todos os chamados'}
            <ArrowRight size={14} className="icone" />
          </button>
        </footer>
      </section>

      <section className="hoje-numeros" aria-label="Números do período">
        <dl>
          <div title="Foto de agora: não depende do período">
            <dd>{numeros.agora.ativos}</dd>
            <dt>{numeros.agora.ativos === 1 ? 'ativo agora' : 'ativos agora'}</dt>
          </div>
          <div title={`Foto de agora, não depende do período. ${rodapeSlaVencido(numeros.agora.slaVencidos, numeros.agora.slaEmRisco)}`}>
            <dd className={numeros.agora.slaVencidos > 0 ? 'texto-perigo' : ''}>{numeros.agora.slaVencidos}</dd>
            <dt>{numeros.agora.slaVencidos === 1 ? 'vencido agora' : 'vencidos agora'}</dt>
          </div>
          <div title={explicacaoSlaCumprido(numeros.resolvidos)}>
            <dd>{numeros.resolvidos.percentualSlaCumprido !== null ? `${Math.round(numeros.resolvidos.percentualSlaCumprido)}%` : '—'}</dd>
            <dt>SLA cumprido</dt>
          </div>
        </dl>
        <label className="hoje-periodo">
          <span className="texto-suave">Período</span>
          <select value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
            {PERIODOS.map((p) => (
              <option key={p} value={p}>
                {ROTULO_PERIODO[p]}
              </option>
            ))}
          </select>
        </label>
      </section>

      <div className="hoje-mais">
        <button
          type="button"
          className="hoje-mais-alternar"
          aria-expanded={numerosAbertos}
          aria-controls="hoje-mais-conteudo"
          onClick={alternarNumeros}
        >
          <ChevronDown size={16} className="icone" aria-hidden="true" />
          {numerosAbertos ? 'Esconder números e gráficos' : 'Ver números e gráficos'}
        </button>
        {onVerRelatorios && (
          <button type="button" className="link-acao" onClick={onVerRelatorios}>
            Relatórios personalizados
          </button>
        )}
      </div>

      {numerosAbertos && (
        <div id="hoje-mais-conteudo" className="hoje-mais-conteudo">
          <NumerosEGraficos
            chamados={chamados}
            numeros={numeros}
            periodo={periodo}
            agora={agora}
            politica={politica}
            podeExportarCsv={podeExportarCsv}
            onExportar={exportar}
            onRelatorio={() => setRelatorioAberto(true)}
            onAbrir={onAbrir}
            onVerExpediente={onVerExpediente}
          />
        </div>
      )}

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

/** Tudo o que era a primeira dobra do dashboard v7: continua aqui, recolhido. */
function NumerosEGraficos({
  chamados,
  numeros,
  periodo,
  agora,
  politica,
  podeExportarCsv,
  onExportar,
  onRelatorio,
  onAbrir,
  onVerExpediente,
}: {
  chamados: Chamado[];
  numeros: ReturnType<typeof numerosDoPainel>;
  periodo: Periodo;
  agora: Date;
  politica?: PoliticaSla;
  podeExportarCsv: boolean;
  onExportar: () => void;
  onRelatorio: () => void;
  onAbrir: (id: string) => void;
  onVerExpediente?: () => void;
}) {
  const doPeriodo = numeros.recorte.criados;
  const m = numeros.criados;
  const ag = numeros.agora;
  const res = numeros.resolvidos;
  const av = numeros.avaliados;
  const ranking = rankingTecnicos(chamados, periodo, agora);
  const maxPrioridade = Math.max(1, ...Object.values(m.porPrioridade));
  const categoriasOrdenadas = CATEGORIAS.map((c) => [c, m.porCategoria[c]] as const)
    .filter(([, q]) => q > 0)
    .sort((a, b) => b[1] - a[1]);
  const maxCategoria = Math.max(1, ...categoriasOrdenadas.map(([, q]) => q));
  const maxDiaSemana = Math.max(1, ...m.porDiaSemana);
  const maxTempoCategoria = Math.max(1, ...res.tempoMedioPorCategoria.map((t) => t.mediaHoras));
  const maxRanking = Math.max(1, ...ranking.map((r) => r.resolvidos));
  const primeira = politica ? resumoPrimeiraResposta(doPeriodo, agora, politica.expediente) : null;
  // Onda 3: previsões simples sobre todos os chamados visíveis (não só o período).
  const riscos = useMemo(() => preverEstouroSla(chamados, agora), [chamados, agora]);
  const volume = useMemo(() => preverVolume(chamados, agora), [chamados, agora]);
  // Memoizado: sem isso, o tick de 60s recalculava TF-IDF O(n²) a cada render.
  const qualidade = useMemo(() => medirQualidadeParecidos(chamados), [chamados]);
  const noExpediente = politica ? ehHorarioUtil(agora, politica.expediente) : true;
  const feriadoHoje = politica ? feriadoDoDia(agora, politica.expediente) : null;

  return (
    <>
      <div className="hoje-mais-topo">
        <p className="texto-suave">
          Período: {ROTULO_PERIODO[periodo].toLowerCase()}
          {periodo !== 'tudo' ? ' · volume pelos abertos, tempo e SLA pelos resolvidos, satisfação pelas avaliações do período; fila e vencidos são de agora' : ''}
        </p>
        {podeExportarCsv && (
          <div className="hoje-mais-acoes">
            <button
              type="button"
              className="botao-secundario botao-pequeno"
              onClick={onExportar}
              title="Baixa o resumo do período em CSV"
              aria-label="Exportar CSV"
            >
              <Download size={15} className="icone" />
              Exportar CSV
            </button>
            <button
              type="button"
              className="botao-secundario botao-pequeno"
              onClick={onRelatorio}
              title="Abre o relatório do período para imprimir ou salvar em PDF"
              aria-label="Relatório do período"
            >
              <FileText size={15} className="icone" />
              Relatório
            </button>
          </div>
        )}
      </div>

      <dl className="hoje-outros-numeros">
        <div>
          <dt>Em fila</dt>
          <dd>
            {ag.abertos} abertos · {ag.emAtendimento} em atendimento · {ag.aguardandoSolicitante} aguardando
          </dd>
        </div>
        <div>
          <dt>SLA agora</dt>
          <dd>
            {ag.slaVencidos} {ag.slaVencidos === 1 ? 'vencido' : 'vencidos'} · {ag.slaEmRisco} em risco de vencer
          </dd>
        </div>
        <div>
          <dt>Tempo médio de resolução</dt>
          <dd>
            {res.tempoMedioResolucaoHoras !== null ? formatarDuracao(res.tempoMedioResolucaoHoras) : '—'}{' '}
            <small className="texto-suave">
              ({res.total} {res.total === 1 ? 'resolvido' : 'resolvidos'} · inclui espera do solicitante)
            </small>
          </dd>
        </div>
        <div>
          <dt>Taxa de reabertura</dt>
          <dd>
            {m.taxaReaberturaPercentual !== null ? `${Math.round(m.taxaReaberturaPercentual)}%` : '—'}{' '}
            <small className="texto-suave">
              ({m.reaberturas} {m.reaberturas === 1 ? 'reabertura' : 'reaberturas'} em {m.resolucoes}{' '}
              {m.resolucoes === 1 ? 'resolução' : 'resoluções'})
            </small>
          </dd>
        </div>
        <div data-testid="cartao-satisfacao">
          <dt>Satisfação média</dt>
          <dd>
            {av.satisfacaoMedia !== null ? `${virgula(av.satisfacaoMedia)} / 5` : '—'}
            {av.satisfacaoMedia !== null && <Estrelas nota={Math.round(av.satisfacaoMedia)} />}
            <small className="texto-suave">
              {av.avaliacoes} {av.avaliacoes === 1 ? 'avaliação' : 'avaliações'}
            </small>
          </dd>
        </div>
      </dl>

      {politica && primeira && (
        <section className="hoje-expediente" aria-label="Primeira resposta e expediente">
          <p>
            <strong>{noExpediente ? 'No expediente' : 'Fora do expediente'}</strong>
            <span className="texto-suave">
              {' · '}
              {descreverExpediente(politica.expediente)}
              {feriadoHoje ? ` · hoje é feriado (${feriadoHoje.nome})` : ''}
              {!noExpediente && ` · relógio volta ${rotuloRetomada(proximoInicioExpediente(agora, politica.expediente), agora)}`}
            </span>
          </p>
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
            <button type="button" className="link-acao" onClick={onVerExpediente}>
              <CalendarClock size={15} className="icone" />
              Expediente e feriados
            </button>
          )}
        </section>
      )}

      <div className="grade-2">
        <div className="coluna">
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
          <section className="painel">
            <h2>Tempo médio de resolução por categoria</h2>
            {res.tempoMedioPorCategoria.length === 0 ? (
              <SemDados icone={CircleCheck} texto="Nenhum chamado resolvido no período." />
            ) : (
              res.tempoMedioPorCategoria.map((t) => (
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
      </div>

      <section className="painel hoje-volume" aria-labelledby="titulo-volume">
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
    </>
  );
}
