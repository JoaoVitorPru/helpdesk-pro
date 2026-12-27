import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ChevronDown, Mail, MessageSquareText, Pause, Send, Sparkles, UserPlus } from 'lucide-react';
import {
  CATEGORIAS,
  PRIORIDADES,
  ROTULO_NOTA,
  ROTULO_PRIORIDADE,
  ROTULO_PRIMEIRA_RESPOSTA,
  ROTULO_STATUS,
  TRANSICOES,
  aplicarTransicao,
  estadoSla,
  formatarDuracao,
  horasSla,
  podeAvaliar,
  politicaSlaAtual,
  prazoSla,
  progressoSla,
  situacaoPrimeiraResposta,
  tempoRestanteSla,
  type Anexo,
  type Artigo,
  type Categoria,
  type Chamado,
  type Prioridade,
  type Status,
  type Usuario,
} from '../lib/domain';
import type { Tecnico } from '../lib/repositorio';
import { chaveRascunho, gravarRascunho, lerRascunho } from '../lib/rascunho';
import { assumirChamado, atribuirChamado, exigeConfirmacao, podeAssumir, rotuloTransicao } from '../lib/fluxo';
import {
  Avatar,
  ConfirmarModal,
  Estrelas,
  GaleriaAnexos,
  MarcadorStatus,
  SecaoRecolhivel,
  SeletorImagens,
  TextoSla,
} from '../componentes';
import { formatarData, pilhaEsc } from '../lib/util';
import { chamadosParecidos, resumirChamado, sugerirResposta } from '../lib/assistente';
import { mascararTexto } from '../lib/onda5';
import { EXPLICACAO_STATUS_SIMPLES, ROTULO_STATUS_SIMPLES, traduzirHistoricoSolicitante } from '../lib/papeis';
import { descreverAcoes, substituirVariaveis, type Macro } from '../lib/macros';
import { montarEmailSaida } from '../lib/email';
import { ROTULO_SENTIMENTO, ROTULO_URGENCIA, triar } from '../lib/triagem';
import { ROTULO_GARANTIA, estadoGarantia, type Ativo } from '../lib/ativos';
import { rotuloRetomada } from '../lib/expediente';
import { comentariosVisiveis } from '../lib/fila';
import type { Contrato } from '../lib/contratos';
import type { AtribuicaoEquipe, Equipe } from '../lib/equipes';
import { situacaoOla, type ConfigOnda2 } from '../lib/onda2';
import { LinhaOla, PainelTagsCampos, PainelTimelineSolicitante } from './Onda2';
import {
  METODO_AUTOQA,
  METODO_RASCUNHO,
  ROTULO_AUTOQA,
  autoQa,
  type AvaliacaoExtra,
} from '../lib/onda3';

/** Descrição sem as linhas do formulário (elas aparecem estruturadas logo abaixo). */
function descricaoSemFormulario(c: Chamado): string {
  if (!c.camposServico?.length) return c.descricao;
  return c.descricao
    .split('\n')
    .filter((l) => !l.startsWith('• ') && !l.startsWith('Pedido pelo catálogo de serviços'))
    .join('\n')
    .trim();
}

function comEvento(c: Chamado, descricao: string, sufixo: string): Chamado {
  const agora = new Date();
  const iso = agora.toISOString();
  return {
    ...c,
    atualizadoEm: iso,
    historico: [...c.historico, { id: `ev-${agora.getTime()}-${c.historico.length}-${sufixo}`, descricao, criadoEm: iso }],
  };
}

const prazoTexto = (d: Date) =>
  d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/**
 * "Usar macro" dentro do campo de resposta: botão que abre a lista de macros.
 * Clicar no nome aplica em 1 clique (ações + texto enviado); "Revisar" aplica
 * as ações e põe o texto no campo para editar antes de enviar.
 * Esc fecha pela pilha global (não volta para a lista de chamados).
 */
function MenuMacros({
  macros,
  aplicando,
  onAplicar,
  onRevisar,
}: {
  macros: Macro[];
  aplicando: string | null;
  onAplicar: (m: Macro) => void;
  onRevisar: (m: Macro) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!aberto) return;
    raiz.current?.querySelector<HTMLElement>('.macro-aplicar:not(:disabled)')?.focus();
    const fechar = () => {
      setAberto(false);
      botao.current?.focus();
    };
    pilhaEsc.push(fechar);
    const aoClicarFora = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('mousedown', aoClicarFora);
    return () => {
      const i = pilhaEsc.lastIndexOf(fechar);
      if (i >= 0) pilhaEsc.splice(i, 1);
      document.removeEventListener('mousedown', aoClicarFora);
    };
  }, [aberto]);

  function escolher(acao: () => void) {
    setAberto(false);
    botao.current?.focus();
    acao();
  }

  return (
    <div className="menu-macros" ref={raiz}>
      <button
        ref={botao}
        type="button"
        className="botao-secundario botao-pequeno"
        aria-expanded={aberto}
        aria-controls={aberto ? `${id}-lista` : undefined}
        disabled={aplicando !== null}
        onClick={() => setAberto((a) => !a)}
      >
        <MessageSquareText size={15} className="icone" aria-hidden="true" />
        {aplicando !== null ? 'Aplicando macro…' : 'Usar macro'}
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {/* Só montada aberta: texto escondido não concorre com o resto da tela (busca, leitor de tela). */}
      {aberto && (
      <div id={`${id}-lista`} className="menu-macros-popover" role="group" aria-label="Macros">
        <ul>
          {macros.map((m, i) => {
            const acoes = descreverAcoes(m.acoes);
            const idDescricao = `${id}-macro-${i}`;
            return (
              <li key={m.id}>
                <button
                  type="button"
                  className="macro-aplicar"
                  disabled={aplicando !== null}
                  aria-describedby={idDescricao}
                  onClick={() => escolher(() => onAplicar(m))}
                >
                  {m.nome}
                </button>
                {m.texto && (
                  <button
                    type="button"
                    className="macro-revisar link-acao"
                    aria-label={`Revisar o texto da macro ${m.nome} antes de enviar`}
                    onClick={() => escolher(() => onRevisar(m))}
                  >
                    Revisar
                  </button>
                )}
                <small id={idDescricao} className="macro-efeito">
                  {[...acoes, m.texto ? 'envia o texto' : ''].filter(Boolean).join(' · ') || 'sem ações'}
                </small>
              </li>
            );
          })}
        </ul>
      </div>
      )}
    </div>
  );
}

