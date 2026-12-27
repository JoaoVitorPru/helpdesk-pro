import { useState } from 'react';
import { CircleCheck, CircleX, ClipboardCheck, Hourglass, ShieldCheck } from 'lucide-react';
import type { Chamado, Usuario } from '../lib/domain';
import {
  ETAPAS_POR_TIPO,
  ROTULO_TIPO_APROVACAO,
  estadoAprovacao,
  etapaAtual,
  pendentesDeAprovacao,
  resumoAprovacao,
  type Aprovacao,
  type EstadoAprovacao,
  type TipoAprovacao,
} from '../lib/aprovacoes';
import { EstadoVazio, SecaoRecolhivel, TituloComSelo } from '../componentes';
import type { Escopo } from '../lib/operacao';

const ICONE_ESTADO: Record<EstadoAprovacao, typeof Hourglass> = {
  pendente: Hourglass,
  aprovada: CircleCheck,
  recusada: CircleX,
};

const ROTULO_ESTADO: Record<EstadoAprovacao, string> = {
  pendente: 'Aguardando aprovação',
  aprovada: 'Aprovado',
  recusada: 'Recusado',
};

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

export function SeloAprovacao({ aprovacao }: { aprovacao: Aprovacao }) {
  const estado = estadoAprovacao(aprovacao);
  const Ic = ICONE_ESTADO[estado];
  return (
    <span className={`badge aprovacao-badge-${estado}`}>
      <Ic size={13} className="icone" aria-hidden="true" /> {ROTULO_ESTADO[estado]}
    </span>
  );
}

