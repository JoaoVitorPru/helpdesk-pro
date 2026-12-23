import { useMemo, useState } from 'react';
import { Lock, Pencil, Plus, Sparkles, Trash, Workflow } from 'lucide-react';
import {
  CATEGORIAS,
  PRIORIDADES,
  ROTULO_PRIORIDADE,
  ROTULO_STATUS,
  STATUS_LIST,
  type Categoria,
  type Chamado,
  type Prioridade,
  type Status,
} from '../lib/domain';
import {
  ROTULO_GATILHO,
  descreverRegra,
  previaRegra,
  validarRegra,
  type AcaoRegra,
  type ExecucaoRegra,
  type GatilhoRegra,
  type Regra,
} from '../lib/regras';
import { aceitacaoTriagem, acuraciaFinal, medirAcuracia } from '../lib/triagem';
import { chamadosSeed } from '../lib/seed';
import type { Macro } from '../lib/macros';
import type { Tecnico } from '../lib/repositorio';
import type { Escopo } from '../lib/operacao';
import { ConfirmarModal, EstadoVazio, Modal } from '../componentes';
import { formatarData } from '../lib/util';

const pct = (n: number | null) => (n === null ? '—' : `${Math.round(n)}%`);

function novaAcao(tipo: AcaoRegra['tipo'], tecnicos: Tecnico[], macros: Macro[]): AcaoRegra {
  if (tipo === 'prioridade') return { tipo, valor: 'alta' };
  if (tipo === 'atribuir') return { tipo, tecnico: tecnicos[0]?.nome ?? '' };
  if (tipo === 'macro') return { tipo, macroId: macros[0]?.id ?? '' };
  return { tipo, mensagem: '' };
}

