import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Building2,
  Boxes,
  Clock3,
  LayoutGrid,
  Mail,
  MessageSquare,
  MessageSquareText,
  Pause,
  Pencil,
  Send,
  Sparkles,
  UserPlus,
  Workflow,
} from 'lucide-react';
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
  slaPausado,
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
import { assumirChamado, atribuirChamado, exigeConfirmacao, podeAssumir, rotuloTransicao } from '../lib/fluxo';
import {
  Avatar,
  BadgePrioridade,
  BadgeSla,
  BadgeStatus,
  ConfirmarModal,
  EstadoVazio,
  Estrelas,
  GaleriaAnexos,
  RotuloCategoria,
  SeletorImagens,
} from '../componentes';
import { ICONE_STATUS } from '../icones';
import { formatarData } from '../lib/util';
import { chamadosParecidos, resumirChamado, sugerirResposta } from '../lib/assistente';
import { EXPLICACAO_STATUS_SIMPLES, ROTULO_STATUS_SIMPLES } from '../lib/papeis';
import { descreverAcoes, substituirVariaveis, type Macro } from '../lib/macros';
import { montarEmailSaida } from '../lib/email';
import { ROTULO_SENTIMENTO, ROTULO_URGENCIA, triar } from '../lib/triagem';
import { ROTULO_GARANTIA, estadoGarantia, type Ativo } from '../lib/ativos';
import { rotuloRetomada } from '../lib/expediente';

/** Descrição sem as linhas do formulário (elas aparecem estruturadas ao lado). */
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

