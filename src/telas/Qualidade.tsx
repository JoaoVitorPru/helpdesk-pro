import { useMemo } from 'react';
import type { Chamado } from '../lib/domain';
import {
  METODO_AUTOQA,
  ROTULO_AUTOQA,
  avaliacoesDaEmpresa,
  calcularCes,
  calcularNps,
  resumoAutoQa,
  tarefaLoopVencida,
  vozDoCliente,
  type DadosOnda3,
} from '../lib/onda3';
import { SecaoRecolhivel } from '../componentes';

const ROTULO_SINAL: Record<string, string> = {
  negativo: 'sinal negativo no texto',
  neutro: 'sinal neutro no texto',
  positivo: 'sinal positivo no texto',
};

/**
 * Qualidade e voz do cliente (onda 3), no hub de Gestão (Relatórios):
 * NPS/CES além do CSAT, fechamento de loop, AutoQA por regras e tendências.
 * Tudo cálculo local explicável — nada é IA externa.
 */
export function QualidadeVoz({
  chamados,
  dados,
  agora,
  empresaFiltro = 'todas',
  podeGerenciar = false,
  onConcluirTarefa,
  onAbrirChamado,
}: {
  chamados: Chamado[];
  dados: DadosOnda3;
  agora: Date;
  empresaFiltro?: string | 'todas';
  podeGerenciar?: boolean;
  onConcluirTarefa?: (id: string) => void;
  onAbrirChamado?: (id: string) => void;
}) {
  const avaliacoes = useMemo(
    () => avaliacoesDaEmpresa(dados.avaliacoes, empresaFiltro),
    [dados.avaliacoes, empresaFiltro],
  );
  const nps = calcularNps(avaliacoes);
  const ces = calcularCes(avaliacoes);
  const csat = chamados.filter((c) => typeof c.satisfacao === 'number');
  const csatMedia = csat.length
    ? Math.round((csat.reduce((s, c) => s + (c.satisfacao ?? 0), 0) / csat.length) * 10) / 10
    : null;
  const tarefasAbertas = dados.tarefasLoop.filter((t) => t.estado === 'aberta');
  const qa = useMemo(() => resumoAutoQa(chamados), [chamados]);
  const voz = useMemo(() => vozDoCliente(chamados, avaliacoes, agora, 30), [chamados, avaliacoes, agora]);
  const comentarios = avaliacoes.filter((a) => a.comentario.trim()).slice(0, 5);

  return (
    <SecaoRecolhivel
      id="qualidade-voz"
      titulo="Qualidade e voz do cliente"
      resumo={`NPS ${nps.nps ?? '—'} · esforço ${ces.media ?? '—'} de 5 · ${tarefasAbertas.length} ${tarefasAbertas.length === 1 ? 'nota baixa para recuperar' : 'notas baixas para recuperar'}`}
    >
      <dl className="faixa-sla-numeros gov-numeros">
        <div>
          <dt>NPS (recomendaria o suporte?)</dt>
          <dd>
            {nps.nps ?? '—'}{' '}
            <small className="texto-suave">
              {nps.respostas} respostas · {nps.promotores} promotores · {nps.detratores} detratores
            </small>
          </dd>
        </div>
        <div>
          <dt>Esforço (CES)</dt>
          <dd>
            {ces.media ?? '—'} de 5{' '}
            <small className="texto-suave">
              {ces.percentualFacil === null ? 'sem respostas' : `${ces.percentualFacil}% acharam fácil`}
            </small>
          </dd>
        </div>
        <div>
          <dt>Satisfação (CSAT)</dt>
          <dd>
            {csatMedia ?? '—'} de 5 <small className="texto-suave">{csat.length} avaliações</small>
          </dd>
        </div>
      </dl>

      <h3>Fechamento de loop — nota baixa vira tarefa</h3>
      <p className="texto-suave gov-explica">
        Satisfação até 2, NPS até 6 ou esforço até 2 cria tarefa para o responsável falar com a pessoa em até 2 dias.
      </p>
      {tarefasAbertas.length === 0 ? (
        <p className="texto-suave">Nenhuma nota baixa esperando retorno.</p>
      ) : (
        <ul className="gov-lista">
          {tarefasAbertas.map((t) => {
            const chamado = chamados.find((c) => c.codigo === t.codigo);
            return (
              <li key={t.id} className="gov-linha">
                <span className="gov-titulo gov-titulo-texto">
                  <strong>
                    {t.codigo}
                    {chamado ? ` — ${chamado.titulo}` : ''}
                  </strong>
                  <small className="texto-suave">
                    {t.motivo} · responsável: {t.responsavel} · prazo{' '}
                    {new Date(t.prazoEm).toLocaleDateString('pt-BR')}
                    {tarefaLoopVencida(t, agora) ? ' · vencido' : ''}
                  </small>
                </span>
                <span className="gov-acoes">
                  {chamado && onAbrirChamado && (
                    <button type="button" className="botao-secundario botao-pequeno" onClick={() => onAbrirChamado(chamado.id)}>
                      Abrir chamado
                    </button>
                  )}
                  {podeGerenciar && onConcluirTarefa && (
                    <button type="button" className="botao-secundario botao-pequeno" onClick={() => onConcluirTarefa(t.id)}>
                      Já falei com a pessoa
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {comentarios.length > 0 && (
        <>
          <h3>O que escreveram na avaliação</h3>
          <ul className="gov-lista">
            {comentarios.map((a) => (
              <li key={`${a.codigo}-${a.em}`} className="gov-linha">
                <span className="gov-titulo gov-titulo-texto">
                  <strong>“{a.comentario}”</strong>
                  <small className="texto-suave">
                    {a.codigo} · {ROTULO_SINAL[a.sentimento]} (inferido por palavras — é um sinal, não um fato)
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3>{ROTULO_AUTOQA}</h3>
      <p className="texto-suave gov-explica">{METODO_AUTOQA}</p>
      <p>
        Média <strong>{qa.media ?? '—'} de 100</strong> em {qa.avaliados} conversas avaliadas
        {qa.vazamentos > 0 && (
          <>
            {' '}· <strong className="texto-perigo">{qa.vazamentos} com nota interna vazando (nota zero)</strong>
          </>
        )}
        .
      </p>
      {qa.piores.length > 0 && (
        <ul className="gov-lista">
          {qa.piores.map(({ chamado, resultado }) => (
            <li key={chamado.id} className="gov-linha">
              <span className="gov-titulo gov-titulo-texto">
                <strong>
                  {chamado.codigo} — {chamado.titulo}
                </strong>
                <small className="texto-suave">
                  {resultado.criterios
                    .filter((c) => c.maximo > 0)
                    .map((c) => `${c.rotulo} ${c.pontos}/${c.maximo}`)
                    .join(' · ')}
                  {resultado.vazamento ? ' · vazamento de nota interna' : ''}
                </small>
              </span>
              <span className="gov-detalhe">{resultado.nota} de 100</span>
              {onAbrirChamado && (
                <button type="button" className="botao-secundario botao-pequeno" onClick={() => onAbrirChamado(chamado.id)}>
                  Revisar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <h3>Voz do cliente — temas em alta (últimos {voz.dias} dias)</h3>
      <p className="texto-suave gov-explica">
        {voz.totalPeriodo} chamados no período · {voz.reclamacoes} com sinal de reclamação · {voz.defeitos} falando
        de defeito/erro. Comparação com os {voz.dias} dias anteriores, por categoria, tag e palavra.
      </p>
      {voz.pico && (
        <p role="status">
          <strong>Pico:</strong> {voz.pico.rotulo} ({voz.pico.tipo}) — {voz.pico.atual} chamados
          {voz.pico.variacao === null ? ', sem base no período anterior' : `, ${voz.pico.variacao >= 0 ? '+' : ''}${voz.pico.variacao}%`}.
        </p>
      )}
      {voz.temas.length === 0 ? (
        <p className="texto-suave">Sem volume suficiente para tendência ainda.</p>
      ) : (
        <ul className="gov-lista">
          {voz.temas.slice(0, 8).map((t) => (
            <li key={`${t.tipo}:${t.rotulo}`} className="gov-linha">
              <span className="gov-titulo gov-titulo-texto">
                <strong>{t.rotulo}</strong>
                <small className="texto-suave">{t.tipo}</small>
              </span>
              <span className="gov-detalhe">
                {t.atual} agora · {t.anterior} antes
                {t.variacao !== null ? ` · ${t.variacao >= 0 ? '+' : ''}${t.variacao}%` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </SecaoRecolhivel>
  );
}
