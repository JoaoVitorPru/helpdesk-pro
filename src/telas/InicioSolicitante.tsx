import { useMemo } from 'react';
import {
  BookOpen,
  ChevronRight,
  LayoutGrid,
  CircleCheck,
  Clock,
  Inbox,
  Lightbulb,
  Plus,
  Star,
  UserRound,
} from 'lucide-react';
import type { Artigo, Chamado, Usuario } from '../lib/domain';
import {
  EXPLICACAO_STATUS_SIMPLES,
  ROTULO_STATUS_SIMPLES,
  aguardaAvaliacao,
  chamadoAtivo,
  resumoSolicitante,
} from '../lib/papeis';
import { tempoRelativo } from '../lib/util';
import { EstadoVazio, RotuloCategoria } from '../componentes';
import { ICONE_STATUS } from '../icones';
import type { Servico } from '../lib/catalogo';
import { IconeServico } from './iconesServico';

export interface InicioSolicitanteProps {
  usuario: Usuario;
  chamados: Chamado[];
  artigos: Artigo[];
  servicos?: Servico[];
  agora: Date;
  onAbrir: (id: string) => void;
  onNovo: () => void;
  onConhecimento: () => void;
  onCatalogo?: (servicoId?: string) => void;
  onAbrirArtigo: (id: string) => void;
}

const MAX_SERVICOS = 4;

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

function CartaoChamado({ chamado, agora, onAbrir }: { chamado: Chamado; agora: Date; onAbrir: (id: string) => void }) {
  const avaliar = aguardaAvaliacao(chamado);
  const Ic = ICONE_STATUS[chamado.status];
  return (
    <li>
      <button
        type="button"
        className={`sol-cartao${avaliar ? ' sol-cartao-avaliar' : ''}`}
        onClick={() => onAbrir(chamado.id)}
        data-testid="sol-cartao"
      >
        <span className="sol-cartao-topo">
          <span className="sol-cartao-codigo">{chamado.codigo}</span>
          <span className={`sol-status sol-status-${chamado.status}`}>
            <Ic size={15} strokeWidth={2.3} aria-hidden="true" />
            {ROTULO_STATUS_SIMPLES[chamado.status]}
          </span>
        </span>
        <span className="sol-cartao-titulo">{chamado.titulo}</span>
        <span className="sol-cartao-explicacao">{EXPLICACAO_STATUS_SIMPLES[chamado.status]}</span>
        <span className="sol-cartao-meta">
          <span>
            <UserRound size={15} aria-hidden="true" />
            {chamado.tecnico ? `Técnico: ${chamado.tecnico}` : 'Ainda sem técnico'}
          </span>
          <span>
            <Clock size={15} aria-hidden="true" />
            Atualizado {tempoRelativo(chamado.atualizadoEm, agora)}
          </span>
        </span>
        {avaliar && (
          <span className="sol-cartao-aviso">
            <Star size={16} aria-hidden="true" />
            Avalie o atendimento
          </span>
        )}
        <ChevronRight size={20} className="sol-cartao-seta" aria-hidden="true" />
      </button>
    </li>
  );
}

