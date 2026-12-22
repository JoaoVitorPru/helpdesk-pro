import { useState } from 'react';
import {
  ROTULO_NOTA,
  SLA_HORAS,
  TRANSICOES,
  aplicarTransicao,
  estadoSla,
  podeAvaliar,
  prazoSla,
  progressoSla,
  tempoRestanteSla,
  type Anexo,
  type Chamado,
  type Status,
  type Usuario,
} from '../lib/domain';
import type { Tecnico } from '../lib/repositorio';
import { BadgePrioridade, BadgeSla, BadgeStatus, Estrelas, GaleriaAnexos, SeletorImagens } from '../componentes';
import { formatarData, iniciais } from '../lib/util';

export function DetalheChamado({
  chamado,
  usuario,
  agora,
  tecnicos,
  podeGerenciar,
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
  podeGerenciar: boolean;
  onVoltar: () => void;
  onAtualizar: (novo: Chamado, mensagem: string) => void;
  onComentar: (texto: string, anexos: Anexo[]) => Promise<boolean>;
  onAvaliar: (nota: number) => void;
  onEnviarAnexo: (arquivo: File) => Promise<Anexo>;
}) {
  const [comentario, setComentario] = useState('');
  const [anexos, setAnexos] = useState<Anexo[]>([]);
  const [enviando, setEnviando] = useState(false);

  const encerrado = chamado.status === 'resolvido' || chamado.status === 'fechado';
  const estado = estadoSla(chamado, agora);
  const progresso = progressoSla(chamado, agora);
  const pct = Math.min(100, Math.round(progresso * 100));

  function mudarStatus(para: Status) {
    onAtualizar(aplicarTransicao(chamado, para), `Status alterado para ${para.replace('_', ' ')}.`);
  }

  function atribuir(nome: string) {
    const iso = new Date().toISOString();
    onAtualizar(
      {
        ...chamado,
        tecnico: nome || null,
        atualizadoEm: iso,
        historico: [
          ...chamado.historico,
          {
            id: `ev-${Date.now()}`,
            descricao: nome ? `Atribuído para ${nome}` : 'Atribuição removida',
            criadoEm: iso,
          },
        ],
      },
      nome ? `Chamado atribuído para ${nome}.` : 'Atribuição removida.',
    );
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

  const rotuloAcao = (para: Status) =>
    para === 'em_atendimento' && chamado.status === 'aberto'
      ? 'Iniciar atendimento'
      : para === 'resolvido'
        ? 'Marcar como resolvido'
        : para === 'fechado'
          ? 'Fechar chamado'
          : para === 'aberto'
            ? chamado.status === 'fechado'
              ? 'Reabrir chamado'
              : 'Voltar para a fila'
            : 'Voltar para atendimento';

  return (
    <>
      <button className="link-voltar" onClick={onVoltar}>
        ← Voltar para chamados
      </button>
      <header className="cabecalho">
        <div>
          <p className="codigo-grande">{chamado.codigo}</p>
          <h1>{chamado.titulo}</h1>
          <p className="texto-suave">
            Aberto por {chamado.solicitante} · {chamado.departamento} · {formatarData(chamado.criadoEm)}
          </p>
        </div>
        {podeGerenciar && (
          <div className="acoes-status">
            {TRANSICOES[chamado.status].map((para) => (
              <button
                key={para}
                className={para === 'resolvido' ? 'botao-primario' : 'botao-secundario'}
                onClick={() => mudarStatus(para)}
              >
                {rotuloAcao(para)}
              </button>
            ))}
          </div>
        )}
      </header>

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
              <p className="texto-suave">Nenhum comentário ainda.</p>
            ) : (
              <ul className="comentarios">
                {chamado.comentarios.map((cm) => (
                  <li key={cm.id} className={cm.papel === 'tecnico' ? 'de-tecnico' : ''}>
                    <span className="avatar avatar-pequeno">{iniciais(cm.autor)}</span>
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
                <dd>{chamado.categoria}</dd>
              </div>
              <div>
                <dt>SLA</dt>
                <dd>
                  <BadgeSla chamado={chamado} agora={agora} />
                  <small className="texto-suave bloco">
                    {tempoRestanteSla(chamado, agora)} · prazo de {SLA_HORAS[chamado.prioridade]}h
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
                    {Math.round(progresso * 100)}% do prazo consumido · vence em{' '}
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
                  ) : (
                    (chamado.tecnico ?? <span className="texto-suave">Não atribuído</span>)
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
    </>
  );
}
