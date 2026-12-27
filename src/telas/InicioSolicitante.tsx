import { useMemo, useState } from 'react';
import { useValorAtrasado } from '../hooks';
import { ArrowRight, ChevronRight, CircleCheck, Search, SquarePlus } from 'lucide-react';
import type { Artigo, Chamado, Usuario } from '../lib/domain';
import { ROTULO_STATUS_SIMPLES, aguardaAvaliacao, chamadoAtivo } from '../lib/papeis';
import { tempoRelativo } from '../lib/util';
import { Avatar, EstadoVazio } from '../componentes';
import { ICONE_CATEGORIA } from '../icones';
import {
  CHIPS_SITUACAO,
  contarPorSituacao,
  filtrarMeusChamados,
  mostrarFiltroMeusChamados,
  type SituacaoFiltro,
} from '../lib/solicitante';

// v8.14 (pedido do dono no celular): a Início convida para a ação principal
// em vez de escondê-la na barra inferior. Saudação com avatar, convite de
// novo chamado logo abaixo, chamados em lista clara dentro de painel,
// estado vazio acolhedor e ajuda como cartões tocáveis (ícone da categoria
// + título + categoria) — nada de link azul cru nem texto solto no papel.

export interface InicioSolicitanteProps {
  usuario: Usuario;
  chamados: Chamado[];
  artigos: Artigo[];
  agora: Date;
  onAbrir: (id: string) => void;
  onNovo: () => void;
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

/** Uma frase de situação sob a saudação — só quando diz algo útil. */
function situacao(chamados: Chamado[]): string | null {
  const aguardandoVoce = chamados.filter((c) => c.status === 'aguardando_solicitante').length;
  if (aguardandoVoce > 0)
    return aguardandoVoce === 1
      ? 'Um chamado está aguardando a sua resposta.'
      : `${aguardandoVoce} chamados estão aguardando a sua resposta.`;
  const ativos = chamados.filter(chamadoAtivo).length;
  if (ativos > 0)
    return ativos === 1 ? 'Você tem 1 chamado em andamento.' : `Você tem ${ativos} chamados em andamento.`;
  const avaliar = chamados.filter(aguardaAvaliacao).length;
  if (avaliar > 0)
    return avaliar === 1
      ? 'Um atendimento concluído espera a sua avaliação.'
      : `${avaliar} atendimentos concluídos esperam a sua avaliação.`;
  return null;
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

export function InicioSolicitante({ usuario, chamados, artigos, agora, onAbrir, onNovo, onConhecimento, onAbrirArtigo }: InicioSolicitanteProps) {
  const ordenados = useMemo(() => ordenar(chamados), [chamados]);
  // A lista principal é o que pede atenção: em andamento + aguardando avaliação.
  // Concluído antigo fica atrás de um toque, sem empurrar o resto para baixo.
  const principais = ordenados.filter((c) => chamadoAtivo(c) || aguardaAvaliacao(c));
  const concluidos = ordenados.filter((c) => !chamadoAtivo(c) && !aguardaAvaliacao(c));
  const [mostrarConcluidos, setMostrarConcluidos] = useState(false);
  // Busca + chips só com mais de 3 chamados: com poucos, a lista inteira já cabe na tela.
  const comFiltro = mostrarFiltroMeusChamados(chamados.length);
  const [termo, setTermo] = useState('');
  const [filtroSituacao, setFiltroSituacao] = useState<SituacaoFiltro>('todas');
  const filtrando = comFiltro && (termo.trim() !== '' || filtroSituacao !== 'todas');
  // Busca com debounce (~200 ms): o campo responde na hora, a lista refiltra quando a digitação pausa.
  const termoBusca = useValorAtrasado(termo, 200, (v) => v.trim() === '');
  const filtrados = useMemo(() => filtrarMeusChamados(ordenados, termoBusca, filtroSituacao), [ordenados, termoBusca, filtroSituacao]);
  const porSituacao = useMemo(() => contarPorSituacao(chamados), [chamados]);
  const rotuloSituacao = CHIPS_SITUACAO.find((x) => x.id === filtroSituacao)?.rotulo ?? '';
  const sugestoes = artigos.slice(0, MAX_ARTIGOS);
  const frase = situacao(chamados);

  return (
    <div className="sol-inicio">
      <header className="sol-saudacao">
        <Avatar nome={usuario.nome} tamanho="g" fotoUrl={usuario.fotoUrl} />
        <div>
          <h1>
            {saudacao(agora)}, {primeiroNome(usuario.nome)}
          </h1>
          {frase && <p className="sol-situacao">{frase}</p>}
        </div>
      </header>

      <section className="sol-convite" aria-labelledby="sol-convite-titulo">
        <div className="sol-convite-texto">
          <h2 id="sol-convite-titulo">Precisa de ajuda?</h2>
          <p>Conte o que está acontecendo e acompanhe a resposta por aqui.</p>
        </div>
        <button type="button" className="botao-primario sol-convite-botao" onClick={onNovo}>
          <SquarePlus size={18} className="icone" aria-hidden="true" />
          Novo chamado
        </button>
      </section>

      <section className="sol-secao" aria-labelledby="sol-meus-titulo">
        <h2 id="sol-meus-titulo">Meus chamados</h2>
        {comFiltro && (
          <div className="sol-filtro">
            <label className="campo-busca">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                maxLength={120}
                aria-label="Buscar nos meus chamados"
                placeholder="Buscar por título ou código"
                value={termo}
                onChange={(e) => setTermo(e.target.value)}
              />
            </label>
            <div className="filtros-salvos" role="group" aria-label="Filtrar por situação">
              {CHIPS_SITUACAO.map((chip) => (
                <span key={chip.id} className={`chip ${filtroSituacao === chip.id ? 'ativo' : ''}`}>
                  <button type="button" aria-pressed={filtroSituacao === chip.id} onClick={() => setFiltroSituacao(chip.id)}>
                    {chip.rotulo}
                    <span className="chip-contador">{porSituacao[chip.id]}</span>
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
        {filtrando ? (
          filtrados.length > 0 ? (
            <ul className="sol-lista sol-painel" aria-label="Chamados encontrados">
              {filtrados.map((c) => (
                <LinhaChamado key={c.id} chamado={c} agora={agora} onAbrir={onAbrir} />
              ))}
            </ul>
          ) : (
            <div className="sol-painel">
              <EstadoVazio
                compacto
                icone={Search}
                titulo={
                  termo.trim()
                    ? `Nenhum chamado encontrado para “${termo.trim()}”${filtroSituacao !== 'todas' ? ` em ${rotuloSituacao}` : ''}`
                    : `Nenhum chamado em ${rotuloSituacao}`
                }
                texto="Confira a palavra ou o código, ou escolha Todas."
                acao={{ rotulo: 'Limpar busca', onClick: () => { setTermo(''); setFiltroSituacao('todas'); } }}
              />
            </div>
          )
        ) : ordenados.length === 0 ? (
          <div className="sol-painel">
            <EstadoVazio
              compacto
              icone={CircleCheck}
              titulo="Nenhum chamado por aqui"
              texto="Quando você abrir um, ele aparece nesta lista para acompanhar até resolver."
            />
          </div>
        ) : (
          <>
            {principais.length > 0 ? (
              <ul className="sol-lista sol-painel">
                {principais.map((c) => (
                  <LinhaChamado key={c.id} chamado={c} agora={agora} onAbrir={onAbrir} />
                ))}
              </ul>
            ) : (
              <p className="texto-suave sol-sem-ativos">Nenhum chamado em andamento. Tudo resolvido por aqui.</p>
            )}
            {concluidos.length > 0 && (
              <>
                <button
                  type="button"
                  className="botao-secundario sol-ver-concluidos"
                  aria-expanded={mostrarConcluidos}
                  onClick={() => setMostrarConcluidos((v) => !v)}
                >
                  {mostrarConcluidos ? 'Esconder concluídos' : `Ver concluídos (${concluidos.length})`}
                </button>
                {mostrarConcluidos && (
                  <ul className="sol-lista sol-painel">
                    {concluidos.map((c) => (
                      <LinhaChamado key={c.id} chamado={c} agora={agora} onAbrir={onAbrir} />
                    ))}
                  </ul>
                )}
              </>
            )}
          </>
        )}
      </section>

      {sugestoes.length > 0 && (
        <section className="sol-secao" aria-labelledby="sol-artigos-titulo">
          <h2 id="sol-artigos-titulo">Guias rápidos</h2>
          <ul className="cartoes-artigo">
            {sugestoes.map((a) => {
              const Ic = ICONE_CATEGORIA[a.categoria];
              return (
                <li key={a.id}>
                  <button type="button" className="cartao-artigo" onClick={() => onAbrirArtigo(a.id)}>
                    <span className="cartao-artigo-icone" aria-hidden="true">
                      <Ic size={20} />
                    </span>
                    <span className="cartao-artigo-texto">
                      <span className="cartao-artigo-titulo">{a.titulo}</span>
                    </span>
                    <ChevronRight size={18} className="sol-linha-seta" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="botao-secundario sol-ver-base" onClick={onConhecimento}>
            Ver toda a ajuda
            <ArrowRight size={16} className="icone" aria-hidden="true" />
          </button>
        </section>
      )}
    </div>
  );
}

export default InicioSolicitante;