export function InicioSolicitante({
  usuario,
  chamados,
  artigos,
  servicos = [],
  agora,
  onAbrir,
  onNovo,
  onConhecimento,
  onCatalogo,
  onAbrirArtigo,
}: InicioSolicitanteProps) {
  const pedidos = servicos.filter((s) => s.ativo).slice(0, MAX_SERVICOS);
  const resumo = useMemo(() => resumoSolicitante(chamados), [chamados]);
  const ordenados = useMemo(() => ordenar(chamados), [chamados]);
  const sugestoes = artigos.slice(0, MAX_ARTIGOS);

  return (
    <div className="sol-inicio">
      <header className="sol-boas-vindas">
        <div>
          <h1>
            {saudacao(agora)}, {primeiroNome(usuario.nome)}!
          </h1>
          <p className="sol-subtitulo">
            Está com algum problema no computador, sistema ou impressora? Conte pra gente que um técnico vai ajudar.
          </p>
        </div>
        <button type="button" className="botao-primario sol-cta" onClick={onNovo}>
          <Plus size={22} strokeWidth={2.5} aria-hidden="true" />
          Abrir novo chamado
        </button>
      </header>

      <section className="sol-resumo" aria-label="Resumo dos seus chamados">
        <div className="sol-resumo-item sol-resumo-andamento">
          <Clock size={22} aria-hidden="true" />
          <strong>{resumo.emAndamento}</strong>
          <span>em andamento</span>
        </div>
        <div className="sol-resumo-item sol-resumo-avaliar">
          <Star size={22} aria-hidden="true" />
          <strong>{resumo.aguardandoAvaliacao}</strong>
          <span>aguardando sua avaliação</span>
        </div>
        <div className="sol-resumo-item sol-resumo-concluidos">
          <CircleCheck size={22} aria-hidden="true" />
          <strong>{resumo.concluidos}</strong>
          <span>{resumo.concluidos === 1 ? 'concluído e avaliado' : 'concluídos e avaliados'}</span>
        </div>
      </section>

      <section className="sol-secao" aria-labelledby="sol-meus-titulo">
        <h2 id="sol-meus-titulo" className="sol-secao-titulo">
          Meus chamados
        </h2>
        {ordenados.length === 0 ? (
          <div className="painel">
            <EstadoVazio
              icone={Inbox}
              titulo="Você ainda não abriu nenhum chamado"
              texto="Quando precisar de ajuda, é só abrir um chamado descrevendo o problema. Você acompanha tudo por aqui."
              acao={{ rotulo: 'Abrir meu primeiro chamado', onClick: onNovo, icone: Plus }}
            />
          </div>
        ) : (
          <ul className="sol-lista">
            {ordenados.map((c) => (
              <CartaoChamado key={c.id} chamado={c} agora={agora} onAbrir={onAbrir} />
            ))}
          </ul>
        )}
      </section>

      {onCatalogo && pedidos.length > 0 && (
        <section className="sol-secao" aria-labelledby="sol-pedidos-titulo">
          <h2 id="sol-pedidos-titulo" className="sol-secao-titulo">
            <LayoutGrid size={20} aria-hidden="true" />
            Pedir algo para a TI
          </h2>
          <p className="sol-secao-texto">Não é um problema, é um pedido? Escolha o serviço e preencha só o que importa.</p>
          <ul className="sol-pedidos">
            {pedidos.map((s) => (
              <li key={s.id}>
                <button type="button" className="sol-pedido" onClick={() => onCatalogo(s.id)}>
                  <span className="sol-pedido-icone" aria-hidden="true">
                    <IconeServico nome={s.icone} size={20} />
                  </span>
                  <span className="sol-pedido-nome">{s.nome}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="botao-secundario sol-ver-base" onClick={() => onCatalogo()}>
            <LayoutGrid size={18} aria-hidden="true" />
            Ver o catálogo completo
          </button>
        </section>
      )}

      <section className="sol-secao" aria-labelledby="sol-artigos-titulo">
        <h2 id="sol-artigos-titulo" className="sol-secao-titulo">
          <Lightbulb size={20} aria-hidden="true" />
          Tente resolver agora
        </h2>
        <p className="sol-secao-texto">Muitos problemas comuns têm solução rápida. Veja estes passo a passo:</p>
        {sugestoes.length > 0 && (
          <ul className="sol-artigos">
            {sugestoes.map((a) => (
              <li key={a.id}>
                <button type="button" className="sol-artigo" onClick={() => onAbrirArtigo(a.id)}>
                  <span className="sol-artigo-titulo">{a.titulo}</span>
                  <RotuloCategoria categoria={a.categoria} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="botao-secundario sol-ver-base" onClick={onConhecimento}>
          <BookOpen size={18} aria-hidden="true" />
          Ver toda a base de conhecimento
        </button>
      </section>
    </div>
  );
}

export default InicioSolicitante;
