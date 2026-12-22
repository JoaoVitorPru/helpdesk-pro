import { useState } from 'react';
import { ArrowLeft, BookOpen, MessageSquare, Send, Sparkles, UserPlus } from 'lucide-react';
import {
  ROTULO_NOTA,
  ROTULO_STATUS,
  SLA_HORAS,
  TRANSICOES,
  aplicarTransicao,
  estadoSla,
  podeAvaliar,
  prazoSla,
  progressoSla,
  sugerirArtigos,
  tempoRestanteSla,
  type Anexo,
  type Artigo,
  type Chamado,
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
import { montarRascunhoResposta } from '../lib/completude';
import { EXPLICACAO_STATUS_SIMPLES, ROTULO_STATUS_SIMPLES } from '../lib/papeis';

export function DetalheChamado({
  chamado,
  usuario,
  agora,
  tecnicos,
  artigos,
  podeGerenciar,
  rotuloVoltar = 'Voltar para chamados',
  onVoltar,
  onAtualizar,
  onComentar,
  onAvaliar,
  onEnviarAnexo,
}: {
  chamado: Chamado;
  usuario: Usuario;
  agora: Date;
  tecnicos: Tecnico[];
  artigos: Artigo[];
  podeGerenciar: boolean;
  rotuloVoltar?: string;
  onVoltar: () => void;
  onAtualizar: (novo: Chamado, mensagem: string) => void;
  onComentar: (texto: string, anexos: Anexo[]) => Promise<boolean>;
  onAvaliar: (nota: number) => void;
  onEnviarAnexo: (arquivo: File) => Promise<Anexo>;
}) {
  const [comentario, setComentario] = useState('');
  const [anexos, setAnexos] = useState<Anexo[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [confirmarFechar, setConfirmarFechar] = useState(false);
  const [confirmarRascunho, setConfirmarRascunho] = useState(false);

  const encerrado = chamado.status === 'resolvido' || chamado.status === 'fechado';
  const estado = estadoSla(chamado, agora);
  const progresso = progressoSla(chamado, agora);
  const pct = Math.min(100, Math.round(progresso * 100));

  function aplicarStatus(para: Status) {
    onAtualizar(aplicarTransicao(chamado, para), `Status alterado para ${ROTULO_STATUS[para]}.`);
  }

  function mudarStatus(para: Status) {
    if (exigeConfirmacao(para)) setConfirmarFechar(true);
    else aplicarStatus(para);
  }

  function atribuir(nome: string) {
    onAtualizar(
      atribuirChamado(chamado, nome || null),
      nome ? `Chamado atribuído para ${nome}.` : 'Atribuição removida.',
    );
  }

  const artigoSugerido = podeGerenciar
    ? sugerirArtigos(artigos, { titulo: chamado.titulo, descricao: chamado.descricao, categoria: chamado.categoria }, 1)[0]
    : undefined;

  function usarRascunho() {
    if (!artigoSugerido) return;
    if (comentario.trim() && !confirmarRascunho) {
      setConfirmarRascunho(true);
      return;
    }
    setComentario(montarRascunhoResposta(chamado, artigoSugerido, usuario.nome));
    setConfirmarRascunho(false);
  }

  async function enviarComentario(e: React.FormEvent) {
    e.preventDefault();
    const texto = comentario.trim();
    if (!texto || enviando) return;
    setEnviando(true);
    const ok = await onComentar(texto, anexos);
    setEnviando(false);
    if (ok) {
      setComentario('');
      setAnexos([]);
    }
  }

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
        </div>
        {podeGerenciar && (
          <div className="acoes-status">
            {podeAssumir(chamado, usuario) && (
              <button
                className="botao-secundario"
                onClick={() => onAtualizar(assumirChamado(chamado, usuario), 'Chamado atribuído a você.')}
              >
                <UserPlus size={16} className="icone" />
                Assumir
              </button>
            )}
            {TRANSICOES[chamado.status].map((para) => {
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
          </div>
        )}
      </header>

      {!podeGerenciar && (
        <p className="sol-status-faixa" role="status">
          <strong>{ROTULO_STATUS_SIMPLES[chamado.status]}.</strong>{' '}
          {EXPLICACAO_STATUS_SIMPLES[chamado.status]}
        </p>
      )}

      <div className="grade-detalhe">
        <div className="coluna">
          <section className="painel">
            <h2>Descrição</h2>
            <p className="descricao">{chamado.descricao}</p>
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
                {chamado.comentarios.map((cm) => (
                  <li key={cm.id} className={cm.papel === 'tecnico' ? 'de-tecnico' : ''}>
                    <Avatar nome={cm.autor} />
                    <div>
                      <strong>{cm.autor}</strong>
                      <small className="texto-suave">
                        {' '}
                        · {cm.papel === 'tecnico' ? 'Técnico' : 'Solicitante'} · {formatarData(cm.criadoEm)}
                      </small>
                      <p>{cm.texto}</p>
                      <GaleriaAnexos anexos={cm.anexos} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {artigoSugerido && (
              <div className="sugestao-resposta">
                <BookOpen size={16} className="icone" aria-hidden="true" />
                <p>
                  A base de conhecimento tem um artigo relacionado: <strong>{artigoSugerido.titulo}</strong>
                </p>
                <button type="button" className="botao-secundario" onClick={usarRascunho}>
                  <Sparkles size={15} className="icone" />
                  {confirmarRascunho ? 'Substituir o texto atual?' : 'Sugerir resposta'}
                </button>
              </div>
            )}
            <form onSubmit={enviarComentario} className="form-comentario">
              <textarea
                rows={3}
                aria-label="Escrever comentário"
                placeholder={`Responder como ${usuario.nome}…`}
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
              />
              <SeletorImagens anexos={anexos} onChange={setAnexos} enviar={onEnviarAnexo} />
              <button type="submit" className="botao-primario" disabled={!comentario.trim() || enviando}>
                <Send size={16} className="icone" />
                {enviando ? 'Enviando…' : 'Enviar comentário'}
              </button>
            </form>
          </section>
        </div>

        <div className="coluna">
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
                  <BadgePrioridade prioridade={chamado.prioridade} />
                </dd>
              </div>
              <div>
                <dt>Categoria</dt>
                <dd>
                  <RotuloCategoria categoria={chamado.categoria} />
                </dd>
              </div>
              <div>
                <dt>{podeGerenciar ? 'SLA' : 'Prazo de atendimento'}</dt>
                <dd>
                  {podeGerenciar && <BadgeSla chamado={chamado} agora={agora} />}
                  <small className="texto-suave bloco">
                    {tempoRestanteSla(chamado, agora)}
                    {podeGerenciar ? ` · prazo de ${SLA_HORAS[chamado.prioridade]}h` : ''}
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
                    {encerrado ? 'Prazo era até ' : 'Vence em '}{' '}
                    {prazoSla(chamado).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </small>
                </dd>
              </div>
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
              <div>
                <dt>Última atualização</dt>
                <dd>{formatarData(chamado.atualizadoEm)}</dd>
              </div>
            </dl>
          </section>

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
                  <Estrelas nota={null} onAvaliar={onAvaliar} />
                </div>
              ) : (
                <p className="texto-suave">Aguardando a avaliação de {chamado.solicitante}.</p>
              )}
            </section>
          )}

          <section className="painel">
            <h2>Histórico</h2>
            <ul className="historico">
              {[...chamado.historico].reverse().map((ev) => (
                <li key={ev.id}>
                  <span className="ponto" />
                  <div>
                    <p>{ev.descricao}</p>
                    <small className="texto-suave">{formatarData(ev.criadoEm)}</small>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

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