function EditorRegra({
  inicial,
  macros,
  tecnicos,
  onSalvar,
  onFechar,
}: {
  inicial: Regra;
  macros: Macro[];
  tecnicos: Tecnico[];
  onSalvar: (r: Regra) => void;
  onFechar: () => void;
}) {
  const [r, setR] = useState<Regra>(inicial);
  const [erro, setErro] = useState('');
  const setCond = (parcial: Partial<Regra['condicoes']>) => setR((x) => ({ ...x, condicoes: { ...x.condicoes, ...parcial } }));
  const setAcao = (i: number, a: AcaoRegra) => setR((x) => ({ ...x, acoes: x.acoes.map((y, j) => (j === i ? a : y)) }));

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    const problema = validarRegra(r, macros);
    if (problema) {
      setErro(problema);
      return;
    }
    onSalvar({ ...r, nome: r.nome.trim() });
  }

  return (
    <Modal titulo={inicial.nome ? `Editar “${inicial.nome}”` : 'Nova regra'} onFechar={onFechar} largo>
      <form className="form-config editor-regra" onSubmit={salvar}>
        <label>
          Nome da regra
          <input maxLength={200} value={r.nome} onChange={(e) => setR({ ...r, nome: e.target.value })} placeholder="Ex.: Rede da Expedição vai para o Rafael" />
        </label>
        <fieldset>
          <legend>Quando</legend>
          <div className="grade-form">
            <label>
              Gatilho
              <select value={r.gatilho} onChange={(e) => setR({ ...r, gatilho: e.target.value as GatilhoRegra, horas: e.target.value === 'sem_resposta' ? r.horas ?? 4 : undefined })}>
                {(Object.keys(ROTULO_GATILHO) as GatilhoRegra[]).map((g) => (
                  <option key={g} value={g}>
                    {ROTULO_GATILHO[g]}
                  </option>
                ))}
              </select>
            </label>
            {r.gatilho === 'sem_resposta' && (
              <label>
                Há quantas horas (corridas)
                <input type="number" min={1} max={720} value={r.horas ?? 4} onChange={(e) => setR({ ...r, horas: Number(e.target.value) })} />
              </label>
            )}
          </div>
        </fieldset>
        <fieldset>
          <legend>Se (deixe em branco para “qualquer”)</legend>
          <div className="grade-form">
            <label>
              Categoria
              <select value={r.condicoes.categoria ?? ''} onChange={(e) => setCond({ categoria: (e.target.value || null) as Categoria | null })}>
                <option value="">Qualquer</option>
                {CATEGORIAS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Prioridade
              <select value={r.condicoes.prioridade ?? ''} onChange={(e) => setCond({ prioridade: (e.target.value || null) as Prioridade | null })}>
                <option value="">Qualquer</option>
                {PRIORIDADES.map((p) => (
                  <option key={p} value={p}>
                    {ROTULO_PRIORIDADE[p]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select value={r.condicoes.status ?? ''} onChange={(e) => setCond({ status: (e.target.value || null) as Status | null })}>
                <option value="">Qualquer</option>
                {STATUS_LIST.map((s) => (
                  <option key={s} value={s}>
                    {ROTULO_STATUS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Texto contém
              <input maxLength={200} value={r.condicoes.palavra ?? ''} onChange={(e) => setCond({ palavra: e.target.value })} placeholder="ex.: servidor" />
            </label>
          </div>
        </fieldset>
        <fieldset>
          <legend>Então</legend>
          <ol className="acoes-regra">
            {r.acoes.map((a, i) => (
              <li key={i}>
                <select
                  aria-label={`Tipo da ação ${i + 1}`}
                  value={a.tipo}
                  onChange={(e) => setAcao(i, novaAcao(e.target.value as AcaoRegra['tipo'], tecnicos, macros))}
                >
                  <option value="prioridade">Mudar prioridade</option>
                  <option value="atribuir">Atribuir a</option>
                  <option value="macro">Aplicar macro</option>
                  <option value="notificar">Notificar a equipe</option>
                </select>
                {a.tipo === 'prioridade' && (
                  <select aria-label="Nova prioridade" value={a.valor} onChange={(e) => setAcao(i, { ...a, valor: e.target.value as Prioridade })}>
                    {PRIORIDADES.map((p) => (
                      <option key={p} value={p}>
                        {ROTULO_PRIORIDADE[p]}
                      </option>
                    ))}
                  </select>
                )}
                {a.tipo === 'atribuir' && (
                  <select aria-label="Técnico" value={a.tecnico} onChange={(e) => setAcao(i, { ...a, tecnico: e.target.value })}>
                    <option value="">Escolha…</option>
                    {tecnicos.map((t) => (
                      <option key={t.id} value={t.nome}>
                        {t.nome}
                      </option>
                    ))}
                  </select>
                )}
                {a.tipo === 'macro' && (
                  <select aria-label="Macro" value={a.macroId} onChange={(e) => setAcao(i, { ...a, macroId: e.target.value })}>
                    <option value="">Escolha…</option>
                    {macros.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nome}
                      </option>
                    ))}
                  </select>
                )}
                {a.tipo === 'notificar' && (
                  <input maxLength={200} aria-label="Mensagem da notificação" value={a.mensagem} onChange={(e) => setAcao(i, { ...a, mensagem: e.target.value })} placeholder="O que a equipe deve saber" />
                )}
                <button type="button" className="botao-icone-claro" aria-label={`Remover ação ${i + 1}`} onClick={() => setR((x) => ({ ...x, acoes: x.acoes.filter((_, j) => j !== i) }))}>
                  <Trash size={15} />
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className="botao-secundario botao-pequeno" onClick={() => setR((x) => ({ ...x, acoes: [...x.acoes, novaAcao('prioridade', tecnicos, macros)] }))}>
            <Plus size={14} className="icone" /> Adicionar ação
          </button>
        </fieldset>
        <p className="frase-regra">{descreverRegra(r, macros)}</p>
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
            Salvar regra
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PainelTriagem({ chamados }: { chamados: Chamado[] }) {
  const exemplo = useMemo(() => medirAcuracia(chamadosSeed()), []);
  const aceitacao = aceitacaoTriagem(chamados);
  const final = acuraciaFinal(chamados);
  return (
    <div className="painel-triagem-metricas">
      <p className="aviso-simulacao">
        A triagem é feita por <strong>regras de palavras</strong> (sem IA externa). Abaixo, a métrica honesta: comparamos o
        que ela sugere com a classificação que pessoas deram aos <strong>{exemplo.total} chamados de exemplo</strong>. As
        regras foram escritas para categorias de TI em geral, não para acertar esses chamados — e por isso erram alguns.
      </p>
      <dl className="faixa-sla-numeros">
        <div>
          <dt>Categoria certa</dt>
          <dd data-testid="acuracia-categoria">{pct(exemplo.categoria.percentual)}</dd>
          <small className="texto-suave">
            {exemplo.categoria.acertos} de {exemplo.total}
          </small>
        </div>
        <div>
          <dt>Prioridade exata</dt>
          <dd>{pct(exemplo.prioridade.percentual)}</dd>
          <small className="texto-suave">
            {exemplo.prioridade.acertos} de {exemplo.total}
          </small>
        </div>
        <div>
          <dt>Prioridade a 1 nível</dt>
          <dd>{pct(exemplo.prioridadeUmNivel.percentual)}</dd>
          <small className="texto-suave">ex.: sugeriu Alta, era Crítica</small>
        </div>
      </dl>
      <div className="grade-2">
        <section className="painel">
          <h2>Em uso{chamados.some((c) => c.triagem) ? '' : ' (ainda sem dados)'}</h2>
          <p className="texto-suave">Chamados abertos depois da triagem existir: quanto da sugestão foi mantido e quanto bate com a classificação final da equipe.</p>
          <dl className="detalhes detalhes-compactos">
            <div>
              <dt>Chamados com triagem</dt>
              <dd>{aceitacao.avaliados}</dd>
            </div>
            <div>
              <dt>Categoria mantida na abertura</dt>
              <dd>{pct(aceitacao.percentualCategoria)}</dd>
            </div>
            <div>
              <dt>Prioridade mantida na abertura</dt>
              <dd>{pct(aceitacao.percentualPrioridade)}</dd>
            </div>
            <div>
              <dt>Bate com a categoria final</dt>
              <dd>{pct(final.categoria)}</dd>
            </div>
          </dl>
        </section>
        <section className="painel">
          <h2>Onde ela errou nos exemplos</h2>
          <ul className="erros-triagem">
            {exemplo.erros.map((e) => (
              <li key={`${e.codigo}-${e.campo}`}>
                <span className="codigo">{e.codigo}</span> {e.campo}: era <strong>{e.esperado}</strong>, sugeriu {e.sugerido}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

/** Motor de regras (gatilhos, condições, ações), log de execuções e métrica da triagem. */
export function Automacao({
  regras,
  execucoes,
  macros,
  tecnicos,
  chamados,
  agora,
  modo,
  onAbrirChamado,
  onSalvar,
  onLimparLog,
}: {
  regras: Regra[];
  execucoes: ExecucaoRegra[];
  macros: Macro[];
  tecnicos: Tecnico[];
  chamados: Chamado[];
  agora: Date;
  modo: Escopo;
  onAbrirChamado: (id: string) => void;
  onSalvar: (lista: Regra[], detalhe: string) => void;
  onLimparLog: () => void;
}) {
  const [aba, setAba] = useState<'regras' | 'log' | 'triagem'>('regras');
  const [editando, setEditando] = useState<Regra | null>(null);
  const [excluindo, setExcluindo] = useState<Regra | null>(null);

  const nova = (): Regra => ({
    id: `rg-${Date.now().toString(36)}`,
    nome: '',
    ativa: true,
    gatilho: 'chamado_criado',
    condicoes: {},
    acoes: [novaAcao('prioridade', tecnicos, macros)],
  });

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Automação e triagem</h1>
          <p className="texto-suave">Regras do tipo “quando… se… então…” por evento ou por tempo, com registro de cada execução.</p>
        </div>
        {aba === 'regras' && (
          <div className="cabecalho-acoes">
            <button type="button" className="botao-primario" onClick={() => setEditando(nova())}>
              <Plus size={16} className="icone" /> Nova regra
            </button>
          </div>
        )}
      </header>

      <p className="aviso-simulacao">
        {modo === 'demo'
          ? 'Na demonstração, o motor roda no navegador simulando o servidor: eventos de qualquer perfil disparam regras; as por tempo rodam quando um técnico está conectado.'
          : 'Na conta real, as regras rodam na sessão de um técnico conectado (o RLS só deixa técnico alterar chamados). Para rodar 24/7, o mesmo motor (src/lib/regras.ts) pode ir para uma Edge Function acionada por Database Webhook.'}{' '}
        Regras não disparam outras regras — sem laço.
      </p>

      <div className="abas" role="group" aria-label="Automação">
        <button type="button" aria-pressed={aba === 'regras'} className={aba === 'regras' ? 'ativo' : ''} onClick={() => setAba('regras')}>
          Regras <span className="chip-contador">{regras.filter((r) => r.ativa).length}</span>
        </button>
        <button type="button" aria-pressed={aba === 'log'} className={aba === 'log' ? 'ativo' : ''} onClick={() => setAba('log')}>
          Log de execuções <span className="chip-contador">{execucoes.length}</span>
        </button>
        <button type="button" aria-pressed={aba === 'triagem'} className={aba === 'triagem' ? 'ativo' : ''} onClick={() => setAba('triagem')}>
          <Sparkles size={14} className="icone" /> Triagem
        </button>
      </div>

      {aba === 'regras' && (
        <ul className="lista-config">
          {regras.map((r) => {
            const alcance = r.sistema ? null : previaRegra(r, chamados, agora).length;
            return (
              <li key={r.id} className={`painel cartao-config${r.ativa ? '' : ' inativa'}`} data-testid="regra">
                <div className="cartao-config-topo">
                  <h2>
                    {r.sistema && <Lock size={14} className="icone" aria-label="Regra do sistema" />} {r.nome}
                  </h2>
                  <div className="cartao-config-acoes">
                    <label className="interruptor">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={r.ativa}
                        aria-label={`${r.ativa ? 'Desligar' : 'Ligar'} a regra ${r.nome}`}
                        onChange={() => onSalvar(regras.map((x) => (x.id === r.id ? { ...x, ativa: !x.ativa } : x)), `${r.ativa ? 'desligou' : 'ligou'} a regra “${r.nome}”`)}
                      />
                      <span aria-hidden="true" />
                    </label>
                    {!r.sistema && (
                      <>
                        <button type="button" className="botao-icone-claro" aria-label={`Editar ${r.nome}`} onClick={() => setEditando(r)}>
                          <Pencil size={16} />
                        </button>
                        <button type="button" className="botao-icone-claro" aria-label={`Excluir ${r.nome}`} onClick={() => setExcluindo(r)}>
                          <Trash size={16} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <p className="frase-regra">
                  {r.sistema
                    ? 'Alta ou crítica parada em Aberto depois de 25% do prazo de SLA: sobe para Crítica, registra no histórico e avisa a gestão. Uma vez por chamado.'
                    : descreverRegra(r, macros)}
                </p>
                {alcance !== null && (
                  <p className="texto-suave cartao-config-rodape">
                    {r.gatilho === 'sem_resposta'
                      ? `${alcance} ${alcance === 1 ? 'chamado está' : 'chamados estão'} nessa condição agora.`
                      : `${alcance} ${alcance === 1 ? 'chamado atual combina' : 'chamados atuais combinam'} com as condições.`}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {aba === 'log' && (
        <section className="painel sem-padding">
          {execucoes.length === 0 ? (
            <EstadoVazio icone={Workflow} titulo="Nenhuma execução ainda" texto="Abra um chamado de impressora ou espere uma regra por tempo para ver o registro aqui." />
          ) : (
            <>
              <div className="tabela-wrap">
                <table className="tabela tabela-log">
                  <thead>
                    <tr>
                      <th>Quando</th>
                      <th>Regra</th>
                      <th>Chamado</th>
                      <th>O que fez</th>
                    </tr>
                  </thead>
                  <tbody>
                    {execucoes.map((ex) => (
                      <tr key={ex.id}>
                        <td>{formatarData(ex.em)}</td>
                        <td>{ex.regraNome}</td>
                        <td>
                          <button type="button" className="link-inline" onClick={() => onAbrirChamado(ex.chamadoId)}>
                            {ex.chamadoCodigo}
                          </button>
                        </td>
                        <td>
                          {ex.efeitos.join('; ')}
                          {ex.ignoradas.length > 0 && <small className="texto-suave bloco">ignorado: {ex.ignoradas.join('; ')}</small>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="tabela-rodape">
                <button type="button" className="botao-secundario botao-pequeno" onClick={onLimparLog}>
                  Limpar log
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {aba === 'triagem' && <PainelTriagem chamados={chamados} />}

      {editando && (
        <EditorRegra
          inicial={editando}
          macros={macros}
          tecnicos={tecnicos}
          onFechar={() => setEditando(null)}
          onSalvar={(r) => {
            const existe = regras.some((x) => x.id === r.id);
            onSalvar(existe ? regras.map((x) => (x.id === r.id ? r : x)) : [...regras, r], `${existe ? 'editou' : 'criou'} a regra “${r.nome}”`);
            setEditando(null);
          }}
        />
      )}
      {excluindo && (
        <ConfirmarModal
          titulo="Excluir regra?"
          mensagem={
            <p>
              A regra <strong>{excluindo.nome}</strong> para de rodar. O histórico do que ela já fez continua nos chamados e no log.
            </p>
          }
          rotuloConfirmar="Excluir regra"
          onCancelar={() => setExcluindo(null)}
          onConfirmar={() => {
            onSalvar(regras.filter((x) => x.id !== excluindo.id), `excluiu a regra “${excluindo.nome}”`);
            setExcluindo(null);
          }}
        />
      )}
    </>
  );
}
