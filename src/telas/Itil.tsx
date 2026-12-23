import { useState } from 'react';
import { AlertTriangle, GitBranch, Plus, SearchCheck, X } from 'lucide-react';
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
import { BadgePrioridade, EstadoVazio, Modal } from '../componentes';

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
}

export function TelaItil(props: Props) {
  const [aba, setAba] = useState<'problemas' | 'mudancas'>('problemas');
  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Problemas e mudanças (ITIL)</h1>
          <p className="texto-suave">
            Chamado resolve o sintoma de uma pessoa. <strong>Problema</strong> agrupa os chamados
            recorrentes da mesma causa, com causa raiz e solução de contorno. <strong>Mudança</strong>{' '}
            registra o que vai ser alterado no ambiente, com risco, janela planejada e aprovação.
          </p>
        </div>
      </header>
      {props.modo !== 'demo' && (
        <p className="aviso-simulacao">
          Na conta real, problemas e mudanças ficam neste navegador por enquanto (como os outros
          cadastros) — a migração <code>supabase/v7.sql</code> leva para o banco quando for executada.
        </p>
      )}
      {!props.podeGerenciar && (
        <p className="aviso-simulacao">Seu cargo enxerga problemas e mudanças, mas não altera — somente leitura.</p>
      )}
      <div className="abas" role="group" aria-label="Problemas e mudanças">
        <button aria-pressed={aba === 'problemas'} className={aba === 'problemas' ? 'ativo' : ''} onClick={() => setAba('problemas')}>
          <SearchCheck size={16} aria-hidden="true" /> Problemas ({props.problemas.filter((p) => p.status !== 'fechado').length} abertos)
        </button>
        <button aria-pressed={aba === 'mudancas'} className={aba === 'mudancas' ? 'ativo' : ''} onClick={() => setAba('mudancas')}>
          <GitBranch size={16} aria-hidden="true" /> Mudanças ({props.mudancas.filter((m) => m.status === 'aguardando_aprovacao').length} aguardando aprovação)
        </button>
      </div>
      {aba === 'problemas' ? <AbaProblemas {...props} /> : <AbaMudancas {...props} />}
    </>
  );
}

// ---- Problemas ---------------------------------------------------------------