/** Etapas com quem decidiu, quando e o comentário. */
function Etapas({ aprovacao }: { aprovacao: Aprovacao }) {
  const atual = etapaAtual(aprovacao);
  return (
    <ol className="etapas-aprovacao">
      {aprovacao.etapas.map((e, i) => (
        <li key={i} className={`etapa etapa-${e.estado}${i === atual ? ' etapa-atual' : ''}`}>
          <span className="etapa-numero" aria-hidden="true">
            {i + 1}
          </span>
          <div>
            <strong>{e.nome}</strong>
            <small className="texto-suave">
              {e.estado === 'pendente'
                ? i === atual
                  ? 'aguardando decisão'
                  : 'depois da etapa anterior'
                : `${e.estado === 'aprovada' ? 'aprovada' : 'recusada'} por ${e.por} · ${fmt(e.em)}`}
            </small>
            {e.comentario && <q className="etapa-comentario">{e.comentario}</q>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Formulário de decisão da etapa atual. */
function Decisao({
  onDecidir,
  primario = true,
}: {
  onDecidir: (d: 'aprovada' | 'recusada', comentario: string) => string | null;
  /** No detalhe do chamado o primário é responder; aqui a decisão fica secundária. */
  primario?: boolean;
}) {
  const [comentario, setComentario] = useState('');
  const [erro, setErro] = useState('');
  const decidir = (d: 'aprovada' | 'recusada') => {
    const r = onDecidir(d, comentario);
    if (r) setErro(r);
    else {
      setErro('');
      setComentario('');
    }
  };
  return (
    <div className="decisao-aprovacao">
      <label>
        Comentário <span className="texto-suave">(obrigatório para recusar)</span>
        <textarea maxLength={20000} rows={2} value={comentario} onChange={(e) => setComentario(e.target.value)} />
      </label>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <div className="decisao-botoes">
        <button type="button" className={primario ? 'botao-primario' : 'botao-secundario'} onClick={() => decidir('aprovada')}>
          <CircleCheck size={16} className="icone" /> Aprovar etapa
        </button>
        <button type="button" className="botao-secundario botao-perigo-contorno" onClick={() => decidir('recusada')}>
          <CircleX size={16} className="icone" /> Recusar
        </button>
      </div>
    </div>
  );
}

/**
 * Painel de aprovação no detalhe do chamado. Técnico decide (na demo, faz o
 * papel do aprovador) ou marca que o chamado exige aprovação; solicitante só acompanha.
 */
export function PainelAprovacao({
  chamado,
  aprovacao,
  podeGerenciar,
  onDecidir,
  onExigir,
}: {
  chamado: Chamado;
  aprovacao: Aprovacao | null;
  podeGerenciar: boolean;
  onDecidir: (d: 'aprovada' | 'recusada', comentario: string) => string | null;
  onExigir: (tipo: TipoAprovacao) => void;
}) {
  const [tipo, setTipo] = useState<TipoAprovacao>('compra');
  if (!aprovacao) {
    if (!podeGerenciar || chamado.status === 'resolvido' || chamado.status === 'fechado') return null;
    return (
      <SecaoRecolhivel id="detalhe-aprovacao" titulo="Aprovação" resumo="não exigida" className="painel-aprovacao">
        <p className="texto-suave">Compra ou liberação de acesso? Marque para o chamado só avançar depois de aprovado.</p>
        <div className="exigir-aprovacao">
          <label>
            Tipo
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoAprovacao)}>
              {(Object.keys(ROTULO_TIPO_APROVACAO) as TipoAprovacao[]).map((t) => (
                <option key={t} value={t}>
                  {ROTULO_TIPO_APROVACAO[t]} ({ETAPAS_POR_TIPO[t].join(' → ')})
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="botao-secundario" onClick={() => onExigir(tipo)}>
            <ShieldCheck size={16} className="icone" /> Exigir aprovação
          </button>
        </div>
      </SecaoRecolhivel>
    );
  }
  const estado = estadoAprovacao(aprovacao);
  // Exceção v8: aprovação pendente trava o chamado, então fica sempre à vista para quem decide.
  return (
    <SecaoRecolhivel
      id="detalhe-aprovacao"
      titulo={`Aprovação de ${ROTULO_TIPO_APROVACAO[aprovacao.tipo].toLowerCase()}`}
      resumo={<SeloAprovacao aprovacao={aprovacao} />}
      fixa={podeGerenciar && estado === 'pendente'}
      className={`painel-aprovacao painel-aprovacao-${estado}`}
      testId="painel-aprovacao"
    >
      <p className="resumo-aprovacao">{resumoAprovacao(aprovacao)}</p>
      <Etapas aprovacao={aprovacao} />
      {podeGerenciar && estado === 'pendente' && <Decisao onDecidir={onDecidir} primario={false} />}
      {!podeGerenciar && estado === 'pendente' && (
        <p className="texto-suave">Você será avisado aqui quando cada etapa for decidida. O atendimento começa depois da aprovação.</p>
      )}
    </SecaoRecolhivel>
  );
}

/** Fila de aprovações do técnico/aprovador. */
export function TelaAprovacoes({
  aprovacoes,
  chamados,
  usuario,
  modo,
  onDecidir,
  onAbrirChamado,
}: {
  aprovacoes: Aprovacao[];
  chamados: Chamado[];
  usuario: Usuario;
  modo: Escopo;
  onDecidir: (codigo: string, d: 'aprovada' | 'recusada', comentario: string) => string | null;
  onAbrirChamado: (codigo: string) => void;
}) {
  const [aba, setAba] = useState<'pendentes' | 'decididas'>('pendentes');
  const pendentes = pendentesDeAprovacao(aprovacoes);
  const decididas = aprovacoes.filter((a) => estadoAprovacao(a) !== 'pendente').sort((a, b) => b.criadaEm.localeCompare(a.criadaEm));
  const lista = aba === 'pendentes' ? pendentes : decididas;
  const chamadoDe = (codigo: string) => chamados.find((c) => c.codigo === codigo);

  return (
    <>
      <header className="cabecalho">
        <div>
          <TituloComSelo titulo="Aprovações" rotuloSelo={modo === 'demo' ? 'Demo' : 'Conta real'} explicacao={`${modo === 'demo' ? 'Demonstração, neste navegador' : 'Salvo na sua conta'}: não há papel separado de gestor. O técnico logado registra a decisão de cada etapa em nome do aprovador (${usuario.nome} fica como responsável pelo registro). Nenhum e-mail de aprovação é enviado.`} />
          <p className="texto-suave">
            Pedidos de compra e de acesso esperam aprovação, etapa por etapa, antes de o atendimento começar. Recusar exige um comentário.
          </p>
        </div>
      </header>
      <div className="abas" role="group" aria-label="Aprovações">
        <button type="button" aria-pressed={aba === 'pendentes'} className={aba === 'pendentes' ? 'ativo' : ''} onClick={() => setAba('pendentes')}>
          Pendentes <span className="contador">{pendentes.length}</span>
        </button>
        <button type="button" aria-pressed={aba === 'decididas'} className={aba === 'decididas' ? 'ativo' : ''} onClick={() => setAba('decididas')}>
          Decididas
        </button>
      </div>
      {lista.length === 0 ? (
        <section className="painel">
          <EstadoVazio
            icone={ClipboardCheck}
            titulo={aba === 'pendentes' ? 'Nada aguardando aprovação' : 'Nenhuma decisão ainda'}
            texto="Pedidos de “Equipamento ou periférico” (compra) e “Acesso a sistema ou pasta” no catálogo exigem aprovação. Também dá para marcar no detalhe do chamado."
          />
        </section>
      ) : (
        <ul className="lista-aprovacoes">
          {lista.map((a) => {
            const c = chamadoDe(a.chamadoCodigo);
            return (
              <li key={a.chamadoCodigo} className="painel cartao-aprovacao" data-testid="aprovacao">
                <div className="cartao-config-topo">
                  <div>
                    <button type="button" className="link-botao mono" onClick={() => onAbrirChamado(a.chamadoCodigo)}>
                      {a.chamadoCodigo}
                    </button>{' '}
                    <strong>{c?.titulo ?? '(chamado não encontrado)'}</strong>
                    <small className="texto-suave bloco">
                      {ROTULO_TIPO_APROVACAO[a.tipo]} · pedido por {c?.solicitante ?? '—'} · {c?.departamento ?? ''} · origem: {a.origem}
                    </small>
                  </div>
                  <SeloAprovacao aprovacao={a} />
                </div>
                <Etapas aprovacao={a} />
                {estadoAprovacao(a) === 'pendente' && <Decisao onDecidir={(d, com) => onDecidir(a.chamadoCodigo, d, com)} />}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