export function DetalheChamado({
  chamado,
  usuario,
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
}: {
  chamado: Chamado;
  usuario: Usuario;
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
  onComentar: (texto: string, anexos: Anexo[], canal?: 'portal' | 'email') => Promise<boolean>;
  onAvaliar: (nota: number) => void;
  onEnviarAnexo: (arquivo: File) => Promise<Anexo>;
  onAplicarMacro?: (macro: Macro, enviarTexto: boolean) => Promise<string>;
  onIrParaAtivos?: () => void;
  /** 5.0: painéis de aprovação, equipe e tempo (no topo da coluna lateral). */
  paineisExtras?: ReactNode;
  /** 5.0: status que a aprovação pendente/recusada não deixa aplicar. */
  statusBloqueados?: Status[];
  motivoBloqueio?: string | null;
  /** 5.0: aviso logo abaixo do cabeçalho (ex.: aprovação, para o solicitante). */
  faixaExtra?: ReactNode;
}) {
  // Rascunho do comentário preservado por chamado (trocar de tela não apaga).
  const chaveRascunho = `helpdesk-pro-rascunho-comentario-${chamado.id}`;
  const [comentario, setComentario] = useState(() => {
    try { return sessionStorage.getItem(chaveRascunho) ?? ''; } catch { return ''; }
  });
  useEffect(() => {
    try {
      if (comentario) sessionStorage.setItem(chaveRascunho, comentario);
      else sessionStorage.removeItem(chaveRascunho);
    } catch { /* ignora */ }
  }, [comentario, chaveRascunho]);
  const [resolverAberto, setResolverAberto] = useState(false);
  const [solucao, setSolucao] = useState('');
  const [confirmarAssumir, setConfirmarAssumir] = useState(false);
  const [notaPendente, setNotaPendente] = useState<number | null>(null);
  const [motivoNota, setMotivoNota] = useState('');
  const [mostrarComentarios, setMostrarComentarios] = useState(50);
  const [mostrarHistorico, setMostrarHistorico] = useState(50);
  const [anexos, setAnexos] = useState<Anexo[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [confirmarFechar, setConfirmarFechar] = useState(false);
  const [confirmarRascunho, setConfirmarRascunho] = useState(false);
  const [comoEmail, setComoEmail] = useState(chamado.origem === 'email');
  const [aplicandoMacro, setAplicandoMacro] = useState<string | null>(null);

  const encerrado = chamado.status === 'resolvido' || chamado.status === 'fechado';
  const estado = estadoSla(chamado, agora);
  const progresso = progressoSla(chamado, agora);
  const pct = Math.min(100, Math.round(progresso * 100));
  const politica = politicaSlaAtual();
  const pausado = slaPausado(chamado, agora);
  const primeira = situacaoPrimeiraResposta(chamado, agora);
  const ativo = ativos.find((a) => a.id === chamado.ativoId) ?? null;
  const triagem = useMemo(
    () =>
      chamado.triagem
        ? { ...chamado.triagem, calculadaAgora: false }
        : { ...triar({ titulo: chamado.titulo, descricao: chamado.descricao }), calculadaAgora: true },
    [chamado.triagem, chamado.titulo, chamado.descricao],
  );
  const emailSaida = podeGerenciar && comoEmail ? montarEmailSaida(chamado, comentario || '…', usuario.nome) : null;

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
      atribuirChamado(chamado, nome || null),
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

  const sugestao = podeGerenciar
    ? sugerirResposta(chamado, artigos, chamadosTodos.length ? chamadosTodos : [chamado], usuario.nome)
    : null;
  const resumo = podeGerenciar ? resumirChamado(chamado, agora) : null;
  const parecidos = podeGerenciar ? chamadosParecidos(chamado, chamadosTodos, 3) : [];

  function usarRascunho() {
    if (!sugestao) return;
    if (comentario.trim() && !confirmarRascunho) {
      setConfirmarRascunho(true);
      return;
    }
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
      ok = await onComentar(texto, anexos, podeGerenciar && comoEmail ? 'email' : 'portal');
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

  const prazoTexto = (d: Date) =>
    d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  return (
    <>
      <button className="link-voltar" onClick={onVoltar} title="Voltar (Esc)">
        <ArrowLeft size={16} className="icone" />
        {rotuloVoltar}
      </button>
      <header className="cabecalho">
        <div>
          <p className="codigo-grande">{chamado.codigo}</p>
          <h1>{chamado.titulo}</h1>
          <p className="texto-suave autor-chamado">
            <Avatar nome={chamado.solicitante} tamanho="p" />
            Aberto por {chamado.solicitante} · {chamado.departamento} · {formatarData(chamado.criadoEm)}
          </p>
          {(chamado.origem === 'email' || chamado.servicoNome || empresaNome) && (
            <p className="origem-chamado">
              {chamado.origem === 'email' && (
                <span className="selo-origem">
                  <Mail size={14} aria-hidden="true" /> Veio por e-mail{chamado.emailRemetente ? ` · ${chamado.emailRemetente}` : ''}
                </span>
              )}
              {empresaNome && (
                <span className="selo-origem selo-empresa">
                  <Building2 size={14} aria-hidden="true" /> {empresaNome}
                </span>
              )}
              {chamado.servicoNome && (
                <span className="selo-origem">
                  <LayoutGrid size={14} aria-hidden="true" /> Catálogo · {chamado.servicoNome}
                </span>
              )}
            </p>
          )}
        </div>
        {podeGerenciar && (
          <div className="acoes-status">
            {podeAssumir(chamado, usuario) && (
              <button
                className="botao-secundario"
                onClick={assumir}
              >
                <UserPlus size={16} className="icone" />
                Assumir
              </button>
            )}
            {TRANSICOES[chamado.status].filter((para) => !statusBloqueados.includes(para)).map((para) => {
              const Ic = ICONE_STATUS[para];
              return (
                <button
                  key={para}
                  className={para === 'resolvido' ? 'botao-primario' : 'botao-secundario'}
                  onClick={() => mudarStatus(para)}
                >
                  <Ic size={16} className="icone" />
                  {rotuloTransicao(chamado.status, para)}
                </button>
              );
            })}
            {motivoBloqueio && (
              <p className="bloqueio-aprovacao" role="note">
                {motivoBloqueio}
              </p>
            )}
          </div>
        )}
      </header>

      {!podeGerenciar && !somenteLeitura && (
        <p className="sol-status-faixa" role="status">
          <strong>{ROTULO_STATUS_SIMPLES[chamado.status]}.</strong>{' '}
          {EXPLICACAO_STATUS_SIMPLES[chamado.status]}
        </p>
      )}
      {somenteLeitura && (
        <p className="sol-status-faixa" role="status">
          <strong>Somente leitura.</strong> Seu cargo acompanha este chamado sem alterar status,
          comentar ou avaliar.
        </p>
      )}
      {faixaExtra}

      <div className="grade-detalhe">
        <div className="coluna">
          <section className="painel">
            <h2>Descrição</h2>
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
            {chamado.anexos && chamado.anexos.length > 0 && (
              <>
                <h3 className="subtitulo">Anexos</h3>
                <GaleriaAnexos anexos={chamado.anexos} />
              </>
            )}
          </section>

          <section className="painel">
            <h2>Comentários</h2>
            {chamado.comentarios.length === 0 ? (
              <EstadoVazio
                compacto
                icone={MessageSquare}
                titulo="Nenhum comentário ainda"
                texto="Use o campo abaixo para registrar o andamento ou tirar uma dúvida."
              />
            ) : (
              <ul className="comentarios">
                {chamado.comentarios.slice(-mostrarComentarios).map((cm) => (
                  <li key={cm.id} className={cm.papel === 'tecnico' ? 'de-tecnico' : ''}>
                    <Avatar nome={cm.autor} />
                    <div>
                      <strong>{cm.autor}</strong>
                      <small className="texto-suave">
                        {' '}
                        · {cm.papel === 'tecnico' ? 'Técnico' : 'Solicitante'} · {formatarData(cm.criadoEm)}
                      </small>
                      {cm.canal === 'email' && (
                        <span className="selo-canal">
                          <Mail size={12} aria-hidden="true" /> e-mail
                        </span>
                      )}
                      {cm.automatico && (
                        <span className="selo-canal selo-auto">
                          <Workflow size={12} aria-hidden="true" /> automático
                        </span>
                      )}
                      <p>{cm.texto}</p>
                      <GaleriaAnexos anexos={cm.anexos} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {chamado.comentarios.length > mostrarComentarios && (
              <button type="button" className="botao-secundario botao-pequeno" onClick={() => setMostrarComentarios((n) => n + 100)}>
                Mostrar comentários anteriores ({chamado.comentarios.length - mostrarComentarios} ocultos)
              </button>
            )}
            {podeGerenciar && macros.length > 0 && (
              <div className="macros-rapidas" role="group" aria-label="Macros">
                <span className="macros-rapidas-rotulo">
                  <MessageSquareText size={15} aria-hidden="true" /> Macros
                </span>
                <ul>
                  {macros.map((m) => {
                    const acoes = descreverAcoes(m.acoes);
                    return (
                      <li key={m.id} className="macro-chip">
                        <button
                          type="button"
                          className="macro-chip-aplicar"
                          disabled={aplicandoMacro !== null}
                          onClick={() => void macroEmUmClique(m)}
                          title={`Aplicar em 1 clique${acoes.length ? ` — ${acoes.join(' · ')}` : ''}${m.texto ? ' — e enviar o texto' : ''}`}
                        >
                          {aplicandoMacro === m.id ? 'Aplicando…' : m.nome}
                        </button>
                        {m.texto && (
                          <button
                            type="button"
                            className="macro-chip-editar"
                            aria-label={`Revisar o texto da macro ${m.nome} antes de enviar`}
                            title="Aplicar as ações e revisar o texto antes de enviar"
                            onClick={() => void macroParaEditar(m)}
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {sugestao && (
              <div className="sugestao-resposta">
                <BookOpen size={16} className="icone" aria-hidden="true" />
                <div>
                  <p>
                    Sugestão de resposta pronta para revisar (confiança {sugestao.confianca === 'media' ? 'média' : sugestao.confianca}).
                    Fontes:
                  </p>
                  <ul className="fontes-sugestao">
                    {sugestao.fontes.map((f) => (
                      <li key={f.rotulo}>{f.rotulo}</li>
                    ))}
                  </ul>
                </div>
                <button type="button" className="botao-secundario" onClick={usarRascunho}>
                  <Sparkles size={15} className="icone" />
                  {confirmarRascunho ? 'Substituir o texto atual?' : 'Sugerir resposta'}
                </button>
              </div>
            )}
            {!somenteLeitura && encerrado && !podeGerenciar ? (
              <div className="reabrir-chamado">
                <p className="texto-suave">
                  Este chamado está {ROTULO_STATUS_SIMPLES[chamado.status].toLowerCase()}. Comentar aqui não reabre o
                  atendimento — se o problema voltou, reabra para a equipe ser acionada.
                </p>
                <button
                  type="button"
                  className="botao-primario"
                  onClick={() => aplicarStatus(chamado.status === 'fechado' ? 'aberto' : 'em_atendimento')}
                >
                  O problema voltou? Reabrir este chamado
                </button>
              </div>
            ) : !somenteLeitura && (
            <form onSubmit={enviarComentario} className="form-comentario">
              <textarea maxLength={20000}
                rows={3}
                aria-label="Escrever comentário"
                placeholder={`Responder como ${usuario.nome}…`}
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
              />
              <SeletorImagens anexos={anexos} onChange={setAnexos} enviar={onEnviarAnexo} />
              {podeGerenciar && (
                <label className="check check-email">
                  <input type="checkbox" checked={comoEmail} onChange={(e) => setComoEmail(e.target.checked)} />
                  Enviar também como e-mail para {chamado.emailRemetente || chamado.solicitante}
                </label>
              )}
              {emailSaida && (
                <figure className="previa-email" aria-label="Prévia do e-mail de saída">
                  <figcaption>
                    <Mail size={14} aria-hidden="true" /> Prévia do e-mail de saída
                    <span className="selo-simulado">simulado</span>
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
                    Na demonstração nada é enviado: a resposta fica na conversa e o envio é registrado no histórico.
                  </p>
                </figure>
              )}
              <button type="submit" className="botao-primario" disabled={!comentario.trim() || enviando}>
                {comoEmail && podeGerenciar ? <Mail size={16} className="icone" /> : <Send size={16} className="icone" />}
                {enviando ? 'Enviando…' : comoEmail && podeGerenciar ? 'Responder por e-mail' : 'Enviar comentário'}
              </button>
            </form>
            )}
          </section>
        </div>

        <div className="coluna">
          {paineisExtras}
          <section className="painel">
            <h2>Detalhes</h2>
            <dl className="detalhes">
              <div>
                <dt>Status</dt>
                <dd>
                  <BadgeStatus status={chamado.status} />
                </dd>
              </div>
              <div>
                <dt>Prioridade</dt>
                <dd>
                  {podeGerenciar ? (
                    <select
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
                    <BadgePrioridade prioridade={chamado.prioridade} />
                  )}
                </dd>
              </div>
              <div>
                <dt>Categoria</dt>
                <dd>
                  {podeGerenciar ? (
                    <select aria-label="Categoria" value={chamado.categoria} onChange={(e) => mudarCategoria(e.target.value as Categoria)}>
                      {CATEGORIAS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <RotuloCategoria categoria={chamado.categoria} />
                  )}
                </dd>
              </div>
              <div>
                <dt>{podeGerenciar ? 'SLA de resolução' : 'Prazo de atendimento'}</dt>
                <dd>
                  {podeGerenciar && <BadgeSla chamado={chamado} agora={agora} />}
                  {pausado && (
                    <span className="selo-pausa">
                      <Pause size={12} aria-hidden="true" /> relógio pausado
                    </span>
                  )}
                  <small className="texto-suave bloco">
                    {tempoRestanteSla(chamado, agora)}
                    {podeGerenciar
                      ? ` · prazo de ${horasSla(chamado)}h${politica.modo === 'comercial' ? ' úteis' : ''}${chamado.slaHoras ? ' (SLA do serviço)' : ''}`
                      : ''}
                  </small>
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
                  <small className="texto-suave bloco">
                    {podeGerenciar ? `${Math.round(progresso * 100)}% do prazo consumido · ` : ''}
                    {encerrado ? 'Prazo era até ' : 'Vence em '} {prazoTexto(prazoSla(chamado))}
                  </small>
                </dd>
              </div>
              {podeGerenciar && (
                <div>
                  <dt>Primeira resposta</dt>
                  <dd>
                    <span className={`badge primeira-${primeira.estado}`}>{ROTULO_PRIMEIRA_RESPOSTA[primeira.estado]}</span>
                    {primeira.pausado && primeira.retomaEm && (
                      <span className="selo-pausa" title="Fora do expediente o relógio não corre">
                        <Pause size={12} aria-hidden="true" /> pausado até {rotuloRetomada(primeira.retomaEm, agora)}
                      </span>
                    )}
                    <small className="texto-suave bloco">
                      <Clock3 size={12} className="icone" aria-hidden="true" /> Meta de {formatarDuracao(primeira.metaHoras)} úteis ·{' '}
                      {primeira.respondidoEm
                        ? `respondido em ${formatarDuracao(Math.max(primeira.horasUteis, 1 / 60))} úteis`
                        : encerrado
                          ? 'encerrado sem comentário do técnico'
                          : `prazo ${prazoTexto(primeira.prazo)}`}
                    </small>
                  </dd>
                </div>
              )}
              <div>
                <dt>Técnico responsável</dt>
                <dd>
                  {podeGerenciar ? (
                    <select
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
                  ) : chamado.tecnico ? (
                    <span className="pessoa">
                      <Avatar nome={chamado.tecnico} tamanho="p" />
                      {chamado.tecnico}
                    </span>
                  ) : (
                    <span className="texto-suave">Não atribuído</span>
                  )}
                </dd>
              </div>
              {(podeGerenciar || ativo) && (
                <div>
                  <dt>Equipamento</dt>
                  <dd>
                    {podeGerenciar ? (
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
                    ) : null}
                    {ativo && (
                      <small className="texto-suave bloco">
                        <Boxes size={12} className="icone" aria-hidden="true" /> {ativo.patrimonio} · {ativo.tipo} ·{' '}
                        {ROTULO_GARANTIA[estadoGarantia(ativo, agora)]}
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
                  </dd>
                </div>
              )}
              <div>
                <dt>Última atualização</dt>
                <dd>{formatarData(chamado.atualizadoEm)}</dd>
              </div>
            </dl>
          </section>

          {podeGerenciar && resumo && (
            <section className="painel painel-assistente" aria-labelledby="titulo-assistente">
              <h2 id="titulo-assistente">
                <Sparkles size={16} className="icone" aria-hidden="true" /> Resumo automático
              </h2>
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
                    {parecidos.map(({ chamado: outro, similaridade, solucao }) => (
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
                        {solucao && <small className="texto-suave">Solução: {solucao}</small>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {podeGerenciar && (
            <section className="painel painel-triagem" aria-labelledby="titulo-triagem">
              <h2 id="titulo-triagem">
                <Sparkles size={16} className="icone" aria-hidden="true" /> Triagem automática
              </h2>
              <p className="texto-suave">
                {triagem.calculadaAgora
                  ? 'Calculada agora pelo texto (chamado anterior à triagem).'
                  : 'Sugerida na abertura, por palavras do texto — sem IA externa.'}
              </p>
              <div className="triagem-selos">
                <span className={`badge ${triagem.categoria === chamado.categoria ? 'status-resolvido' : 'status-aberto'}`}>
                  {triagem.categoria}
                </span>
                <span className={`badge prioridade-${triagem.prioridade}`}>{ROTULO_PRIORIDADE[triagem.prioridade]}</span>
                <span className={`badge sentimento-${triagem.sentimento}`}>{ROTULO_SENTIMENTO[triagem.sentimento]}</span>
                <span className={`badge urgencia-${triagem.urgencia}`}>{ROTULO_URGENCIA[triagem.urgencia]}</span>
              </div>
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
            </section>
          )}

          {encerrado && (
            <section className="painel" aria-labelledby="titulo-satisfacao">
              <h2 id="titulo-satisfacao">Satisfação com o atendimento</h2>
              {chamado.satisfacao ? (
                <div className="avaliacao">
                  <Estrelas nota={chamado.satisfacao} />
                  <p>
                    <strong>{chamado.satisfacao} de 5</strong> · {ROTULO_NOTA[chamado.satisfacao]}
                  </p>
                </div>
              ) : podeAvaliar(chamado, usuario.nome) ? (
                <div className="avaliacao">
                  <p className="texto-suave">Como foi o atendimento deste chamado?</p>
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
                          onClick={() => {
                            const nota = notaPendente;
                            const motivo = motivoNota.trim();
                            setNotaPendente(null);
                            setMotivoNota('');
                            if (motivo) void onComentar(`Avaliação ${nota} de 5 — o que faltou: ${motivo}`, [], 'portal');
                            onAvaliar(nota);
                          }}
                        >
                          Enviar avaliação
                        </button>
                      </div>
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
                </div>
              ) : (
                <p className="texto-suave">Aguardando a avaliação de {chamado.solicitante}.</p>
              )}
            </section>
          )}

          <section className="painel">
            <h2>Histórico</h2>
            <ul className="historico">
              {[...chamado.historico].reverse().slice(0, mostrarHistorico).map((ev) => (
                <li key={ev.id}>
                  <span className="ponto" />
                  <div>
                    <p>{ev.descricao.replace(/\s*\[regra:[^\]]+\]/g, '')}</p>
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
          </section>
        </div>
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
    </>
  );
}