function AbaProblemas({ problemas, chamados, tecnicos, usuarioNome, podeGerenciar, onSalvarProblemas, onRefletirProblema, onAbrirChamado }: Props) {
  const [criando, setCriando] = useState(false);
  const recorrencias = candidatosAProblema(chamados).filter(
    (g) => !problemas.some((p) => p.status !== 'fechado' && g.chamados.every((c) => p.chamados.includes(c.codigo))),
  );

  function atualizar(p: Problema, detalhe: string) {
    onSalvarProblemas(problemas.map((x) => (x.id === p.id ? p : x)), detalhe);
  }

  return (
    <>
      {podeGerenciar && (
        <div className="cabecalho-acoes" style={{ marginBottom: 16 }}>
          <button className="botao-primario" onClick={() => setCriando(true)}>
            <Plus size={16} className="icone" aria-hidden="true" /> Novo problema
          </button>
        </div>
      )}
      {recorrencias.length > 0 && podeGerenciar && (
        <p className="aviso-simulacao">
          <AlertTriangle size={15} aria-hidden="true" /> Recorrência detectada:{' '}
          {recorrencias.map((g) => `${g.chamados.length} chamados ativos de ${g.categoria}`).join(' · ')}.
          Vale agrupar num problema para atacar a causa, não só o sintoma.
        </p>
      )}
      {problemas.length === 0 ? (
        <EstadoVazio icone={SearchCheck} titulo="Nenhum problema registrado" texto="Quando o mesmo defeito voltar em vários chamados, agrupe aqui e registre a causa raiz." />
      ) : (
        <ul className="grade-itil">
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
          onFechar={() => setCriando(false)}
          onSalvar={(dados) => {
            const novo = novoProblema(dados, problemas);
            onSalvarProblemas([novo, ...problemas], `criou o problema ${novo.codigo}`);
            setCriando(false);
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
  const ativos = chamados.filter((c) => (c.status === 'aberto' || c.status === 'em_atendimento') && !p.chamados.includes(c.codigo));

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
        <textarea maxLength={60000} value={rascunho[chave]} placeholder={placeholder} onChange={(e) => setRascunho({ ...rascunho, [chave]: e.target.value })} />
      </label>
    ) : (
      <p className="itil-leitura">
        <strong>{rotulo}</strong>
        {p[chave] || 'Ainda não registrado.'}
      </p>
    );

  return (
    <li className="painel cartao-itil">
      <div className="itil-topo">
        <span className="itil-codigo">{p.codigo}</span>
        <span className={`badge badge-problema-${p.status}`}>{ROTULO_STATUS_PROBLEMA[p.status]}</span>
        <BadgePrioridade prioridade={p.prioridade} />
      </div>
      <h2>{p.titulo}</h2>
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
          {transicoesProblema(p.status).map((para) => (
            <button key={para} className={para === 'resolvido' || para === 'fechado' ? 'botao-primario' : 'botao-secundario'} onClick={() => avancar(para)}>
              {para === 'fechado' ? 'Fechar problema' : ROTULO_STATUS_PROBLEMA[para]}
            </button>
          ))}
        </div>
      )}
      {(p.status === 'resolvido' || p.status === 'fechado') && (
        <p className="texto-suave">Ao resolver/fechar, os chamados ligados ainda ativos são resolvidos com a solução registrada.</p>
      )}
    </li>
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
  const ativos = chamados.filter((c) => c.status === 'aberto' || c.status === 'em_atendimento');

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

function AbaMudancas({ mudancas, problemas, chamados, tecnicos, usuarioNome, podeGerenciar, onSalvarMudancas, onAbrirChamado }: Props) {
  const [criando, setCriando] = useState(false);
  function atualizar(m: Mudanca, detalhe: string) {
    onSalvarMudancas(mudancas.map((x) => (x.id === m.id ? m : x)), detalhe);
  }
  return (
    <>
      {podeGerenciar && (
        <div className="cabecalho-acoes" style={{ marginBottom: 16 }}>
          <button className="botao-primario" onClick={() => setCriando(true)}>
            <Plus size={16} className="icone" aria-hidden="true" /> Nova mudança
          </button>
        </div>
      )}
      {mudancas.length === 0 ? (
        <EstadoVazio icone={GitBranch} titulo="Nenhuma mudança registrada" texto="Troca de equipamento, atualização de sistema, mudança de rede: registre antes, com risco, janela e plano de retorno." />
      ) : (
        <ul className="grade-itil">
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
          onFechar={() => setCriando(false)}
          onSalvar={(dados) => {
            const nova = novaMudanca(dados, mudancas);
            onSalvarMudancas([nova, ...mudancas], `criou a mudança ${nova.codigo}`);
            setCriando(false);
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
    <li className="painel cartao-itil">
      <div className="itil-topo">
        <span className="itil-codigo">{m.codigo}</span>
        <span className={`badge badge-mudanca-${m.status}`}>{ROTULO_STATUS_MUDANCA[m.status]}</span>
      </div>
      <h2>{m.titulo}</h2>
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
          <textarea maxLength={60000} value={resultado} onChange={(e) => setResultado(e.target.value)} placeholder="O que aconteceu? A rede voltou? Precisou do plano de retorno?" />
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
    </li>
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
    ...chamados.filter((c) => c.status === 'aberto' || c.status === 'em_atendimento').map((c) => ({ codigo: c.codigo, rotulo: `${c.codigo} · ${c.titulo}` })),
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
          <textarea maxLength={60000} value={planoRetorno} onChange={(e) => setPlanoRetorno(e.target.value)} placeholder="Ex.: manter o equipamento antigo configurado ao lado e religar os cabos" />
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
