import { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import type { Artigo, Chamado, Usuario } from '../lib/domain';
import { ROTULO_STATUS_SIMPLES, aguardaAvaliacao, chamadoAtivo } from '../lib/papeis';
import { tempoRelativo } from '../lib/util';

// v8: saudação sem cartão, sem números de resumo (a lista já mostra), catálogo
// só na navegação e nenhum botão primário aqui — "Novo chamado" é o da navegação.

export interface InicioSolicitanteProps {
  usuario: Usuario;
  chamados: Chamado[];
  artigos: Artigo[];
  agora: Date;
  onAbrir: (id: string) => void;
  onConhecimento: () => void;
  onAbrirArtigo: (id: string) => void;
}

const MAX_ARTIGOS = 4;

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] || nome;
}

function saudacao(agora: Date): string {
  const h = agora.getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

/** Ativos primeiro; dentro de cada grupo, os atualizados mais recentemente. */
function ordenar(chamados: Chamado[]): Chamado[] {
  return [...chamados].sort((a, b) => {
    const ativoA = chamadoAtivo(a) ? 0 : 1;
    const ativoB = chamadoAtivo(b) ? 0 : 1;
    if (ativoA !== ativoB) return ativoA - ativoB;
    return new Date(b.atualizadoEm).getTime() - new Date(a.atualizadoEm).getTime();
  });
}

function LinhaChamado({ chamado, agora, onAbrir }: { chamado: Chamado; agora: Date; onAbrir: (id: string) => void }) {
  const avaliar = aguardaAvaliacao(chamado);
  return (
    <li>
      <button type="button" className="sol-linha" onClick={() => onAbrir(chamado.id)} data-testid="sol-cartao">
        <span className="sol-linha-texto">
          <span className="sol-linha-titulo">{chamado.titulo}</span>
          <span className="sol-linha-meta">
            <span className={`marcador marcador-status-${chamado.status}`}>{ROTULO_STATUS_SIMPLES[chamado.status]}</span>
            {chamadoAtivo(chamado) && <span>{chamado.tecnico ? `com ${chamado.tecnico}` : 'aguardando um técnico'}</span>}
            <span>atualizado {tempoRelativo(chamado.atualizadoEm, agora)}</span>
            <span className="codigo">{chamado.codigo}</span>
          </span>
          {avaliar && <span className="sol-linha-avaliar">Avalie o atendimento</span>}
        </span>
        <ChevronRight size={18} className="sol-linha-seta" aria-hidden="true" />
      </button>
    </li>
  );
}

export function InicioSolicitante({ usuario, chamados, artigos, agora, onAbrir, onConhecimento, onAbrirArtigo }: InicioSolicitanteProps) {
  const ordenados = useMemo(() => ordenar(chamados), [chamados]);
  const sugestoes = artigos.slice(0, MAX_ARTIGOS);

  return (
    <div className="sol-inicio">
      <header className="cabecalho">
        <h1>
          {saudacao(agora)}, {primeiroNome(usuario.nome)}
        </h1>
      </header>

      <section className="sol-secao" aria-labelledby="sol-meus-titulo">
        <h2 id="sol-meus-titulo">Meus chamados</h2>
        {ordenados.length === 0 ? (
          <p className="sol-vazio">
            Você ainda não abriu nenhum chamado. Quando precisar de ajuda, use <strong>Novo chamado</strong> e conte o
            que está acontecendo; você acompanha tudo por aqui.
          </p>
        ) : (
          <ul className="sol-lista">
            {ordenados.map((c) => (
              <LinhaChamado key={c.id} chamado={c} agora={agora} onAbrir={onAbrir} />
            ))}
          </ul>
        )}
      </section>

      {sugestoes.length > 0 && (
        <section className="sol-secao" aria-labelledby="sol-artigos-titulo">
          <h2 id="sol-artigos-titulo">Resolva sozinho em poucos minutos</h2>
          <ul className="sol-artigos">
            {sugestoes.map((a) => (
              <li key={a.id}>
                <button type="button" className="link-acao" onClick={() => onAbrirArtigo(a.id)}>
                  {a.titulo}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="link-acao sol-ver-base" onClick={onConhecimento}>
            Ver toda a ajuda
          </button>
        </section>
      )}
    </div>
  );
}

export default InicioSolicitante;
