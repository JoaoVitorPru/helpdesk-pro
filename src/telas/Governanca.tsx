import { useState } from 'react';
import { CalendarCheck, Eye, ThumbsDown, TriangleAlert } from 'lucide-react';
import type { Artigo } from '../lib/domain';
import {
  LIMITE_DESATUALIZADO_DIAS,
  MIN_VOTOS_UTILIDADE,
  governanca,
  marcarRevisado,
  type LinhaGovernanca,
} from '../lib/helpcenter';
import { carregarEstatisticas, salvarEstatisticas } from '../lib/operacao';
import { EstadoVazio } from '../componentes';

const pct = (n: number | null) => (n === null ? '—' : `${Math.round(n)}%`);

function Linha({
  l,
  detalhe,
  onAbrir,
  acao,
}: {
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

/** Painel de governança da base: o que é lido, o que não ajuda e o que está velho. */
export function GovernancaBase({
  artigos,
  agora,
  onAbrirArtigo,
  onAuditar,
}: {
  artigos: Artigo[];
  agora: Date;
  onAbrirArtigo: (id: string) => void;
  onAuditar?: (detalhe: string) => void;
}) {
  const [stats, setStats] = useState(() => carregarEstatisticas(agora));
  const g = governanca(artigos, stats, agora);

  function revisar(l: LinhaGovernanca) {
    const novo = marcarRevisado(stats, l.artigo.id, agora);
    setStats(novo);
    salvarEstatisticas(novo);
    onAuditar?.(`artigo “${l.artigo.titulo}” marcado como revisado`);
  }

  return (
    <div className="governanca">
      <p className="aviso-simulacao">
        Contagens desta demonstração: números iniciais de exemplo + o que for lido e votado na{' '}
        <strong>central de ajuda pública</strong> neste navegador. Em produção, as visualizações iriam para uma tabela
        do banco (ver <code>supabase/v4.sql</code>).
      </p>
      <dl className="faixa-sla-numeros gov-numeros">
        <div>
          <dt>Visualizações</dt>
          <dd>{g.totalVisualizacoes.toLocaleString('pt-BR')}</dd>
        </div>
        <div>
          <dt>Votos “resolveu?”</dt>
          <dd>{g.totalVotos.toLocaleString('pt-BR')}</dd>
        </div>
        <div>
          <dt>Disseram que resolveu</dt>
          <dd>{pct(g.percentualUtilGeral)}</dd>
        </div>
        <div>
          <dt>Desatualizados</dt>
          <dd className={g.desatualizados.length ? 'texto-perigo' : ''}>{g.desatualizados.length}</dd>
        </div>
      </dl>

      <div className="grade-2">
        <section className="painel">
          <h2>
            <Eye size={16} className="icone" aria-hidden="true" /> Mais vistos
          </h2>
          <ol className="gov-lista">
            {g.maisVistos.map((l) => (
              <Linha key={l.artigo.id} l={l} onAbrir={onAbrirArtigo} detalhe={`${l.estat.visualizacoes} visualizações · ${pct(l.percentualUtil)} útil`} />
            ))}
          </ol>
        </section>
        <section className="painel">
          <h2>
            <ThumbsDown size={16} className="icone" aria-hidden="true" /> Menos úteis
          </h2>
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

      <section className="painel">
        <h2>
          <TriangleAlert size={16} className="icone" aria-hidden="true" /> Desatualizados
        </h2>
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
                    <CalendarCheck size={14} className="icone" />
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
