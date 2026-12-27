import { Printer, X } from 'lucide-react';
import {
  CATEGORIAS,
  PRIORIDADES,
  ROTULO_PERIODO,
  ROTULO_PRIORIDADE,
  estadoSla,
  formatarDuracao,
  prazoSla,
  rankingTecnicos,
  tempoRestanteSla,
  type Chamado,
  type Periodo,
} from '../lib/domain';
import { MarcaIcone } from '../componentes';
import { numerosDoPainel } from '../lib/relatorios';
import { pilhaEsc, prenderFocoTab } from '../lib/util';
import { useEffect, useRef } from 'react';

const virgula = (n: number, casas = 1) => n.toFixed(casas).replace('.', ',');

/**
 * Relatório do período em folha imprimível: na tela aparece como prévia em
 * janela; ao imprimir (ou salvar em PDF pelo navegador) sai só a folha.
 */
export function Relatorio({
  chamados,
  periodo,
  agora,
  onFechar,
}: {
  chamados: Chamado[];
  periodo: Periodo;
  agora: Date;
  onFechar: () => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    const fechar = () => onFechar();
    pilhaEsc.push(fechar);
    caixa.current?.querySelector<HTMLElement>('button')?.focus();
    return () => {
      const i = pilhaEsc.indexOf(fechar);
      if (i >= 0) pilhaEsc.splice(i, 1);
      anterior?.focus?.();
    };
  }, [onFechar]);

  // Cada número pelo seu fato (lib/relatorios.ts → numerosDoPainel).
  const numeros = numerosDoPainel(chamados, periodo, agora);
  const m = numeros.criados;
  const ag = numeros.agora;
  const res = numeros.resolvidos;
  const av = numeros.avaliados;
  const ranking = rankingTecnicos(chamados, periodo, agora);
  // Vencido é foto de agora: o que venceu ontem aparece mesmo no período "Hoje".
  const vencidos = numeros.recorte.ativosAgora
    .filter((c) => estadoSla(c, agora) === 'vencido')
    .sort((a, b) => prazoSla(a, undefined, agora).getTime() - prazoSla(b, undefined, agora).getTime());
  const tituloPeriodo =
    periodo === 'mes'
      ? `Relatório mensal — ${agora.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}`
      : `Relatório de suporte — ${ROTULO_PERIODO[periodo].toLowerCase()}`;

  const kpis: [string, string][] = [
    ['Chamados abertos no período', String(m.total)],
    ['Ativos agora', `${ag.ativos} (${ag.abertos} abertos · ${ag.emAtendimento} em atendimento · ${ag.aguardandoSolicitante} aguardando)`],
    ['Resolvidos no período', String(res.total)],
    ['SLA vencido agora', `${ag.slaVencidos} (${ag.slaEmRisco} em risco)`],
    [
      'Tempo médio de resolução (inclui espera do solicitante)',
      res.tempoMedioResolucaoHoras !== null ? formatarDuracao(res.tempoMedioResolucaoHoras) : '—',
    ],
    ['SLA cumprido (resolvidos no período)', res.percentualSlaCumprido !== null ? `${Math.round(res.percentualSlaCumprido)}%` : '—'],
    [
      'Taxa de reabertura',
      m.taxaReaberturaPercentual !== null
        ? `${Math.round(m.taxaReaberturaPercentual)}% (${m.reaberturas} em ${m.resolucoes})`
        : '—',
    ],
    [
      'Satisfação média',
      av.satisfacaoMedia !== null ? `${virgula(av.satisfacaoMedia)} / 5 (${av.avaliacoes} avaliações no período)` : '—',
    ],
  ];

  return (
    <div ref={caixa} className="relatorio-fundo" role="dialog" aria-modal="true" aria-label={tituloPeriodo} onKeyDown={prenderFocoTab}>
      <div className="relatorio-barra">
        <span>Prévia do relatório</span>
        <div>
          <button className="botao-primario" onClick={() => window.print()}>
            <Printer size={16} className="icone" />
            Imprimir / salvar em PDF
          </button>
          <button className="botao-secundario" onClick={onFechar} aria-label="Fechar relatório">
            <X size={16} className="icone" />
            Fechar
          </button>
        </div>
      </div>

      <article className="relatorio-folha">
        <header className="relatorio-cabecalho">
          <div className="marca relatorio-marca">
            <MarcaIcone />
            <div>
              <strong>HelpDesk Pro</strong>
              <span>Suporte de TI</span>
            </div>
          </div>
          <div>
            <h1>{tituloPeriodo}</h1>
            <p>
              Gerado em{' '}
              {agora.toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              · volume pelos abertos, tempo e SLA pelos resolvidos, satisfação pelas avaliações do período; ativos e vencidos são de agora
            </p>
          </div>
        </header>

        <section>
          <h2>Indicadores</h2>
          <table className="relatorio-tabela">
            <tbody>
              {kpis.map(([rotulo, valor]) => (
                <tr key={rotulo}>
                  <th scope="row">{rotulo}</th>
                  <td>{valor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <div className="relatorio-colunas">
          <section>
            <h2>Por prioridade</h2>
            <table className="relatorio-tabela">
              <tbody>
                {PRIORIDADES.map((p) => (
                  <tr key={p}>
                    <th scope="row">{ROTULO_PRIORIDADE[p]}</th>
                    <td>{m.porPrioridade[p]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section>
            <h2>Por categoria</h2>
            <table className="relatorio-tabela">
              <tbody>
                {CATEGORIAS.filter((c) => m.porCategoria[c] > 0)
                  .sort((a, b) => m.porCategoria[b] - m.porCategoria[a])
                  .map((c) => (
                    <tr key={c}>
                      <th scope="row">{c}</th>
                      <td>{m.porCategoria[c]}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </section>
        </div>

        {res.tempoMedioPorCategoria.length > 0 && (
          <section>
            <h2>Tempo médio de resolução por categoria</h2>
            <table className="relatorio-tabela">
              <tbody>
                {res.tempoMedioPorCategoria.map((t) => (
                  <tr key={t.categoria}>
                    <th scope="row">
                      {t.categoria} <small>({t.quantidade} {t.quantidade === 1 ? 'chamado' : 'chamados'})</small>
                    </th>
                    <td>{formatarDuracao(t.mediaHoras)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {ranking.length > 0 && (
          <section>
            <h2>Ranking de técnicos</h2>
            <table className="relatorio-tabela">
              <thead>
                <tr>
                  <th scope="col">Técnico</th>
                  <th scope="col">Resolvidos</th>
                  <th scope="col">Tempo médio</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((r, i) => (
                  <tr key={r.tecnico}>
                    <th scope="row">
                      {i + 1}º · {r.tecnico}
                    </th>
                    <td>{r.resolvidos}</td>
                    <td>{formatarDuracao(r.tempoMedioHoras)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section>
          <h2>Chamados com SLA vencido</h2>
          {vencidos.length === 0 ? (
            <p>Nenhum chamado com SLA vencido agora.</p>
          ) : (
            <table className="relatorio-tabela">
              <thead>
                <tr>
                  <th scope="col">Chamado</th>
                  <th scope="col">Prioridade</th>
                  <th scope="col">Técnico</th>
                  <th scope="col">Situação</th>
                </tr>
              </thead>
              <tbody>
                {vencidos.map((c) => (
                  <tr key={c.id}>
                    <th scope="row">
                      {c.codigo} · {c.titulo}
                    </th>
                    <td>{ROTULO_PRIORIDADE[c.prioridade]}</td>
                    <td>{c.tecnico ?? 'Não atribuído'}</td>
                    <td>{tempoRestanteSla(c, agora)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <footer className="relatorio-rodape">
          HelpDesk Pro · relatório gerado a partir dos chamados registrados no sistema.
        </footer>
      </article>
    </div>
  );
}
