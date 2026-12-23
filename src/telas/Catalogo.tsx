import { useState } from 'react';
import { ArrowLeft, ArrowDown, ArrowUp, Clock3, LayoutGrid, Pencil, Plus, Search, Send, ShieldCheck, Trash } from 'lucide-react';
import { CATEGORIAS, PRIORIDADES, ROTULO_PRIORIDADE, type Categoria, type Prioridade, type Usuario } from '../lib/domain';
import {
  ROTULO_TIPO_CAMPO,
  buscarServicos,
  idDoRotulo,
  montarPedido,
  validarFormulario,
  validarServico,
  type CampoServico,
  type Servico,
  type TipoCampo,
  type ValoresFormulario,
} from '../lib/catalogo';
import type { Ativo } from '../lib/ativos';
import { ETAPAS_POR_TIPO, ROTULO_TIPO_APROVACAO, tipoAprovacaoDoServico, type TipoAprovacao } from '../lib/aprovacoes';
import type { NovoChamadoDados } from '../lib/repositorio';
import { DEPARTAMENTOS } from '../lib/constantes';
import { EstadoVazio, Modal } from '../componentes';
import { ICONES_SERVICO } from '../icones';
import { IconeServico } from './iconesServico';

function CampoFormulario({
  campo,
  valor,
  erro,
  onChange,
}: {
  campo: CampoServico;
  valor: string;
  erro?: string;
  onChange: (v: string) => void;
}) {
  const id = `campo-${campo.id}`;
  const rotulo = (
    <>
      {campo.rotulo}
      {campo.obrigatorio ? <span className="obrigatorio" aria-hidden="true"> *</span> : <span className="texto-suave"> (opcional)</span>}
    </>
  );
  const comum = { id, 'aria-invalid': Boolean(erro), 'aria-describedby': erro ? `${id}-erro` : campo.ajuda ? `${id}-ajuda` : undefined };
  return (
    <div className="campo-servico">
      {campo.tipo === 'sim_nao' ? (
        <fieldset>
          <legend>{rotulo}</legend>
          <div className="opcoes-sim-nao">
            {['Sim', 'Não'].map((o) => (
              <label key={o} className="check">
                <input type="radio" name={id} value={o} checked={valor === o} onChange={() => onChange(o)} />
                {o}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <label htmlFor={id}>
          {rotulo}
          {campo.tipo === 'texto_longo' ? (
            <textarea maxLength={2000} {...comum} rows={3} value={valor} onChange={(e) => onChange(e.target.value)} />
          ) : campo.tipo === 'selecao' ? (
            <select {...comum} value={valor} onChange={(e) => onChange(e.target.value)}>
              <option value="">Escolha…</option>
              {(campo.opcoes ?? []).map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          ) : (
            <input maxLength={200} {...comum} type={campo.tipo === 'data' ? 'date' : 'text'} value={valor} onChange={(e) => onChange(e.target.value)} />
          )}
        </label>
      )}
      {campo.ajuda && !erro && (
        <small id={`${id}-ajuda`} className="texto-suave">
          {campo.ajuda}
        </small>
      )}
      {erro && (
        <small id={`${id}-erro`} className="erro-campo">
          {erro}
        </small>
      )}
    </div>
  );
}

function PedidoServico({
  servico,
  usuario,
  ativos,
  onVoltar,
  onPedir,
}: {
  servico: Servico;
  usuario: Usuario;
  ativos: Ativo[];
  onVoltar: () => void;
  onPedir: (dados: NovoChamadoDados) => Promise<void>;
}) {
  const [valores, setValores] = useState<ValoresFormulario>({});
  const [observacao, setObservacao] = useState('');
  const [departamento, setDepartamento] = useState(usuario.departamento ?? 'Administrativo');
  const [ativoId, setAtivoId] = useState('');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const problemas = validarFormulario(servico, valores);
    setErros(problemas);
    if (Object.keys(problemas).length) {
      document.getElementById(`campo-${Object.keys(problemas)[0]}`)?.focus();
      return;
    }
    const p = montarPedido(servico, valores, observacao);
    setEnviando(true);
    try {
      await onPedir({
        titulo: p.titulo,
        descricao: p.descricao,
        categoria: p.categoria,
        prioridade: p.prioridade,
        departamento,
        anexos: [],
        origem: 'catalogo',
        servicoId: p.servicoId,
        servicoNome: p.servicoNome,
        camposServico: p.camposServico,
        slaHoras: p.slaHoras,
        ativoId: ativoId || null,
      });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <button className="link-voltar" onClick={onVoltar}>
        <ArrowLeft size={16} className="icone" />
        Voltar ao catálogo
      </button>
      <header className="cabecalho">
        <div className="servico-cabecalho">
          <span className="servico-icone grande" aria-hidden="true">
            <IconeServico nome={servico.icone} size={24} />
          </span>
          <div>
            <h1>{servico.nome}</h1>
            <p className="texto-suave">
              {servico.descricao} <span className="selo-prazo"><Clock3 size={13} aria-hidden="true" /> prazo de {servico.slaHoras}h</span>
            </p>
            {tipoAprovacaoDoServico(servico) && (
              <p className="aviso-aprovacao">
                <ShieldCheck size={16} aria-hidden="true" /> Este pedido precisa de aprovação ({ETAPAS_POR_TIPO[tipoAprovacaoDoServico(servico)!].join(' → ')}).
                O atendimento começa depois que for aprovado — você acompanha cada etapa no chamado.
              </p>
            )}
          </div>
        </div>
      </header>
      <form className="painel form-novo form-servico" onSubmit={enviar} noValidate>
        {servico.campos.map((c) => (
          <CampoFormulario
            key={c.id}
            campo={c}
            valor={valores[c.id] ?? ''}
            erro={erros[c.id]}
            onChange={(v) => setValores((x) => ({ ...x, [c.id]: v }))}
          />
        ))}
        <div className="grade-form">
          <label>
            Departamento
            <select value={departamento} onChange={(e) => setDepartamento(e.target.value)}>
              {DEPARTAMENTOS.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          {ativos.length > 0 && (
            <label>
              Equipamento relacionado (opcional)
              <select value={ativoId} onChange={(e) => setAtivoId(e.target.value)}>
                <option value="">Nenhum</option>
                {ativos.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.tipo} · {a.modelo} ({a.patrimonio})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <label>
          Observação (opcional)
          <textarea maxLength={2000} rows={2} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        </label>
        {Object.keys(erros).length > 0 && (
          <p className="erro" role="alert">
            Confira os campos marcados.
          </p>
        )}
        <div className="acoes-form">
          <button type="button" className="botao-secundario" onClick={onVoltar}>
            Cancelar
          </button>
          <button type="submit" className="botao-primario" disabled={enviando}>
            <Send size={16} className="icone" />
            {enviando ? 'Enviando…' : 'Enviar pedido'}
          </button>
        </div>
      </form>
    </>
  );
}

const SERVICO_VAZIO = (): Servico => ({
  id: `sv-${Date.now().toString(36)}`,
  nome: '',
  descricao: '',
  categoria: 'Outro',
  prioridade: 'media',
  slaHoras: 24,
  icone: 'grid',
  campos: [],
  ativo: true,
});

function EditorServico({
  inicial,
  existentes,
  onSalvar,
  onFechar,
}: {
  inicial: Servico;
  existentes: Servico[];
  onSalvar: (s: Servico) => void;
  onFechar: () => void;
}) {
  const [s, setS] = useState<Servico>(inicial);
  const [erro, setErro] = useState('');

  function mudarCampo(i: number, parcial: Partial<CampoServico>) {
    setS((x) => ({ ...x, campos: x.campos.map((c, j) => (j === i ? { ...c, ...parcial } : c)) }));
  }
  function mover(i: number, d: -1 | 1) {
    setS((x) => {
      const campos = [...x.campos];
      const j = i + d;
      if (j < 0 || j >= campos.length) return x;
      [campos[i], campos[j]] = [campos[j], campos[i]];
      return { ...x, campos };
    });
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    const usados: string[] = [];
    const campos = s.campos.map((c) => {
      const id = c.id && !usados.includes(c.id) ? c.id : idDoRotulo(c.rotulo, usados);
      usados.push(id);
      return { ...c, id, opcoes: c.tipo === 'selecao' ? (c.opcoes ?? []).map((o) => o.trim()).filter(Boolean) : undefined };
    });
    const final = { ...s, nome: s.nome.trim(), campos };
    const problema = validarServico(final, existentes);
    if (problema) {
      setErro(problema);
      return;
    }
    onSalvar(final);
  }

  return (
    <Modal titulo={existentes.some((x) => x.id === inicial.id) ? `Editar “${inicial.nome}”` : 'Novo serviço'} onFechar={onFechar} largo>
      <form className="form-config" onSubmit={salvar}>
        <div className="grade-form">
          <label>
            Nome
            <input maxLength={200} value={s.nome} onChange={(e) => setS({ ...s, nome: e.target.value })} />
          </label>
          <label>
            Ícone
            <select value={s.icone} onChange={(e) => setS({ ...s, icone: e.target.value })}>
              {Object.keys(ICONES_SERVICO).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Descrição curta
          <input maxLength={200} value={s.descricao} onChange={(e) => setS({ ...s, descricao: e.target.value })} />
        </label>
        <div className="grade-form">
          <label>
            Categoria
            <select value={s.categoria} onChange={(e) => setS({ ...s, categoria: e.target.value as Categoria })}>
              {CATEGORIAS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Prioridade
            <select value={s.prioridade} onChange={(e) => setS({ ...s, prioridade: e.target.value as Prioridade })}>
              {PRIORIDADES.map((p) => (
                <option key={p} value={p}>
                  {ROTULO_PRIORIDADE[p]}
                </option>
              ))}
            </select>
          </label>
          <label>
            SLA do serviço (horas)
            <input type="number" min={1} max={720} value={s.slaHoras} onChange={(e) => setS({ ...s, slaHoras: Number(e.target.value) })} />
          </label>
        </div>
        <label>
          Exige aprovação
          <select
            value={tipoAprovacaoDoServico(s) ?? ''}
            onChange={(e) => setS({ ...s, aprovacao: (e.target.value || null) as TipoAprovacao | null })}
          >
            <option value="">Não</option>
            {(Object.keys(ROTULO_TIPO_APROVACAO) as TipoAprovacao[]).map((t) => (
              <option key={t} value={t}>
                {ROTULO_TIPO_APROVACAO[t]} ({ETAPAS_POR_TIPO[t].join(' → ')})
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={s.ativo} onChange={(e) => setS({ ...s, ativo: e.target.checked })} />
          Disponível no catálogo
        </label>
        <fieldset className="campos-editor">
          <legend>Campos do formulário</legend>
          {s.campos.length === 0 && <p className="texto-suave">Sem campos extras: o pedido usa só a observação.</p>}
          <ol>
            {s.campos.map((c, i) => (
              <li key={`${c.id}-${i}`} className="campo-editor">
                <input maxLength={200} aria-label={`Rótulo do campo ${i + 1}`} value={c.rotulo} onChange={(e) => mudarCampo(i, { rotulo: e.target.value })} placeholder="Rótulo" />
                <select aria-label={`Tipo do campo ${i + 1}`} value={c.tipo} onChange={(e) => mudarCampo(i, { tipo: e.target.value as TipoCampo })}>
                  {(Object.keys(ROTULO_TIPO_CAMPO) as TipoCampo[]).map((t) => (
                    <option key={t} value={t}>
                      {ROTULO_TIPO_CAMPO[t]}
                    </option>
                  ))}
                </select>
                <label className="check">
                  <input type="checkbox" checked={c.obrigatorio} onChange={(e) => mudarCampo(i, { obrigatorio: e.target.checked })} />
                  Obrigatório
                </label>
                <span className="campo-editor-acoes">
                  <button type="button" className="botao-icone-claro" aria-label="Subir campo" onClick={() => mover(i, -1)}>
                    <ArrowUp size={15} />
                  </button>
                  <button type="button" className="botao-icone-claro" aria-label="Descer campo" onClick={() => mover(i, 1)}>
                    <ArrowDown size={15} />
                  </button>
                  <button
                    type="button"
                    className="botao-icone-claro"
                    aria-label={`Remover campo ${c.rotulo || i + 1}`}
                    onClick={() => setS((x) => ({ ...x, campos: x.campos.filter((_, j) => j !== i) }))}
                  >
                    <Trash size={15} />
                  </button>
                </span>
                {c.tipo === 'selecao' && (
                  <input maxLength={200}
                    className="campo-editor-opcoes"
                    aria-label={`Opções do campo ${c.rotulo || i + 1}`}
                    placeholder="Opções separadas por vírgula"
                    value={(c.opcoes ?? []).join(', ')}
                    onChange={(e) => mudarCampo(i, { opcoes: e.target.value.split(',') })}
                  />
                )}
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="botao-secundario botao-pequeno"
            onClick={() => setS((x) => ({ ...x, campos: [...x.campos, { id: '', rotulo: '', tipo: 'texto', obrigatorio: false }] }))}
          >
            <Plus size={14} className="icone" /> Adicionar campo
          </button>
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
            Salvar serviço
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Catálogo: quem pede escolhe o serviço; o técnico também gerencia os serviços. */
export function Catalogo({
  servicos,
  podeGerenciar,
  usuario,
  ativos,
  servicoInicialId = null,
  onPedir,
  onSalvar,
}: {
  servicos: Servico[];
  podeGerenciar: boolean;
  usuario: Usuario;
  ativos: Ativo[];
  servicoInicialId?: string | null;
  onPedir: (dados: NovoChamadoDados) => Promise<void>;
  onSalvar: (lista: Servico[], detalhe: string) => void;
}) {
  const [termo, setTermo] = useState('');
  const [escolhido, setEscolhido] = useState<string | null>(servicoInicialId);
  const [gerenciar, setGerenciar] = useState(false);
  const [editando, setEditando] = useState<Servico | null>(null);
  const servico = servicos.find((s) => s.id === escolhido && s.ativo);
  const lista = buscarServicos(servicos, termo, gerenciar);

  if (servico && !gerenciar) {
    return <PedidoServico servico={servico} usuario={usuario} ativos={ativos} onVoltar={() => setEscolhido(null)} onPedir={onPedir} />;
  }

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Catálogo de serviços</h1>
          <p className="texto-suave">
            {podeGerenciar
              ? 'Pedidos padronizados: cada serviço tem formulário e prazo próprios.'
              : 'Precisa de algo da TI? Escolha o serviço e preencha só o que importa — o prazo já aparece aqui.'}
          </p>
        </div>
        {podeGerenciar && (
          <div className="cabecalho-acoes">
            {gerenciar && (
              <button type="button" className="botao-primario" onClick={() => setEditando(SERVICO_VAZIO())}>
                <Plus size={16} className="icone" /> Novo serviço
              </button>
            )}
          </div>
        )}
      </header>

      {podeGerenciar && (
        <div className="abas" role="group" aria-label="Catálogo">
          <button type="button" aria-pressed={!gerenciar} className={!gerenciar ? 'ativo' : ''} onClick={() => setGerenciar(false)}>
            Pedir
          </button>
          <button type="button" aria-pressed={gerenciar} className={gerenciar ? 'ativo' : ''} onClick={() => setGerenciar(true)}>
            Gerenciar serviços
          </button>
        </div>
      )}

      <section className="filtros">
        <label className="campo-busca">
          <Search size={16} aria-hidden="true" />
          <input maxLength={120} type="search" aria-label="Buscar serviço" placeholder="Buscar serviço…" value={termo} onChange={(e) => setTermo(e.target.value)} />
        </label>
      </section>

      {lista.length === 0 ? (
        <section className="painel">
          <EstadoVazio icone={LayoutGrid} titulo="Nenhum serviço encontrado" texto="Se não achar, abra um chamado comum descrevendo o pedido." />
        </section>
      ) : (
        <ul className="grade-servicos">
          {lista.map((s) => (
            <li key={s.id}>
              {gerenciar ? (
                <div className={`servico-cartao painel${s.ativo ? '' : ' servico-inativo'}`}>
                  <span className="servico-icone" aria-hidden="true">
                    <IconeServico nome={s.icone} size={20} />
                  </span>
                  <strong>{s.nome}</strong>
                  <small className="texto-suave">
                    {s.categoria} · {ROTULO_PRIORIDADE[s.prioridade]} · SLA {s.slaHoras}h · {s.campos.length} campos
                    {s.ativo ? '' : ' · oculto'}
                  </small>
                  <div className="servico-acoes">
                    <button type="button" className="botao-secundario botao-pequeno" onClick={() => setEditando(s)}>
                      <Pencil size={14} className="icone" /> Editar
                    </button>
                    <button
                      type="button"
                      className="botao-secundario botao-pequeno"
                      onClick={() =>
                        onSalvar(
                          servicos.map((x) => (x.id === s.id ? { ...x, ativo: !x.ativo } : x)),
                          `${s.ativo ? 'ocultou' : 'publicou'} o serviço “${s.nome}”`,
                        )
                      }
                    >
                      {s.ativo ? 'Ocultar' : 'Publicar'}
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="servico-cartao painel" onClick={() => setEscolhido(s.id)}>
                  <span className="servico-icone" aria-hidden="true">
                    <IconeServico nome={s.icone} size={20} />
                  </span>
                  <strong>{s.nome}</strong>
                  <small className="texto-suave">{s.descricao}</small>
                  <span className="selo-prazo">
                    <Clock3 size={13} aria-hidden="true" /> até {s.slaHoras}h
                  </span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {editando && (
        <EditorServico
          inicial={editando}
          existentes={servicos}
          onFechar={() => setEditando(null)}
          onSalvar={(s) => {
            const existe = servicos.some((x) => x.id === s.id);
            onSalvar(existe ? servicos.map((x) => (x.id === s.id ? s : x)) : [...servicos, s], `${existe ? 'editou' : 'criou'} o serviço “${s.nome}”`);
            setEditando(null);
          }}
        />
      )}
    </>
  );
}
