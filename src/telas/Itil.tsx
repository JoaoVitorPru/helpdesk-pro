import { useState } from 'react';
import { AlertTriangle, GitBranch, Plus, SearchCheck, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { PRIORIDADES, ROTULO_PRIORIDADE, type Chamado, type Prioridade } from '../lib/domain';
import {
  ROTULO_RISCO,
  ROTULO_STATUS_MUDANCA,
  ROTULO_STATUS_PROBLEMA,
  avancarMudanca,
  avancarProblema,
  bloqueioMudanca,
  bloqueioProblema,
  candidatosAProblema,
  conflitosDeJanela,
  novaMudanca,
  novoProblema,
  pontuacaoRisco,
  transicoesMudanca,
  transicoesProblema,
  type Mudanca,
  type NivelRisco,
  type Problema,
  type StatusMudanca,
  type StatusProblema,
} from '../lib/itil';
import type { Escopo } from '../lib/operacao';
import { EstadoVazio, ItemRecolhivel, MarcadorPrioridade, Modal, TituloComSelo } from '../componentes';
import type { GrupoCorrelacao } from '../lib/onda5';
import { PainelCorrelacao } from './Onda5';

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const paraInputLocal = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

interface Props {
  problemas: Problema[];
  mudancas: Mudanca[];
  chamados: Chamado[];
  tecnicos: string[];
  usuarioNome: string;
  podeGerenciar: boolean;
  modo: Escopo;
  onSalvarProblemas: (lista: Problema[], detalhe: string) => void;
  onSalvarMudancas: (lista: Mudanca[], detalhe: string) => void;
  /** Resolver/fechar o problema reflete nos chamados ligados (App persiste). */
  onRefletirProblema: (problema: Problema) => void;
  onAbrirChamado: (codigo: string) => void;
  /** Onda 5: grupos parecidos recentes sugeridos pela correlação explicável. */
  correlacoes?: GrupoCorrelacao[];
  onAceitarCorrelacao?: (grupo: GrupoCorrelacao) => void;
  onRecusarCorrelacao?: (grupo: GrupoCorrelacao) => void;
}

export function TelaItil(props: Props) {
  const [aba, setAba] = useState<'problemas' | 'mudancas'>('problemas');
  const [criando, setCriando] = useState<'problema' | 'mudanca' | null>(null);
  const abertos = props.problemas.filter((p) => p.status !== 'fechado').length;
  const aguardando = props.mudancas.filter((m) => m.status === 'aguardando_aprovacao').length;
  return (
    <>
      <header className="cabecalho">
        <div>
          <TituloComSelo titulo="Problemas e mudanças (ITIL)" rotuloSelo={props.modo === 'demo' ? 'Demo' : 'Neste navegador'} explicacao={props.modo === 'demo' ? 'Demonstração: problemas e mudanças ficam neste navegador, com dados de exemplo.' : 'Problemas e mudanças ainda ficam salvos só neste navegador — eles não acompanham a sua conta em outro aparelho.'} />
          <p className="texto-suave">
            Problema agrupa chamados da mesma causa. Mudança registra o que vai ser alterado no ambiente, com
            risco, janela e aprovação.
          </p>
        </div>
        {props.podeGerenciar && (
          <div className="cabecalho-acoes">
            <button className="botao-primario" onClick={() => setCriando(aba === 'problemas' ? 'problema' : 'mudanca')}>
              <Plus size={16} className="icone" aria-hidden="true" /> {aba === 'problemas' ? 'Novo problema' : 'Nova mudança'}
            </button>
          </div>
        )}
      </header>
      {!props.podeGerenciar && (
        <p className="aviso-simulacao">Seu cargo enxerga problemas e mudanças, mas não altera.</p>
      )}
      <div className="abas abas-discretas" role="group" aria-label="Problemas e mudanças">
        <button aria-pressed={aba === 'problemas'} className={aba === 'problemas' ? 'ativo' : ''} onClick={() => setAba('problemas')}>
          Problemas <span className="abas-contagem">{abertos} abertos</span>
        </button>
        <button aria-pressed={aba === 'mudancas'} className={aba === 'mudancas' ? 'ativo' : ''} onClick={() => setAba('mudancas')}>
          Mudanças <span className="abas-contagem">{aguardando} aguardando aprovação</span>
        </button>
      </div>
      {aba === 'problemas' ? (
        <AbaProblemas {...props} criando={criando === 'problema'} onFecharCriacao={() => setCriando(null)} />
      ) : (
        <AbaMudancas {...props} criando={criando === 'mudanca'} onFecharCriacao={() => setCriando(null)} />
      )}
    </>
  );
}

interface PropsAba extends Props {
  criando: boolean;
  onFecharCriacao: () => void;
}

/** Linha do item: código, título e, embaixo, situação em texto. */
function CabecaItil({ codigo, titulo }: { codigo: string; titulo: string }) {
  return (
    <>
      <span className="itil-codigo">{codigo}</span> <span className="item-titulo">{titulo}</span>
    </>
  );
}

function MetaItil({ children }: { children: ReactNode }) {
  return <span className="itil-meta">{children}</span>;
}

// ---- Problemas ---------------------------------------------------------------

function AbaProblemas({ problemas, chamados, tecnicos, usuarioNome, podeGerenciar, onSalvarProblemas, onRefletirProblema, onAbrirChamado, criando, onFecharCriacao, correlacoes = [], onAceitarCorrelacao, onRecusarCorrelacao }: PropsAba) {
  const recorrencias = candidatosAProblema(chamados).filter(
    (g) => !problemas.some((p) => p.status !== 'fechado' && g.chamados.every((c) => p.chamados.includes(c.codigo))),
  );

  function atualizar(p: Problema, detalhe: string) {
    onSalvarProblemas(problemas.map((x) => (x.id === p.id ? p : x)), detalhe);
  }

  return (
    <>
      {onAceitarCorrelacao && onRecusarCorrelacao && (
        <PainelCorrelacao
          grupos={correlacoes}
          podeGerenciar={podeGerenciar}
          onAceitar={onAceitarCorrelacao}
          onRecusar={onRecusarCorrelacao}
          onAbrirChamado={onAbrirChamado}
        />
      )}
      {recorrencias.length > 0 && podeGerenciar && (
        <p className="aviso-simulacao">
          Recorrência: {recorrencias.map((g) => `${g.chamados.length} chamados ativos de ${g.categoria}`).join(' · ')}. Vale
          agrupar num problema.
        </p>
      )}
      {problemas.length === 0 ? (
        <EstadoVazio icone={SearchCheck} titulo="Nenhum problema registrado" texto="Quando o mesmo defeito voltar em vários chamados, agrupe aqui e registre a causa raiz." />
      ) : (
        <ul className="lista-itil">
          {problemas.map((p) => (
            <CartaoProblema
              key={p.id}
              problema={p}
              chamados={chamados}
              podeGerenciar={podeGerenciar}
              onAtualizar={atualizar}
              onRefletir={onRefletirProblema}
              onAbrirChamado={onAbrirChamado}
            />
          ))}
        </ul>
      )}
      {criando && (
        <EditorProblema
          chamados={chamados}
          tecnicos={tecnicos}
          usuarioNome={usuarioNome}
          onFechar={onFecharCriacao}
          onSalvar={(dados) => {
            const novo = novoProblema(dados, problemas);
            onSalvarProblemas([novo, ...problemas], `criou o problema ${novo.codigo}`);
            onFecharCriacao();
          }}
        />
      )}
    </>
  );
}

function CartaoProblema({
  problema: p,
  chamados,
  podeGerenciar,
  onAtualizar,
  onRefletir,
  onAbrirChamado,
}: {
  problema: Problema;
  chamados: Chamado[];
  podeGerenciar: boolean;
  onAtualizar: (p: Problema, detalhe: string) => void;
  onRefletir: (p: Problema) => void;
  onAbrirChamado: (codigo: string) => void;
}) {
  const [rascunho, setRascunho] = useState({ causaRaiz: p.causaRaiz, solucaoContorno: p.solucaoContorno, solucaoDefinitiva: p.solucaoDefinitiva });
  const [vinculando, setVinculando] = useState('');
  const [erro, setErro] = useState('');
  const sujo = rascunho.causaRaiz !== p.causaRaiz || rascunho.solucaoContorno !== p.solucaoContorno || rascunho.solucaoDefinitiva !== p.solucaoDefinitiva;
  const ativos = chamados.filter((c) => (c.status === 'aberto' || c.status === 'em_atendimento' || c.status === 'aguardando_solicitante') && !p.chamados.includes(c.codigo));

  function salvarCampos(): Problema {
    const atualizado = { ...p, ...rascunho, atualizadoEm: new Date().toISOString() };
    onAtualizar(atualizado, `atualizou causa/contorno do ${p.codigo}`);
    return atualizado;
  }

  function avancar(para: StatusProblema) {
    setErro('');
    const base = sujo ? { ...p, ...rascunho } : p;
    const bloqueio = bloqueioProblema(base, para);
    if (bloqueio) return setErro(bloqueio);
    const novo = avancarProblema(base, para);
    onAtualizar(novo, `${p.codigo}: ${ROTULO_STATUS_PROBLEMA[p.status]} → ${ROTULO_STATUS_PROBLEMA[para]}`);
    if (para === 'resolvido' || para === 'fechado') onRefletir(novo);
  }

  const campo = (rotulo: string, chave: keyof typeof rascunho, placeholder: string) =>
    podeGerenciar ? (
      <label className="itil-campo">
        {rotulo}
        <textarea maxLength={5000} value={rascunho[chave]} placeholder={placeholder} onChange={(e) => setRascunho({ ...rascunho, [chave]: e.target.value })} />
      </label>
    ) : (
      <p className="itil-leitura">
        <strong>{rotulo}</strong>
        {p[chave] || 'Ainda não registrado.'}
      </p>
    );

  const transicoes = transicoesProblema(p.status);
  const primaria = transicoes.find((para) => para === 'resolvido' || para === 'fechado');

  return (
    <ItemRecolhivel
      className="cartao-itil"
      cabeca={<CabecaItil codigo={p.codigo} titulo={p.titulo} />}
      meta={
        <MetaItil>
          <span className={`badge badge-problema-${p.status}`}>{ROTULO_STATUS_PROBLEMA[p.status]}</span>
          <MarcadorPrioridade prioridade={p.prioridade} />
          <span>
            {p.chamados.length} {p.chamados.length === 1 ? 'chamado' : 'chamados'}
          </span>
        </MetaItil>
      }
    >
      <p className="itil-descricao">{p.descricao}</p>
      <p className="itil-leitura">
        <strong>Responsável</strong>
        {p.responsavel} · desde {dataHora(p.criadoEm)}
      </p>
      <div>
        <p className="itil-leitura">
          <strong>Chamados agrupados ({p.chamados.length})</strong>
        </p>
        <div className="itil-vinculos">
          {p.chamados.map((codigo) => (
            <span key={codigo} className="chip-vinculo">
              <button type="button" onClick={() => onAbrirChamado(codigo)} style={{ all: 'unset', cursor: 'pointer' }}>
                {codigo}
              </button>
              {podeGerenciar && (
                <button
                  type="button"
                  className="remover"
                  aria-label={`Desvincular ${codigo} do problema`}
                  onClick={() => onAtualizar({ ...p, chamados: p.chamados.filter((c) => c !== codigo) }, `desvinculou ${codigo} do ${p.codigo}`)}
                  style={{ all: 'unset', cursor: 'pointer' }}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </span>
          ))}
          {p.chamados.length === 0 && <span className="texto-suave">Nenhum chamado ligado ainda.</span>}
        </div>
        {podeGerenciar && ativos.length > 0 && (
          <div className="itil-acoes">
            <select aria-label={`Vincular chamado ao ${p.codigo}`} value={vinculando} onChange={(e) => setVinculando(e.target.value)}>
              <option value="">Vincular chamado ativo…</option>
              {ativos.map((c) => (
                <option key={c.codigo} value={c.codigo}>
                  {c.codigo} · {c.titulo}
                </option>
              ))}
            </select>
            <button
              className="botao-secundario"
              disabled={!vinculando}
              onClick={() => {
                onAtualizar({ ...p, chamados: [...p.chamados, vinculando] }, `vinculou ${vinculando} ao ${p.codigo}`);
                setVinculando('');
              }}
            >
              Vincular
            </button>
          </div>
        )}
      </div>
      {campo('Causa raiz', 'causaRaiz', 'Por que isso acontece de verdade?')}
      {campo('Solução de contorno', 'solucaoContorno', 'Como o pessoal se vira enquanto não resolve de vez?')}
      {campo('Solução definitiva', 'solucaoDefinitiva', 'O que elimina a causa?')}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {podeGerenciar && (
        <div className="itil-acoes">
          {sujo && (
            <button className="botao-secundario" onClick={salvarCampos}>
              Salvar registros
            </button>
          )}
          {transicoes.map((para) => (
            <button key={para} className={para === primaria ? 'botao-primario' : 'botao-secundario'} onClick={() => avancar(para)}>
              {para === 'fechado' ? 'Fechar problema' : ROTULO_STATUS_PROBLEMA[para]}
            </button>
          ))}
        </div>
      )}
      {(p.status === 'resolvido' || p.status === 'fechado') && (
        <p className="texto-suave">Ao resolver/fechar, os chamados ligados ainda ativos são resolvidos com a solução registrada.</p>
      )}
    </ItemRecolhivel>
  );
}

function EditorProblema({
  chamados,
  tecnicos,
  usuarioNome,
  onFechar,
  onSalvar,
}: {
  chamados: Chamado[];
  tecnicos: string[];
  usuarioNome: string;
  onFechar: () => void;
  onSalvar: (dados: { titulo: string; descricao: string; prioridade: Prioridade; responsavel: string; chamados: string[] }) => void;
}) {
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [prioridade, setPrioridade] = useState<Prioridade>('alta');
  const [responsavel, setResponsavel] = useState(usuarioNome);
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [erro, setErro] = useState('');
  const ativos = chamados.filter((c) => c.status === 'aberto' || c.status === 'em_atendimento' || c.status === 'aguardando_solicitante');

  return (
    <Modal titulo="Novo problema" onFechar={onFechar}>
      <form
        className="form-config"
        onSubmit={(e) => {
          e.preventDefault();
          if (titulo.trim().length < 8) return setErro('Dê um título claro ao problema (pelo menos 8 letras).');
          if (selecionados.length === 0) return setErro('Selecione pelo menos um chamado recorrente para agrupar.');
          onSalvar({ titulo, descricao, prioridade, responsavel, chamados: selecionados });
        }}
      >
        <label>
          Título do problema
          <input maxLength={200} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Internet caindo repetidamente na Expedição" />
        </label>
        <label>
          Descrição
          <textarea maxLength={20000} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="O que se repete, onde e com que frequência?" />
        </label>
        <div className="grade-form grade-form-2">
          <label>
            Prioridade
            <select value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade)}>
              {PRIORIDADES.map((p) => (
                <option key={p} value={p}>
                  {ROTULO_PRIORIDADE[p]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Responsável
            <select value={responsavel} onChange={(e) => setResponsavel(e.target.value)}>
              {[usuarioNome, ...tecnicos.filter((t) => t !== usuarioNome)].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        <fieldset>
          <legend>Chamados recorrentes para agrupar</legend>
          <div className="lista-check-chamados">
            {ativos.map((c) => (
              <label key={c.codigo}>
                <input
                  type="checkbox"
                  checked={selecionados.includes(c.codigo)}
                  onChange={(e) =>
                    setSelecionados(e.target.checked ? [...selecionados, c.codigo] : selecionados.filter((x) => x !== c.codigo))
                  }
                />
                <span>
                  <strong>{c.codigo}</strong> · {c.titulo} <small>({c.categoria})</small>
                </span>
              </label>
            ))}
            {ativos.length === 0 && <p className="texto-suave">Nenhum chamado ativo para agrupar.</p>}
          </div>
        </fieldset>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <div className="acoes-form">
          <button type="button" className="botao-secundario" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className="botao-primario">
            Criar problema
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---- Mudanças ----------------------------------------------------------------

function AbaMudancas({ mudancas, problemas, chamados, tecnicos, usuarioNome, podeGerenciar, onSalvarMudancas, onAbrirChamado, criando, onFecharCriacao }: PropsAba) {
  function atualizar(m: Mudanca, detalhe: string) {
    onSalvarMudancas(mudancas.map((x) => (x.id === m.id ? m : x)), detalhe);
  }
  return (
    <>
      {mudancas.length === 0 ? (
        <EstadoVazio icone={GitBranch} titulo="Nenhuma mudança registrada" texto="Troca de equipamento, atualização de sistema, mudança de rede: registre antes, com risco, janela e plano de retorno." />
      ) : (
        <ul className="lista-itil">
          {mudancas.map((m) => (
            <CartaoMudanca
              key={m.id}
              mudanca={m}
              todas={mudancas}
              usuarioNome={usuarioNome}
              podeGerenciar={podeGerenciar}
              onAtualizar={atualizar}
              onAbrirChamado={onAbrirChamado}
            />
          ))}
        </ul>
      )}
      {criando && (
        <EditorMudanca
          problemas={problemas}
          chamados={chamados}
          tecnicos={tecnicos}
          usuarioNome={usuarioNome}
          onFechar={onFecharCriacao}
          onSalvar={(dados) => {
            const nova = novaMudanca(dados, mudancas);
            onSalvarMudancas([nova, ...mudancas], `criou a mudança ${nova.codigo}`);
            onFecharCriacao();
          }}
        />
      )}
    </>
  );
}

function CartaoMudanca({
  mudanca: m,
  todas,
  usuarioNome,
  podeGerenciar,
  onAtualizar,
  onAbrirChamado,
}: {
  mudanca: Mudanca;
  todas: Mudanca[];
  usuarioNome: string;
  podeGerenciar: boolean;
  onAtualizar: (m: Mudanca, detalhe: string) => void;
  onAbrirChamado: (codigo: string) => void;
}) {
  const [resultado, setResultado] = useState(m.resultado);
  const [comentario, setComentario] = useState('');
  const [erro, setErro] = useState('');
  const risco = pontuacaoRisco(m);
  const conflitos = conflitosDeJanela(m, todas);

  function avancar(para: StatusMudanca) {
    setErro('');
    const base = { ...m, resultado };
    const bloqueio = bloqueioMudanca(base, para);
    if (bloqueio) return setErro(bloqueio);
    if (para === 'recusada' && !comentario.trim()) return setErro('Para recusar, escreva o motivo no comentário de aprovação.');
    onAtualizar(avancarMudanca(base, para, usuarioNome, comentario), `${m.codigo}: ${ROTULO_STATUS_MUDANCA[m.status]} → ${ROTULO_STATUS_MUDANCA[para]}`);
  }

  const rotuloBotao: Partial<Record<StatusMudanca, string>> = {
    aguardando_aprovacao: 'Pedir aprovação',
    aprovada: 'Aprovar mudança',
    recusada: 'Recusar',
    em_execucao: 'Começar execução',
    concluida: 'Concluir com sucesso',
    falhou: 'Marcar como falhou',
    cancelada: 'Cancelar',
    rascunho: 'Voltar para rascunho',
  };

  return (
    <ItemRecolhivel
      className="cartao-itil"
      cabeca={<CabecaItil codigo={m.codigo} titulo={m.titulo} />}
      meta={
        <MetaItil>
          <span className={`badge badge-mudanca-${m.status}`}>{ROTULO_STATUS_MUDANCA[m.status]}</span>
          <span>{dataHora(m.janelaInicio)}</span>
          {conflitos.length > 0 && <span className="texto-perigo">conflito de janela</span>}
        </MetaItil>
      }
    >
      <p className="itil-descricao">{m.descricao}</p>
      <p className="itil-leitura">
        <strong>Risco × impacto</strong>
        <span className={`risco-${m.risco}`}>Risco {ROTULO_RISCO[m.risco].toLowerCase()}</span> ·{' '}
        <span className={`risco-${m.impacto}`}>impacto {ROTULO_RISCO[m.impacto].toLowerCase()}</span> · {risco.pontos}/9 — {risco.leitura}
      </p>
      <p className="itil-leitura">
        <strong>Janela planejada</strong>
        {dataHora(m.janelaInicio)} → {dataHora(m.janelaFim)} · responsável {m.responsavel}
      </p>
      {conflitos.length > 0 && (
        <p className="erro" role="alert">
          <AlertTriangle size={15} aria-hidden="true" /> Conflito de janela com {conflitos.map((c) => c.codigo).join(', ')} — duas mudanças ao mesmo tempo aumentam o risco.
        </p>
      )}
      <p className="itil-leitura">
        <strong>Plano de retorno</strong>
        {m.planoRetorno || 'Ainda não descrito.'}
      </p>
      {m.vinculos.length > 0 && (
        <div className="itil-vinculos">
          {m.vinculos.map((codigo) =>
            codigo.startsWith('CH-') ? (
              <button key={codigo} type="button" className="chip-vinculo" onClick={() => onAbrirChamado(codigo)}>
                {codigo}
              </button>
            ) : (
              <span key={codigo} className="chip-vinculo">
                {codigo}
              </span>
            ),
          )}
        </div>
      )}
      {m.aprovadaPor && (
        <p className="itil-leitura">
          <strong>{m.status === 'recusada' ? 'Recusada por' : 'Aprovada por'}</strong>
          {m.aprovadaPor}
          {m.aprovadaEm ? ` em ${dataHora(m.aprovadaEm)}` : ''}
          {m.comentarioAprovacao ? ` — “${m.comentarioAprovacao}”` : ''}
        </p>
      )}
      {m.resultado && m.status !== 'em_execucao' && (
        <p className="itil-leitura">
          <strong>Resultado</strong>
          {m.resultado}
        </p>
      )}
      {podeGerenciar && m.status === 'aguardando_aprovacao' && (
        <label className="itil-campo">
          Comentário da aprovação
          <input maxLength={200} value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Ex.: aprovado fora do expediente" />
        </label>
      )}
      {podeGerenciar && m.status === 'em_execucao' && (
        <label className="itil-campo">
          Resultado da execução
          <textarea maxLength={5000} value={resultado} onChange={(e) => setResultado(e.target.value)} placeholder="O que aconteceu? A rede voltou? Precisou do plano de retorno?" />
        </label>
      )}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {podeGerenciar && (
        <div className="itil-acoes">
          {transicoesMudanca(m.status).map((para) => (
            <button
              key={para}
              className={para === 'aprovada' || para === 'concluida' || para === 'aguardando_aprovacao' ? 'botao-primario' : 'botao-secundario'}
              onClick={() => avancar(para)}
            >
              {rotuloBotao[para] ?? ROTULO_STATUS_MUDANCA[para]}
            </button>
          ))}
        </div>
      )}
    </ItemRecolhivel>
  );
}

function EditorMudanca({
  problemas,
  chamados,
  tecnicos,
  usuarioNome,
  onFechar,
  onSalvar,
}: {
  problemas: Problema[];
  chamados: Chamado[];
  tecnicos: string[];
  usuarioNome: string;
  onFechar: () => void;
  onSalvar: (dados: Parameters<typeof novaMudanca>[0]) => void;
}) {
  const [amanha] = useState(() => {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    d.setHours(20, 0, 0, 0);
    return d;
  });
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [planoRetorno, setPlanoRetorno] = useState('');
  const [risco, setRisco] = useState<NivelRisco>('medio');
  const [impacto, setImpacto] = useState<NivelRisco>('medio');
  const [responsavel, setResponsavel] = useState(usuarioNome);
  const [inicio, setInicio] = useState(paraInputLocal(amanha));
  const [fim, setFim] = useState(paraInputLocal(new Date(amanha.getTime() + 2 * 60 * 60 * 1000)));
  const [vinculos, setVinculos] = useState<string[]>([]);
  const [erro, setErro] = useState('');
  const opcoesVinculo = [
    ...problemas.filter((p) => p.status !== 'fechado').map((p) => ({ codigo: p.codigo, rotulo: `${p.codigo} · ${p.titulo}` })),
    ...chamados.filter((c) => c.status === 'aberto' || c.status === 'em_atendimento' || c.status === 'aguardando_solicitante').map((c) => ({ codigo: c.codigo, rotulo: `${c.codigo} · ${c.titulo}` })),
  ];

  return (
    <Modal titulo="Nova mudança" onFechar={onFechar}>
      <form
        className="form-config"
        onSubmit={(e) => {
          e.preventDefault();
          if (titulo.trim().length < 8) return setErro('Dê um título claro à mudança (pelo menos 8 letras).');
          if (new Date(fim) <= new Date(inicio)) return setErro('A janela precisa terminar depois de começar.');
          onSalvar({
            titulo,
            descricao,
            planoRetorno,
            risco,
            impacto,
            responsavel,
            janelaInicio: new Date(inicio).toISOString(),
            janelaFim: new Date(fim).toISOString(),
            vinculos,
          });
        }}
      >
        <label>
          Título da mudança
          <input maxLength={200} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Trocar o switch do rack da Expedição" />
        </label>
        <label>
          O que vai ser feito
          <textarea maxLength={20000} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </label>
        <label>
          Plano de retorno (como desfazer se der errado)
          <textarea maxLength={5000} value={planoRetorno} onChange={(e) => setPlanoRetorno(e.target.value)} placeholder="Ex.: manter o equipamento antigo configurado ao lado e religar os cabos" />
        </label>
        <div className="grade-form grade-form-2">
          <label>
            Risco de dar errado
            <select value={risco} onChange={(e) => setRisco(e.target.value as NivelRisco)}>
              {(Object.keys(ROTULO_RISCO) as NivelRisco[]).map((n) => (
                <option key={n} value={n}>
                  {ROTULO_RISCO[n]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Impacto se der errado
            <select value={impacto} onChange={(e) => setImpacto(e.target.value as NivelRisco)}>
              {(Object.keys(ROTULO_RISCO) as NivelRisco[]).map((n) => (
                <option key={n} value={n}>
                  {ROTULO_RISCO[n]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Janela: início
            <input type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} />
          </label>
          <label>
            Janela: fim
            <input type="datetime-local" value={fim} onChange={(e) => setFim(e.target.value)} />
          </label>
          <label>
            Responsável
            <select value={responsavel} onChange={(e) => setResponsavel(e.target.value)}>
              {[usuarioNome, ...tecnicos.filter((t) => t !== usuarioNome)].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        <fieldset>
          <legend>Ligar a problema/chamado (opcional)</legend>
          <div className="lista-check-chamados">
            {opcoesVinculo.map((o) => (
              <label key={o.codigo}>
                <input
                  type="checkbox"
                  checked={vinculos.includes(o.codigo)}
                  onChange={(e) => setVinculos(e.target.checked ? [...vinculos, o.codigo] : vinculos.filter((x) => x !== o.codigo))}
                />
                <span>{o.rotulo}</span>
              </label>
            ))}
            {opcoesVinculo.length === 0 && <p className="texto-suave">Nada aberto para ligar.</p>}
          </div>
        </fieldset>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <div className="acoes-form">
          <button type="button" className="botao-secundario" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className="botao-primario">
            Salvar como rascunho
          </button>
        </div>
      </form>
    </Modal>
  );
}