/** Linha da lateral: rótulo curto e valor. */
function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <dt>{rotulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function DetalheChamado({
  chamado,
  usuario,
  donoRascunho,
  agora,
  tecnicos,
  artigos,
  macros = [],
  ativos = [],
  chamadosTodos = [],
  empresaNome,
  onAbrirChamado,
  podeGerenciar,
  somenteLeitura = false,
  rotuloVoltar = 'Voltar para chamados',
  onVoltar,
  onAtualizar,
  onComentar,
  onAvaliar,
  onEnviarAnexo,
  onAplicarMacro,
  onIrParaAtivos,
  paineisExtras,
  statusBloqueados = [],
  motivoBloqueio = null,
  faixaExtra,
  onRespondendoChange,
  contratos = [],
  equipes = [],
  atribuicoes = [],
  configOnda2,
  avaliacaoExtra = null,
  onAvaliarExtra,
  podeCriarRascunho = false,
  onCriarRascunhoArtigo,
  assistenteLigado = true,
  empresasSemAssistente = [],
  onUsarAssistente,
}: {
  chamado: Chamado;
  usuario: Usuario;
  /** Escopo + pessoa (lib/rascunho): o comentário em rascunho é só de quem escreveu. */
  donoRascunho: string;
  agora: Date;
  tecnicos: Tecnico[];
  artigos: Artigo[];
  macros?: Macro[];
  ativos?: Ativo[];
  /** Todos os chamados visíveis, para o assistente achar casos parecidos. */
  chamadosTodos?: Chamado[];
  /** Nome da empresa dona do chamado (multi-empresa). */
  empresaNome?: string;
  onAbrirChamado?: (id: string) => void;
  podeGerenciar: boolean;
  /** 7.0: cargo somente-leitura (auditor): vê tudo, não comenta nem avalia. */
  somenteLeitura?: boolean;
  rotuloVoltar?: string;
  onVoltar: () => void;
  onAtualizar: (novo: Chamado, mensagem: string) => void;
  onComentar: (texto: string, anexos: Anexo[], canal?: 'portal' | 'email', interna?: boolean) => Promise<boolean>;
  /** Presença: avisa a outra aba/perfil que você está escrevendo (collision). */
  onRespondendoChange?: (respondendo: boolean) => void;
  /** true = avaliação gravada (só então nota e motivo saem da tela). */
  onAvaliar: (nota: number) => Promise<boolean>;
  onEnviarAnexo: (arquivo: File) => Promise<Anexo>;
  onAplicarMacro?: (macro: Macro, enviarTexto: boolean) => Promise<string>;
  onIrParaAtivos?: () => void;
  /** 5.0: painéis de aprovação, equipe e tempo (seções recolhíveis da lateral). */
  paineisExtras?: ReactNode;
  /** 5.0: status que a aprovação pendente/recusada não deixa aplicar. */
  statusBloqueados?: Status[];
  motivoBloqueio?: string | null;
  /** 5.0: aviso logo abaixo do cabeçalho (ex.: aprovação, para o solicitante). */
  faixaExtra?: ReactNode;
  /** 8.2: contratos/equipes/config para timeline 360º, OLA, tags e campos. */
  contratos?: Contrato[];
  equipes?: Equipe[];
  atribuicoes?: AtribuicaoEquipe[];
  configOnda2?: ConfigOnda2;
  /** 8.3: NPS/CES já respondidos neste chamado (null = ainda não). */
  avaliacaoExtra?: AvaliacaoExtra | null;
  onAvaliarExtra?: (nps: number | null, ces: number | null, comentario: string) => void;
  /** 8.5: assistente local ligado para a empresa deste chamado (governança). */
  assistenteLigado?: boolean;
  /** Empresas que desligaram o assistente: dado delas não alimenta parecidos/sugestão. */
  empresasSemAssistente?: string[];
  /** 8.5: registra o uso do assistente na auditoria (uma vez por tipo). */
  onUsarAssistente?: (oQue: string) => void;
  /** 8.3: permissão conhecimento.gerenciar para gerar rascunho de artigo. */
  podeCriarRascunho?: boolean;
  onCriarRascunhoArtigo?: () => void;
}) {
  // Rascunho do comentário por pessoa e por chamado (trocar de tela não apaga;
  // outra pessoa na mesma aba não vê).
  const chaveComentario = chaveRascunho(donoRascunho, 'comentario', chamado.id);
  const [comentario, setComentario] = useState(() => lerRascunho<string>(chaveComentario) ?? '');
  useEffect(() => {
    gravarRascunho(chaveComentario, comentario || null);
  }, [comentario, chaveComentario]);
  const [resolverAberto, setResolverAberto] = useState(false);
  const [solucao, setSolucao] = useState('');
  const [confirmarAssumir, setConfirmarAssumir] = useState(false);
  const [notaPendente, setNotaPendente] = useState<number | null>(null);
  const [motivoNota, setMotivoNota] = useState('');
  const [avaliando, setAvaliando] = useState(false);
  const [erroAvaliacao, setErroAvaliacao] = useState(false);
  const [mostrarComentarios, setMostrarComentarios] = useState(50);
  const [mostrarHistorico, setMostrarHistorico] = useState(50);
  const [anexos, setAnexos] = useState<Anexo[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [confirmarFechar, setConfirmarFechar] = useState(false);
  const [confirmarRascunho, setConfirmarRascunho] = useState(false);
  const [comoEmail, setComoEmail] = useState(chamado.origem === 'email');
  const [aplicandoMacro, setAplicandoMacro] = useState<string | null>(null);
  const [notaInterna, setNotaInterna] = useState(false);
  const [npsPendente, setNpsPendente] = useState<number | null>(null);
  const [cesPendente, setCesPendente] = useState<number | null>(null);
  const [comentarioAvaliacao, setComentarioAvaliacao] = useState('');
  // Conversa que ESTE papel pode ler: nota interna nunca aparece ao solicitante.
  const conversa = comentariosVisiveis(chamado.comentarios, usuario.papel);
  useEffect(() => {
    onRespondendoChange?.(comentario.trim().length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comentario]);

  /** Visão de quem trabalha o chamado (técnico ou auditor), com a lateral. */
  const visaoTecnica = podeGerenciar || somenteLeitura;
  const encerrado = chamado.status === 'resolvido' || chamado.status === 'fechado';
  const estado = estadoSla(chamado, agora);
  const progresso = progressoSla(chamado, agora);
  const pct = Math.min(100, Math.round(progresso * 100));
  const politica = politicaSlaAtual();
  const primeira = situacaoPrimeiraResposta(chamado, agora);
  const ativo = ativos.find((a) => a.id === chamado.ativoId) ?? null;
  const ola = configOnda2 ? situacaoOla(chamado, equipes, atribuicoes, configOnda2, agora) : null;
  const triagem = useMemo(
    () =>
      chamado.triagem
        ? { ...chamado.triagem, calculadaAgora: false }
        : { ...triar({ titulo: chamado.titulo, descricao: chamado.descricao }), calculadaAgora: true },
    [chamado.triagem, chamado.titulo, chamado.descricao],
  );
  const emailSaida = podeGerenciar && comoEmail && !notaInterna ? montarEmailSaida(chamado, comentario || '…', usuario.nome) : null;
  const avaliarAqui = encerrado && !somenteLeitura && !chamado.satisfacao && podeAvaliar(chamado, usuario.nome);

  function aplicarStatus(para: Status) {
    // Iniciar atendimento atribui a quem iniciou (sem técnico, assume junto).
    const base = para === 'em_atendimento' && chamado.status === 'aberto' && !chamado.tecnico
      ? assumirChamado(chamado, usuario)
      : chamado;
    onAtualizar(aplicarTransicao(base, para), `${chamado.codigo}: status alterado para ${ROTULO_STATUS[para]}.`);
  }

  function mudarStatus(para: Status) {
    if (para === 'resolvido') {
      setSolucao(comentario.trim());
      setResolverAberto(true);
    } else if (exigeConfirmacao(para)) setConfirmarFechar(true);
    else aplicarStatus(para);
  }

  async function confirmarResolver() {
    const texto = solucao.trim();
    if (texto.length < 5 || enviando) return;
    setEnviando(true);
    let ok = false;
    try {
      ok = await onComentar(`Solução: ${texto}`, [], 'portal');
    } catch { ok = false; } finally { setEnviando(false); }
    if (!ok) return;
    setResolverAberto(false);
    if (comentario.trim() === texto) setComentario('');
    aplicarStatus('resolvido');
  }

  function assumir() {
    if (chamado.tecnico && chamado.tecnico !== usuario.nome) setConfirmarAssumir(true);
    else onAtualizar(assumirChamado(chamado, usuario), 'Chamado atribuído a você.');
  }

  function atribuir(nome: string) {
    onAtualizar(
      atribuirChamado(chamado, nome || null, new Date(), tecnicos.find((t) => t.nome === nome)?.id ?? null),
      nome ? `Chamado atribuído para ${nome}.` : 'Atribuição removida.',
    );
  }

  function mudarPrioridade(p: Prioridade) {
    if (p === chamado.prioridade) return;
    onAtualizar(
      comEvento({ ...chamado, prioridade: p }, `Prioridade alterada de ${ROTULO_PRIORIDADE[chamado.prioridade]} para ${ROTULO_PRIORIDADE[p]}`, 'pri'),
      `Prioridade alterada para ${ROTULO_PRIORIDADE[p]}.`,
    );
  }

  function mudarCategoria(c: Categoria) {
    if (c === chamado.categoria) return;
    onAtualizar(
      comEvento({ ...chamado, categoria: c }, `Categoria alterada de ${chamado.categoria} para ${c}`, 'cat'),
      `Categoria alterada para ${c}.`,
    );
  }

  function vincularAtivo(id: string) {
    const novo = ativos.find((a) => a.id === id) ?? null;
    if ((novo?.id ?? null) === (chamado.ativoId ?? null)) return;
    onAtualizar(
      comEvento(
        { ...chamado, ativoId: novo?.id ?? null },
        novo ? `Equipamento vinculado: ${novo.patrimonio} (${novo.modelo})` : 'Equipamento desvinculado',
        'atv',
      ),
      novo ? `Equipamento ${novo.patrimonio} vinculado.` : 'Equipamento desvinculado.',
    );
  }

  const sugestaoBruta = podeGerenciar && assistenteLigado
    ? sugerirResposta(chamado, artigos, chamadosTodos.length ? chamadosTodos : [chamado], usuario.nome, { empresasSemAssistente })
    : null;
  // Governança (onda 5): CPF/e-mail/telefone do texto não reaparecem na
  // sugestão, no resumo nem nos casos parecidos — mascarado na exibição.
  const sugestao = sugestaoBruta ? { ...sugestaoBruta, texto: mascararTexto(sugestaoBruta.texto) } : null;
  const resumoBruto = podeGerenciar && assistenteLigado ? resumirChamado(chamado, agora) : null;
  const resumo = resumoBruto
    ? {
        ...resumoBruto,
        pontosChave: resumoBruto.pontosChave.map(mascararTexto),
        tentativas: resumoBruto.tentativas.map(mascararTexto),
        proximoPasso: mascararTexto(resumoBruto.proximoPasso),
      }
    : null;
  const parecidos = podeGerenciar && assistenteLigado ? chamadosParecidos(chamado, chamadosTodos, 3, { empresasSemAssistente }) : [];
  useEffect(() => {
    if (resumo) onUsarAssistente?.('resumo automático exibido (dados pessoais mascarados)');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chamado.id, assistenteLigado]);

  function usarRascunho() {
    if (!sugestao) return;
    if (comentario.trim() && !confirmarRascunho) {
      setConfirmarRascunho(true);
      return;
    }
    onUsarAssistente?.('rascunho de resposta do assistente usado (dados pessoais mascarados)');
    setComentario(sugestao.texto);
    setConfirmarRascunho(false);
  }

  async function macroEmUmClique(macro: Macro) {
    if (!onAplicarMacro || aplicandoMacro) return;
    setAplicandoMacro(macro.id);
    try {
      await onAplicarMacro(macro, true);
    } finally {
      setAplicandoMacro(null);
    }
  }

  async function macroParaEditar(macro: Macro) {
    if (!onAplicarMacro) return;
    // Ações valem na hora; o texto vai para o campo para revisar antes de enviar.
    try {
      const texto = await onAplicarMacro(macro, false);
      setComentario(texto || substituirVariaveis(macro.texto, chamado, usuario.nome));
    } catch {
      setComentario(substituirVariaveis(macro.texto, chamado, usuario.nome));
    }
  }

  async function enviarComentario(e: React.FormEvent) {
    e.preventDefault();
    const texto = comentario.trim();
    if (!texto || enviando) return;
    setEnviando(true);
    let ok = false;
    try {
      ok = await onComentar(texto, anexos, podeGerenciar && comoEmail && !notaInterna ? 'email' : 'portal', podeGerenciar && notaInterna);
    } catch {
      ok = false;
    } finally {
      setEnviando(false);
    }
    if (ok) {
      setComentario('');
      setAnexos([]);
    }
  }

  // ------------------------------------------------------------------
  // Blocos
  // ------------------------------------------------------------------

  const blocoAvaliacao = avaliarAqui && (
    <section className="detalhe-avaliar" aria-labelledby="titulo-satisfacao">
      <h2 id="titulo-satisfacao">Como foi o atendimento?</h2>
      <Estrelas nota={notaPendente} onAvaliar={setNotaPendente} />
      {notaPendente !== null && (
        <>
          <p>
            Você escolheu <strong>{notaPendente} de 5</strong> · {ROTULO_NOTA[notaPendente]}. Confirme para
            registrar (depois não dá para mudar).
          </p>
          {notaPendente <= 3 && (
            <label>
              O que faltou? (opcional — vira comentário para a equipe)
              <textarea maxLength={2000} rows={2} value={motivoNota} onChange={(e) => setMotivoNota(e.target.value)} />
            </label>
          )}
          <div className="acoes-form">
            <button type="button" className="botao-secundario" onClick={() => setNotaPendente(null)}>
              Mudar nota
            </button>
            <button
              type="button"
              className="botao-primario"
              disabled={avaliando}
              aria-describedby={erroAvaliacao ? 'erro-avaliacao' : undefined}
              onClick={async () => {
                const nota = notaPendente;
                const motivo = motivoNota.trim();
                setAvaliando(true);
                setErroAvaliacao(false);
                let ok = false;
                try {
                  ok = await onAvaliar(nota);
                } catch {
                  ok = false;
                } finally {
                  setAvaliando(false);
                }
                // Falhou: nota e motivo ficam na tela para tentar de novo.
                if (!ok) {
                  setErroAvaliacao(true);
                  return;
                }
                setNotaPendente(null);
                setMotivoNota('');
                // Motivo vira comentário só depois da nota gravada (sem comentário órfão).
                if (motivo) void onComentar(`Avaliação ${nota} de 5 — o que faltou: ${motivo}`, [], 'portal');
              }}
            >
              {avaliando ? 'Enviando…' : 'Enviar avaliação'}
            </button>
          </div>
          {erroAvaliacao && !avaliando && (
            <p className="erro" role="alert" id="erro-avaliacao">
              Não deu para registrar sua avaliação agora. Sua nota continua aqui: tente de novo em instantes.
            </p>
          )}
          {notaPendente <= 3 && (
            <button
              type="button"
              className="link-inline"
              onClick={() => aplicarStatus(chamado.status === 'fechado' ? 'aberto' : 'em_atendimento')}
            >
              O problema continua? Reabrir o chamado em vez de avaliar agora
            </button>
          )}
        </>
      )}
    </section>
  );

  const mostrarNpsCes =
    encerrado && !visaoTecnica && !somenteLeitura && !avaliacaoExtra && podeAvaliar(chamado, usuario.nome) && onAvaliarExtra;
  const blocoNpsCes = mostrarNpsCes && (
    <section className="detalhe-avaliar" aria-labelledby="titulo-nps-ces">
      <h2 id="titulo-nps-ces">Mais duas perguntas rápidas</h2>
      <fieldset className="nps-ces-grupo">
        <legend>Você recomendaria nosso suporte para um colega? (0 = de jeito nenhum, 10 = com certeza)</legend>
        <div className="nps-escala" role="group" aria-label="Nota de recomendação de 0 a 10">
          {Array.from({ length: 11 }, (_, n) => (
            <button
              key={n}
              type="button"
              className={npsPendente === n ? 'nps-nota ativa' : 'nps-nota'}
              aria-pressed={npsPendente === n}
              onClick={() => setNpsPendente(n)}
            >
              {n}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="nps-ces-grupo">
        <legend>Foi fácil resolver isso com a gente?</legend>
        <div className="nps-escala" role="group" aria-label="Esforço de 1 a 5">
          {['Muito difícil', 'Difícil', 'Normal', 'Fácil', 'Muito fácil'].map((rotulo, i) => (
            <button
              key={rotulo}
              type="button"
              className={cesPendente === i + 1 ? 'ces-nota ativa' : 'ces-nota'}
              aria-pressed={cesPendente === i + 1}
              onClick={() => setCesPendente(i + 1)}
            >
              {rotulo}
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        Quer contar mais alguma coisa? (opcional)
        <textarea maxLength={2000} rows={2} value={comentarioAvaliacao} onChange={(e) => setComentarioAvaliacao(e.target.value)} />
      </label>
      <div className="acoes-form">
        <button
          type="button"
          className="botao-primario"
          disabled={npsPendente === null && cesPendente === null}
          onClick={() => onAvaliarExtra?.(npsPendente, cesPendente, comentarioAvaliacao.trim())}
        >
          Enviar respostas
        </button>
      </div>
    </section>
  );

  const avaliacaoRegistrada = encerrado && chamado.satisfacao ? (
    <span className="avaliacao-linha">
      <Estrelas nota={chamado.satisfacao} />
      <span>
        <strong>{chamado.satisfacao} de 5</strong> · {ROTULO_NOTA[chamado.satisfacao]}
      </span>
    </span>
  ) : null;

  const campoResposta = somenteLeitura ? null : encerrado && !podeGerenciar ? (
    <div className="reabrir-chamado">
      <p className="texto-suave">
        Este chamado está {ROTULO_STATUS_SIMPLES[chamado.status].toLowerCase()}. Comentar aqui não reabre o
        atendimento — se o problema voltou, reabra para a equipe ser acionada.
      </p>
      <button
        type="button"
        className="botao-secundario"
        onClick={() => aplicarStatus(chamado.status === 'fechado' ? 'aberto' : 'em_atendimento')}
      >
        O problema voltou? Reabrir este chamado
      </button>
    </div>
  ) : (
    <form onSubmit={enviarComentario} className={`resposta${notaInterna && podeGerenciar ? ' resposta-interna' : ''}`} aria-label="Responder">
      {podeGerenciar && (
        <div className="resposta-tipo" role="group" aria-label="Tipo de mensagem">
          <button type="button" className={!notaInterna ? 'ativo' : ''} aria-pressed={!notaInterna} onClick={() => setNotaInterna(false)}>
            Resposta ao solicitante
          </button>
          <button type="button" className={notaInterna ? 'ativo' : ''} aria-pressed={notaInterna} onClick={() => setNotaInterna(true)}>
            Nota interna
          </button>
          {notaInterna && <span className="texto-suave">Só a equipe vê. Use @Nome para chamar um colega.</span>}
        </div>
      )}
      <textarea
        maxLength={20000}
        rows={4}
        aria-label={notaInterna && podeGerenciar ? 'Escrever nota interna' : 'Escrever comentário'}
        placeholder={notaInterna && podeGerenciar ? 'Nota para a equipe… (@Nome menciona um colega)' : `Responder como ${usuario.nome}…`}
        value={comentario}
        onChange={(e) => setComentario(e.target.value)}
      />
      {notaInterna && podeGerenciar && tecnicos.length > 0 && (
        <p className="mencoes-rapidas">
          {tecnicos.filter((t) => t.nome !== usuario.nome).map((t) => (
            <button key={t.id} type="button" className="chip-mencao" onClick={() => setComentario((c) => `${c}${c && !c.endsWith(' ') ? ' ' : ''}@${t.nome} `)}>
              @{t.nome}
            </button>
          ))}
        </p>
      )}
      {sugestao && !notaInterna && (
        <p className="resposta-sugestao">
          <button type="button" className="link-acao" onClick={usarRascunho}>
            <Sparkles size={15} className="icone" aria-hidden="true" />
            {confirmarRascunho ? 'Substituir o texto atual?' : 'Sugerir resposta'}
          </button>
          <span className="texto-suave">
            Fontes: {sugestao.fontes.map((f) => f.rotulo).join(' · ')} · confiança{' '}
            {sugestao.confianca === 'media' ? 'média' : sugestao.confianca}
          </span>
        </p>
      )}
      {podeGerenciar && !notaInterna && (
        <label className="check check-email">
          <input type="checkbox" checked={comoEmail} onChange={(e) => setComoEmail(e.target.checked)} />
          Registrar como e-mail para {chamado.emailRemetente || chamado.solicitante} (simulado — nenhum e-mail sai ainda)
        </label>
      )}
      {emailSaida && (
        <figure className="previa-email" aria-label="Prévia do e-mail de saída">
          <figcaption>
            Prévia do e-mail (simulado) <span className="selo-simulado">nenhum e-mail sai ainda</span>
          </figcaption>
          <dl>
            <div>
              <dt>Para</dt>
              <dd>{emailSaida.para}</dd>
            </div>
            <div>
              <dt>Assunto</dt>
              <dd>{emailSaida.assunto}</dd>
            </div>
          </dl>
          <pre>{emailSaida.corpo}</pre>
          <p className="texto-suave previa-email-nota">
            Nada é enviado de verdade, nem na demonstração nem na conta real: a resposta fica na conversa e o registro simulado entra no histórico.
          </p>
        </figure>
      )}
      <div className="resposta-barra">
        <div className="resposta-ferramentas">
          {podeGerenciar && !notaInterna && macros.length > 0 && (
            <MenuMacros
              macros={macros}
              aplicando={aplicandoMacro}
              onAplicar={(m) => void macroEmUmClique(m)}
              onRevisar={(m) => void macroParaEditar(m)}
            />
          )}
          <SeletorImagens anexos={anexos} onChange={setAnexos} enviar={onEnviarAnexo} compacto />
        </div>
        <button type="submit" className="botao-primario" disabled={!comentario.trim() || enviando}>
          {comoEmail && podeGerenciar && !notaInterna ? <Mail size={16} className="icone" /> : <Send size={16} className="icone" />}
          {enviando ? 'Enviando…' : notaInterna && podeGerenciar ? 'Salvar nota interna' : comoEmail && podeGerenciar ? 'Responder e registrar e-mail simulado' : 'Enviar comentário'}
        </button>
      </div>
    </form>
  );

  const historico = (
    <>
      <ul className="historico">
        {[...chamado.historico].reverse().slice(0, mostrarHistorico).map((ev) => (
          <li key={ev.id}>
            <span className="ponto" />
            <div>
              <p>{visaoTecnica ? ev.descricao.replace(/\s*\[regra:[^\]]+\]/g, '') : traduzirHistoricoSolicitante(ev.descricao.replace(/\s*\[regra:[^\]]+\]/g, ''))}</p>
              <small className="texto-suave">{formatarData(ev.criadoEm)}</small>
            </div>
          </li>
        ))}
      </ul>
      {chamado.historico.length > mostrarHistorico && (
        <button type="button" className="botao-secundario botao-pequeno" onClick={() => setMostrarHistorico((n) => n + 100)}>
          Mostrar histórico anterior ({chamado.historico.length - mostrarHistorico} ocultos)
        </button>
      )}
    </>
  );

  // tempoRestanteSla já diz "Vence em 5 h"; aqui só a data, sem repetir o verbo.
  const textoPrazo = `${encerrado ? 'Prazo era até' : 'até'} ${prazoTexto(prazoSla(chamado))}`;

  // ------------------------------------------------------------------

  return (
    <div className={`detalhe ${visaoTecnica ? 'detalhe-tecnico' : 'detalhe-solicitante'}`}>
      <button className="link-voltar" onClick={onVoltar} title="Voltar (Esc)">
        <ArrowLeft size={16} className="icone" />
        {rotuloVoltar}
      </button>
      <header className="cabecalho detalhe-cabecalho">
        <div>
          <h1>{chamado.titulo}</h1>
          <p className="detalhe-meta">
            <span className="codigo">{chamado.codigo}</span>
            {visaoTecnica ? (
              <span>
                Aberto por {chamado.solicitante} · {chamado.departamento} · {formatarData(chamado.criadoEm)}
              </span>
            ) : (
              <span>Aberto em {formatarData(chamado.criadoEm)}</span>
            )}
            {chamado.origem === 'email' && (
              <span className="selo-origem">
                Quem pediu por e-mail{chamado.emailRemetente ? ` · ${chamado.emailRemetente}` : ''}
              </span>
            )}
            {chamado.origem !== 'email' && chamado.emailRemetente && (
              <span className="selo-origem">Quem pediu · {chamado.emailRemetente}</span>
            )}
            {chamado.servicoNome && <span className="selo-origem">Catálogo · {chamado.servicoNome}</span>}
          </p>
        </div>
        {podeGerenciar && (
          <div className="acoes-status" role="group" aria-label="Mudar status">
            {podeAssumir(chamado, usuario) && (
              <button className="botao-secundario" onClick={assumir}>
                <UserPlus size={16} className="icone" />
                Assumir
              </button>
            )}
            {TRANSICOES[chamado.status].filter((para) => !statusBloqueados.includes(para)).map((para) => (
              <button key={para} className="botao-secundario" onClick={() => mudarStatus(para)}>
                {rotuloTransicao(chamado.status, para)}
              </button>
            ))}
            {motivoBloqueio && (
              <p className="bloqueio-aprovacao" role="note">
                {motivoBloqueio}
              </p>
            )}
          </div>
        )}
      </header>

      {!visaoTecnica && (
        <p className="detalhe-faixa" role="status">
          <strong>{ROTULO_STATUS_SIMPLES[chamado.status]}.</strong> {EXPLICACAO_STATUS_SIMPLES[chamado.status]}
        </p>
      )}
      {visaoTecnica && chamado.status === 'aguardando_solicitante' && (
        <p className="detalhe-faixa" role="status">
          <strong>Aguardando o solicitante.</strong> O relógio do SLA está pausado; quando ele responder
          na conversa, o atendimento retoma sozinho.
        </p>
      )}
      {somenteLeitura && (
        <p className="detalhe-faixa" role="status">
          <strong>Somente leitura.</strong> Seu cargo acompanha este chamado sem alterar status, comentar ou avaliar.
        </p>
      )}
      {faixaExtra}

      <div className="detalhe-grade">
        <div className="detalhe-principal">
          <section className="detalhe-descricao" aria-labelledby="titulo-descricao">
            <h2 id="titulo-descricao">Descrição</h2>
            <p className="descricao">{descricaoSemFormulario(chamado)}</p>
            {chamado.camposServico && chamado.camposServico.length > 0 && (
              <div className="formulario-servico">
                <h3 className="subtitulo">Formulário — {chamado.servicoNome}</h3>
                <dl>
                  {chamado.camposServico.map((c) => (
                    <div key={c.rotulo}>
                      <dt>{c.rotulo}</dt>
                      <dd>{c.valor}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            <GaleriaAnexos anexos={chamado.anexos} />
          </section>

          <section className="detalhe-conversa" aria-labelledby="titulo-conversa">
            <h2 id="titulo-conversa">
              Conversa
              {conversa.length > 0 && <span className="contador-inline">{conversa.length}</span>}
            </h2>
            {conversa.length === 0 ? (
              <p className="texto-suave conversa-vazia">
                {visaoTecnica ? 'Ninguém respondeu ainda.' : 'Ainda não há mensagens. Se lembrar de algo, escreva abaixo.'}
              </p>
            ) : (
              <>
                {conversa.length > mostrarComentarios && (
                  <button type="button" className="link-acao" onClick={() => setMostrarComentarios((n) => n + 100)}>
                    Mostrar comentários anteriores ({conversa.length - mostrarComentarios} ocultos)
                  </button>
                )}
                <ul className="comentarios">
                  {conversa.slice(-mostrarComentarios).map((cm) => (
                    <li key={cm.id} className={`${cm.papel === 'tecnico' ? 'de-tecnico' : ''}${cm.interna ? ' nota-interna' : ''}`}>
                      <Avatar nome={cm.autor} />
                      <div>
                        <p className="comentario-autor">
                          <strong>{cm.autor}</strong>
                          <small className="texto-suave">
                            {cm.papel === 'tecnico' ? 'Técnico' : 'Solicitante'} · {formatarData(cm.criadoEm)}
                            {cm.canal === 'email' && ' · por e-mail'}
                            {cm.automatico && ' · automático'}
                            {cm.interna && ' · nota interna (só a equipe vê)'}
                          </small>
                        </p>
                        <p>{cm.texto}</p>
                        <GaleriaAnexos anexos={cm.anexos} />
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {blocoAvaliacao}
          {blocoNpsCes}
          {!visaoTecnica && avaliacaoExtra && (
            <div className="detalhe-avaliado">
              Obrigado pelas respostas
              {avaliacaoExtra.nps !== null ? ` · recomendação ${avaliacaoExtra.nps} de 10` : ''}
              {avaliacaoExtra.ces !== null ? ` · esforço ${avaliacaoExtra.ces} de 5` : ''}.
            </div>
          )}
          {!visaoTecnica && avaliacaoRegistrada && (
            <div className="detalhe-avaliado">Você avaliou o atendimento: {avaliacaoRegistrada}</div>
          )}
          {campoResposta}

          {!visaoTecnica && (
            <div className="detalhe-mais">
              <SecaoRecolhivel id="pedido-detalhes" titulo="Detalhes do pedido">
                <dl className="lista-dados">
                  <Linha rotulo="Número">{chamado.codigo}</Linha>
                  <Linha rotulo="Situação">{ROTULO_STATUS_SIMPLES[chamado.status]}</Linha>
                  <Linha rotulo="Prazo de atendimento">
                    {tempoRestanteSla(chamado, agora)}
                    <small className="texto-suave bloco">{textoPrazo}</small>
                  </Linha>
                  <Linha rotulo="Quem está cuidando">{chamado.tecnico ?? 'Ainda sem técnico'}</Linha>
                  <Linha rotulo="Assunto">{chamado.categoria}</Linha>
                  <Linha rotulo="Urgência">{ROTULO_PRIORIDADE[chamado.prioridade]}</Linha>
                  {ativo && (
                    <Linha rotulo="Equipamento">
                      {ativo.tipo} · {ativo.modelo} ({ativo.patrimonio})
                    </Linha>
                  )}
                  <Linha rotulo="Última atualização">{formatarData(chamado.atualizadoEm)}</Linha>
                </dl>
              </SecaoRecolhivel>
              {paineisExtras}
              <SecaoRecolhivel id="pedido-historico" titulo="O que já aconteceu">
                {historico}
              </SecaoRecolhivel>
            </div>
          )}
        </div>

        {visaoTecnica && (
          <aside className="detalhe-lateral" aria-label="Dados do chamado">
            <dl className="lista-dados">
              <Linha rotulo="Status">
                <MarcadorStatus status={chamado.status} />
              </Linha>
              <Linha rotulo="SLA">
                <TextoSla chamado={chamado} agora={agora} />
                <small className="texto-suave bloco">{textoPrazo}</small>
                {ola && <LinhaOla ola={ola} />}
              </Linha>
              <Linha rotulo="Responsável">
                {podeGerenciar ? (
                  <select
                    className="select-texto"
                    aria-label="Técnico responsável"
                    value={chamado.tecnico ?? ''}
                    onChange={(e) => atribuir(e.target.value)}
                  >
                    <option value="">Não atribuído</option>
                    {tecnicos.map((t) => (
                      <option key={t.id} value={t.nome}>
                        {t.nome}
                      </option>
                    ))}
                  </select>
                ) : (
                  (chamado.tecnico ?? <span className="texto-suave">Não atribuído</span>)
                )}
              </Linha>
              <Linha rotulo="Solicitante">{chamado.solicitante}</Linha>
              {empresaNome && (
                <Linha rotulo="Empresa">
                  <span className="selo-empresa">{empresaNome}</span>
                </Linha>
              )}
              <Linha rotulo="Prioridade">
                {podeGerenciar ? (
                  <select
                    className="select-texto"
                    aria-label="Prioridade"
                    value={chamado.prioridade}
                    onChange={(e) => mudarPrioridade(e.target.value as Prioridade)}
                  >
                    {PRIORIDADES.map((p) => (
                      <option key={p} value={p}>
                        {ROTULO_PRIORIDADE[p]}
                      </option>
                    ))}
                  </select>
                ) : (
                  ROTULO_PRIORIDADE[chamado.prioridade]
                )}
              </Linha>
              <Linha rotulo="Categoria">
                {podeGerenciar ? (
                  <select
                    className="select-texto"
                    aria-label="Categoria"
                    value={chamado.categoria}
                    onChange={(e) => mudarCategoria(e.target.value as Categoria)}
                  >
                    {CATEGORIAS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                ) : (
                  chamado.categoria
                )}
              </Linha>
              {encerrado && (
                <Linha rotulo="Avaliação">
                  {avaliacaoRegistrada ?? (
                    <span className="texto-suave">
                      {avaliarAqui ? 'Aguardando a sua nota' : `Aguardando a avaliação de ${chamado.solicitante}`}
                    </span>
                  )}
                </Linha>
              )}
            </dl>

            <div className="detalhe-mais">
              <PainelTimelineSolicitante
                chamado={chamado}
                todos={chamadosTodos}
                ativos={ativos}
                contratos={contratos}
                empresaNome={empresaNome}
                onAbrirChamado={onAbrirChamado}
              />
              {configOnda2 && (
                <PainelTagsCampos
                  chamado={chamado}
                  campos={configOnda2.camposPersonalizados}
                  podeGerenciar={podeGerenciar}
                  onAtualizar={onAtualizar}
                />
              )}
              {paineisExtras}

              {resumo && (
                <SecaoRecolhivel id="detalhe-resumo" titulo="Resumo automático" className="painel-assistente">
                  <p className="texto-suave assistente-metodo">{resumo.metodo}</p>
                  {resumo.pontosChave.length > 0 && (
                    <div className="assistente-bloco">
                      <h3>Pontos-chave</h3>
                      <ul>
                        {resumo.pontosChave.map((frase) => (
                          <li key={frase}>{frase}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {resumo.tentativas.length > 0 && (
                    <div className="assistente-bloco">
                      <h3>O que já foi tentado</h3>
                      <ul>
                        {resumo.tentativas.map((frase) => (
                          <li key={frase}>{frase}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="assistente-proximo">
                    <strong>Próximo passo sugerido</strong>
                    {resumo.proximoPasso}
                  </p>
                  {parecidos.length > 0 && (
                    <div className="assistente-bloco">
                      <h3>Casos parecidos já resolvidos</h3>
                      <ul className="parecidos-lista">
                        {parecidos.map(({ chamado: outro, similaridade, solucao: sol }) => (
                          <li key={outro.id}>
                            <span>
                              {onAbrirChamado ? (
                                <button type="button" className="link-inline" onClick={() => onAbrirChamado(outro.id)}>
                                  {outro.codigo} · {outro.titulo}
                                </button>
                              ) : (
                                <strong>
                                  {outro.codigo} · {outro.titulo}
                                </strong>
                              )}{' '}
                              <span className="similaridade">{Math.round(similaridade * 100)}% parecido</span>
                            </span>
                            {sol && <small className="texto-suave">Solução: {mascararTexto(sol)}</small>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </SecaoRecolhivel>
              )}

              {podeGerenciar && (
                <SecaoRecolhivel
                  id="detalhe-triagem"
                  titulo="Triagem automática"
                  className="painel-triagem"
                  resumo={
                    triagem.categoria !== chamado.categoria || triagem.prioridade !== chamado.prioridade
                      ? 'sugere outra classificação'
                      : undefined
                  }
                >
                  <p className="texto-suave">
                    {triagem.calculadaAgora
                      ? 'Calculada agora pelo texto (chamado anterior à triagem).'
                      : 'Sugerida na abertura, por palavras do texto — sem IA externa.'}
                  </p>
                  <dl className="lista-dados">
                    <Linha rotulo="Categoria">{triagem.categoria}</Linha>
                    <Linha rotulo="Prioridade">{ROTULO_PRIORIDADE[triagem.prioridade]}</Linha>
                    <Linha rotulo="Tom">{ROTULO_SENTIMENTO[triagem.sentimento]}</Linha>
                    <Linha rotulo="Urgência">{ROTULO_URGENCIA[triagem.urgencia]}</Linha>
                  </dl>
                  <ul className="triagem-motivos">
                    {triagem.motivos.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                  {(triagem.categoria !== chamado.categoria || triagem.prioridade !== chamado.prioridade) && (
                    <div className="triagem-acoes">
                      {triagem.categoria !== chamado.categoria && (
                        <button type="button" className="botao-secundario botao-pequeno" onClick={() => mudarCategoria(triagem.categoria)}>
                          Usar categoria {triagem.categoria}
                        </button>
                      )}
                      {triagem.prioridade !== chamado.prioridade && (
                        <button type="button" className="botao-secundario botao-pequeno" onClick={() => mudarPrioridade(triagem.prioridade)}>
                          Usar prioridade {ROTULO_PRIORIDADE[triagem.prioridade]}
                        </button>
                      )}
                    </div>
                  )}
                </SecaoRecolhivel>
              )}

              {visaoTecnica && (
                <SecaoRecolhivel
                  id="detalhe-autoqa"
                  titulo={ROTULO_AUTOQA}
                  resumo={`${autoQa(chamado).nota} de 100`}
                >
                  <p className="texto-suave">{METODO_AUTOQA}</p>
                  <ul className="autoqa-criterios">
                    {autoQa(chamado).criterios.map((c) => (
                      <li key={c.id}>
                        <strong>
                          {c.rotulo}
                          {c.maximo > 0 ? `: ${c.pontos} de ${c.maximo}` : ''}
                        </strong>
                        <small className="texto-suave bloco">{c.explicacao}</small>
                      </li>
                    ))}
                  </ul>
                  {avaliacaoExtra && (
                    <p className="texto-suave">
                      NPS/CES do solicitante: recomendação {avaliacaoExtra.nps ?? '—'} de 10 · esforço{' '}
                      {avaliacaoExtra.ces ?? '—'} de 5
                      {avaliacaoExtra.comentario ? ` · “${avaliacaoExtra.comentario}”` : ''} (sentimento do texto é
                      sinal inferido por palavras, não fato)
                    </p>
                  )}
                  {encerrado && podeCriarRascunho && onCriarRascunhoArtigo && (
                    <>
                      <p className="texto-suave">{METODO_RASCUNHO}</p>
                      <button type="button" className="botao-secundario" onClick={onCriarRascunhoArtigo}>
                        Criar rascunho de artigo desta solução
                      </button>
                    </>
                  )}
                </SecaoRecolhivel>
              )}

              <SecaoRecolhivel id="detalhe-detalhes" titulo="Detalhes" resumo={encerrado ? undefined : `${pct}% do prazo usado`}>
                <dl className="lista-dados">
                  <Linha rotulo="Prazo de resolução">
                    {horasSla(chamado)}h{politica.modo === 'comercial' ? ' úteis' : ''}
                    {chamado.slaHoras ? ' (SLA do serviço)' : ''}
                    <div
                      className={`sla-barra sla-barra-${estado}`}
                      role="progressbar"
                      aria-label="Prazo de SLA consumido"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                    >
                      <div style={{ width: `${pct}%` }} />
                    </div>
                    <small className="texto-suave bloco">{pct}% do prazo consumido</small>
                  </Linha>
                  <Linha rotulo="Primeira resposta">
                    <span className={`badge primeira-${primeira.estado}`}>{ROTULO_PRIMEIRA_RESPOSTA[primeira.estado]}</span>
                    {primeira.pausado && primeira.retomaEm && (
                      <span className="selo-pausa" title="Fora do expediente o relógio não corre">
                        <Pause size={12} aria-hidden="true" /> pausado até {rotuloRetomada(primeira.retomaEm, agora)}
                      </span>
                    )}
                    <small className="texto-suave bloco">
                      Meta de {formatarDuracao(primeira.metaHoras)} úteis ·{' '}
                      {primeira.respondidoEm
                        ? `respondido em ${formatarDuracao(Math.max(primeira.horasUteis, 1 / 60))} úteis`
                        : encerrado
                          ? 'encerrado sem comentário do técnico'
                          : `prazo ${prazoTexto(primeira.prazo)}`}
                    </small>
                  </Linha>
                  {(podeGerenciar || ativo) && (
                    <Linha rotulo="Equipamento">
                      {podeGerenciar && (
                        <select aria-label="Equipamento vinculado" value={chamado.ativoId ?? ''} onChange={(e) => vincularAtivo(e.target.value)}>
                          <option value="">Nenhum</option>
                          {ativos
                            .filter((a) => a.situacao !== 'baixado' || a.id === chamado.ativoId)
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.patrimonio} · {a.modelo} · {a.responsavel}
                              </option>
                            ))}
                        </select>
                      )}
                      {ativo && (
                        <small className="texto-suave bloco">
                          {ativo.patrimonio} · {ativo.tipo} · {ROTULO_GARANTIA[estadoGarantia(ativo, agora)]}
                          {podeGerenciar && onIrParaAtivos && (
                            <>
                              {' · '}
                              <button type="button" className="link-inline" onClick={onIrParaAtivos}>
                                ver ativos
                              </button>
                            </>
                          )}
                        </small>
                      )}
                    </Linha>
                  )}
                  <Linha rotulo="Departamento">{chamado.departamento}</Linha>
                  <Linha rotulo="Última atualização">{formatarData(chamado.atualizadoEm)}</Linha>
                </dl>
              </SecaoRecolhivel>

              <SecaoRecolhivel
                id="detalhe-historico"
                titulo="Histórico"
                resumo={`${chamado.historico.length} ${chamado.historico.length === 1 ? 'evento' : 'eventos'}`}
              >
                {historico}
              </SecaoRecolhivel>
            </div>
          </aside>
        )}
      </div>

      {resolverAberto && (
        <ConfirmarModal
          titulo="Resolver chamado"
          mensagem={
            <>
              <p>
                O que foi feito em <strong>{chamado.codigo}</strong>? A solução vai como comentário para{' '}
                {chamado.solicitante} e fica registrada para casos parecidos.
              </p>
              <label>
                Solução aplicada
                <textarea
                  maxLength={20000}
                  rows={4}
                  autoFocus
                  value={solucao}
                  onChange={(e) => setSolucao(e.target.value)}
                  placeholder="Ex.: reinstalei o driver da impressora e testei com o usuário."
                />
              </label>
              {solucao.trim().length > 0 && solucao.trim().length < 5 && (
                <p className="erro-campo" role="alert">Descreva a solução com pelo menos 5 caracteres.</p>
              )}
            </>
          }
          rotuloConfirmar={enviando ? 'Resolvendo…' : 'Registrar solução e resolver'}
          onCancelar={() => setResolverAberto(false)}
          onConfirmar={() => void confirmarResolver()}
        />
      )}
      {confirmarAssumir && (
        <ConfirmarModal
          titulo="Assumir chamado de outra pessoa?"
          mensagem={
            <p>
              <strong>{chamado.codigo}</strong> está com <strong>{chamado.tecnico}</strong>. Assumir mesmo assim?
              A troca fica registrada no histórico.
            </p>
          }
          rotuloConfirmar="Assumir mesmo assim"
          onCancelar={() => setConfirmarAssumir(false)}
          onConfirmar={() => {
            setConfirmarAssumir(false);
            onAtualizar(assumirChamado(chamado, usuario), 'Chamado atribuído a você.');
          }}
        />
      )}
      {confirmarFechar && (
        <ConfirmarModal
          titulo="Fechar chamado?"
          mensagem={
            <p>
              <strong>
                {chamado.codigo} · {chamado.titulo}
              </strong>{' '}
              será fechado e sai da fila ativa. Ele só volta se alguém reabrir.
            </p>
          }
          rotuloConfirmar="Fechar chamado"
          onCancelar={() => setConfirmarFechar(false)}
          onConfirmar={() => {
            setConfirmarFechar(false);
            aplicarStatus('fechado');
          }}
        />
      )}
    </div>
  );
}
