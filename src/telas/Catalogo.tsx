import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowDown, ArrowUp, ChevronRight, LayoutGrid, Plus, Search, Trash } from 'lucide-react';
import { CATEGORIAS, PRIORIDADES, ROTULO_PRIORIDADE, prazoEfetivoServico, type Anexo, type Categoria, type Prioridade, type Usuario } from '../lib/domain';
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
import { ConfirmarModal, EstadoVazio, Modal, SeletorAnexos } from '../componentes';
import { ErroCampo, ResumoErros } from '../formErros';
import { idErroDe, itensDoResumo, propsDeErro, useErrosFormulario } from '../formErrosEstado';
import { chaveRascunho, gravarRascunho, lerRascunho } from '../lib/rascunho';

/** O que fica guardado do pedido em andamento (imagens não: são grandes demais para a aba). */
interface RascunhoPedido {
  valores?: ValoresFormulario;
  observacao?: string;
  departamento?: string;
  ativoId?: string;
}
import { AREAS_ATENDIMENTO, ROTULO_AREA, areaDoServico, servicosDaArea, type AreaAtendimento } from '../lib/onda5';
import type { Equipe } from '../lib/equipes';
import { ICONES_SERVICO } from '../icones';

/** Prazo em texto corrido: "até 4 horas", "até 1 dia", "até 3 dias". */
function prazoEmTexto(horas: number): string {
  if (horas >= 24 && horas % 24 === 0) {
    const dias = horas / 24;
    return `até ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
  }
  return `até ${horas} ${horas === 1 ? 'hora' : 'horas'}`;
}

function CampoFormulario({
  campo,
  valor,
  erro,
  onChange,
  onBlur,
}: {
  campo: CampoServico;
  valor: string;
  erro?: string;
  onChange: (v: string) => void;
  onBlur?: (v: string) => void;
}) {
  const id = `campo-${campo.id}`;
  // Um só elemento: no <label> em coluna, o asterisco não cai numa linha própria.
  const rotulo = (
    <span>
      {campo.rotulo}
      {campo.obrigatorio ? <span className="obrigatorio" aria-hidden="true"> *</span> : <span className="texto-suave"> (opcional)</span>}
    </span>
  );
  const comum = {
    ...propsDeErro(id, erro, campo.ajuda && !erro ? `${id}-ajuda` : undefined),
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => onBlur?.(e.target.value),
  };
  return (
    <div className="campo-servico">
      {campo.tipo === 'sim_nao' ? (
        <fieldset aria-describedby={erro ? idErroDe(id) : undefined}>
          <legend>{rotulo}</legend>
          <div className="opcoes-sim-nao">
            {['Sim', 'Não'].map((o, i) => (
              <label key={o} className="check">
                {/* O primeiro rádio leva o id: o link do resumo de erros foca nele. */}
                <input
                  type="radio"
                  name={id}
                  id={i === 0 ? id : undefined}
                  value={o}
                  checked={valor === o}
                  aria-invalid={erro ? true : undefined}
                  onChange={() => onChange(o)}
                />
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
      <ErroCampo idCampo={id} erro={erro} />
    </div>
  );
}

function PedidoServico({
  servico,
  usuario,
  ativos,
  donoRascunho,
  onVoltar,
  onPedir,
  onEnviarAnexo,
}: {
  servico: Servico;
  usuario: Usuario;
  ativos: Ativo[];
  donoRascunho: string;
  onVoltar: () => void;
  /** true = pedido aberto; false = falhou (o que foi preenchido fica). */
  onPedir: (dados: NovoChamadoDados) => Promise<boolean>;
  onEnviarAnexo: (arquivo: File) => Promise<Anexo>;
}) {
  // Rascunho por pessoa e por serviço: sair para outra tela e voltar não perde nada.
  const chave = chaveRascunho(donoRascunho, 'servico', servico.id);
  const [inicial] = useState(() => lerRascunho<RascunhoPedido>(chave) ?? {});
  const [valores, setValores] = useState<ValoresFormulario>(inicial.valores ?? {});
  const [observacao, setObservacao] = useState(inicial.observacao ?? '');
  const [departamento, setDepartamento] = useState(inicial.departamento ?? usuario.departamento ?? 'Administrativo');
  const [ativoId, setAtivoId] = useState(inicial.ativoId ?? '');
  const [anexos, setAnexos] = useState<Anexo[]>([]);
  // Padrão único de erro (formErros.tsx): regra por campo = validarFormulario do serviço.
  const regras = useMemo(
    () =>
      Object.fromEntries(
        servico.campos.map((c) => [c.id, (v: string) => validarFormulario(servico, { [c.id]: v })[c.id] ?? null]),
      ),
    [servico],
  );
  const { erros, validarTodos, aoMudar, aoSair } = useErrosFormulario(regras);
  const [sinalResumo, setSinalResumo] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState(false);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const temConteudo = Object.values(valores).some((v) => v.trim() !== '') || observacao.trim() !== '' || anexos.length > 0;

  useEffect(() => {
    const preenchido = Object.values(valores).some((v) => v.trim() !== '') || observacao.trim() !== '';
    gravarRascunho(chave, preenchido ? { valores, observacao, departamento, ativoId } : null);
  }, [chave, valores, observacao, departamento, ativoId]);

  function sair() {
    if (temConteudo) {
      setConfirmarSaida(true);
      return;
    }
    onVoltar();
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    // Conferência completa (inclui regras entre campos, se houver) + estado por campo.
    const problemas = { ...validarFormulario(servico, valores), ...validarTodos(valores) };
    if (Object.keys(problemas).length) {
      setSinalResumo((n) => n + 1);
      return;
    }
    const p = montarPedido(servico, valores, observacao);
    setEnviando(true);
    setErroEnvio(false);
    try {
      const ok = await onPedir({
        titulo: p.titulo,
        descricao: p.descricao,
        categoria: p.categoria,
        prioridade: p.prioridade,
        departamento,
        anexos,
        origem: 'catalogo',
        servicoId: p.servicoId,
        servicoNome: p.servicoNome,
        camposServico: p.camposServico,
        slaHoras: p.slaHoras,
        ativoId: ativoId || null,
      });
      // Só apaga depois de confirmado.
      if (ok) gravarRascunho(chave, null);
      else setErroEnvio(true);
    } catch {
      setErroEnvio(true);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <button type="button" className="link-voltar" onClick={sair}>
        <ArrowLeft size={16} className="icone" />
        Voltar ao catálogo
      </button>
      <header className="cabecalho">
        <div>
          <h1>{servico.nome}</h1>
          <p className="texto-suave">
            {servico.descricao} Prazo de atendimento: {prazoEmTexto(prazoEfetivoServico(servico.prioridade, servico.slaHoras, usuario.empresaId))} contadas da abertura do pedido (horas corridas, incluindo noite e fim de semana).
          </p>
        </div>
      </header>
      {tipoAprovacaoDoServico(servico) && (
        <p className="aviso-simulacao servico-aprovacao">
          Precisa de aprovação ({ETAPAS_POR_TIPO[tipoAprovacaoDoServico(servico)!].join(' → ')}). O atendimento começa
          depois que for aprovado; você acompanha cada etapa no chamado.
        </p>
      )}
      <form className="form-novo form-servico" onSubmit={enviar} noValidate>
        <ResumoErros
          itens={itensDoResumo(erros, servico.campos.map((c) => ({ campo: c.id, idCampo: `campo-${c.id}` })))}
          focarSinal={sinalResumo}
        />
        {servico.campos.map((c) => (
          <CampoFormulario
            key={c.id}
            campo={c}
            valor={valores[c.id] ?? ''}
            erro={erros[c.id]}
            onChange={(v) => {
              setValores((x) => ({ ...x, [c.id]: v }));
              aoMudar(c.id, v);
            }}
            onBlur={(v) => aoSair(c.id, v)}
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
        <div className="campo-anexo">
          <span className="rotulo-campo">Anexar arquivo (opcional)</span>
          <SeletorAnexos anexos={anexos} onChange={setAnexos} enviar={onEnviarAnexo} rotulo="Anexar arquivo" />
        </div>
        <label>
          Observação (opcional)
          <textarea maxLength={2000} rows={2} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        </label>
        {erroEnvio && !enviando && (
          <p className="erro" role="alert" id="erro-envio-pedido">
            Não deu para enviar o pedido agora. O que você preencheu continua aqui: tente de novo em instantes.
          </p>
        )}
        <div className="acoes-form">
          <button type="button" className="botao-secundario" onClick={sair}>
            Cancelar
          </button>
          <button type="submit" className="botao-primario" disabled={enviando} aria-describedby={erroEnvio ? 'erro-envio-pedido' : undefined}>
            {enviando ? 'Enviando…' : 'Enviar pedido'}
          </button>
        </div>
      </form>
      {confirmarSaida && (
        <ConfirmarModal
          titulo="Descartar o pedido?"
          mensagem="O que você preencheu será apagado."
          rotuloConfirmar="Descartar"
          onCancelar={() => setConfirmarSaida(false)}
          onConfirmar={() => {
            gravarRascunho(chave, null);
            setConfirmarSaida(false);
            onVoltar();
          }}
        />
      )}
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
  equipes = [],
  onSalvar,
  onFechar,
}: {
  inicial: Servico;
  existentes: Servico[];
  equipes?: Equipe[];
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
        <div className="grade-form">
          <label>
            Área que atende
            <select
              value={s.area ?? 'TI'}
              onChange={(e) => setS({ ...s, area: e.target.value as AreaAtendimento })}
            >
              {AREAS_ATENDIMENTO.map((a) => (
                <option key={a} value={a}>
                  {a} — {ROTULO_AREA[a]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fila que recebe o pedido
            <select value={s.equipeId ?? ''} onChange={(e) => setS({ ...s, equipeId: e.target.value || undefined })}>
              <option value="">Fila padrão da categoria</option>
              {equipes.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.nome}
                </option>
              ))}
            </select>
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
  equipes = [],
  servicoInicialId = null,
  donoRascunho,
  onPedir,
  onSalvar,
  onEnviarAnexo,
  onNovoChamado,
}: {
  servicos: Servico[];
  podeGerenciar: boolean;
  usuario: Usuario;
  ativos: Ativo[];
  equipes?: Equipe[];
  servicoInicialId?: string | null;
  /** Escopo + pessoa (lib/rascunho). */
  donoRascunho: string;
  onPedir: (dados: NovoChamadoDados) => Promise<boolean>;
  onSalvar: (lista: Servico[], detalhe: string) => void;
  onEnviarAnexo: (arquivo: File) => Promise<Anexo>;
  onNovoChamado: () => void;
}) {
  const [termo, setTermo] = useState('');
  const [area, setArea] = useState<AreaAtendimento | 'todas'>('todas');
  const [escolhido, setEscolhido] = useState<string | null>(servicoInicialId);
  const [gerenciar, setGerenciar] = useState(false);
  const [editando, setEditando] = useState<Servico | null>(null);
  const servico = servicos.find((s) => s.id === escolhido && s.ativo);
  const lista = servicosDaArea(buscarServicos(servicos, termo, gerenciar && podeGerenciar), area);

  if (servico && !(gerenciar && podeGerenciar)) {
    return <PedidoServico key={servico.id} servico={servico} usuario={usuario} ativos={ativos} donoRascunho={donoRascunho} onVoltar={() => setEscolhido(null)} onPedir={onPedir} onEnviarAnexo={onEnviarAnexo} />;
  }

  const modoGerenciar = gerenciar && podeGerenciar;

  return (
    <div className="catalogo-pagina">
      {modoGerenciar && (
        <button type="button" className="link-voltar" onClick={() => setGerenciar(false)}>
          <ArrowLeft size={16} className="icone" />
          Voltar ao catálogo
        </button>
      )}
      <header className="cabecalho">
        <h1>{modoGerenciar ? 'Gerenciar serviços' : 'Catálogo de serviços'}</h1>
        {podeGerenciar && (
          <div className="cabecalho-acoes">
            {modoGerenciar ? (
              <button type="button" className="botao-primario" onClick={() => setEditando(SERVICO_VAZIO())}>
                <Plus size={16} className="icone" /> Novo serviço
              </button>
            ) : (
              <button type="button" className="link-acao" onClick={() => setGerenciar(true)}>
                Gerenciar serviços
              </button>
            )}
          </div>
        )}
      </header>

      <div className="catalogo">
        <label className="campo-busca catalogo-busca">
          <Search size={16} aria-hidden="true" />
          <input maxLength={120} type="search" aria-label="Buscar serviço" placeholder="Buscar serviço…" value={termo} onChange={(e) => setTermo(e.target.value)} />
        </label>

        <div className="abas abas-discretas catalogo-areas" role="group" aria-label="Área que atende">
          {(['todas', ...AREAS_ATENDIMENTO] as const).map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={area === a}
              className={area === a ? 'ativo' : ''}
              onClick={() => setArea(a)}
            >
              {a === 'todas' ? 'Todas as áreas' : a}
            </button>
          ))}
        </div>

        {lista.length === 0 ? (
          <EstadoVazio
            icone={LayoutGrid}
            titulo="Nenhum serviço encontrado"
            texto="Se não achar, abra um chamado comum descrevendo o pedido."
            acao={{ rotulo: 'Abrir um chamado', onClick: onNovoChamado }}
          />
        ) : (
          <ul className="catalogo-lista">
            {lista.map((s) => (
              <li key={s.id}>
                {modoGerenciar ? (
                  <div className={`catalogo-linha${s.ativo ? '' : ' catalogo-inativo'}`}>
                    <span className="catalogo-texto">
                      <strong>{s.nome}</strong>
                      <small>
                        {areaDoServico(s)} · {s.categoria} · {ROTULO_PRIORIDADE[s.prioridade]} · prazo do serviço {prazoEmTexto(s.slaHoras)} (o chamado nasce com o menor entre ele e o da prioridade) · {s.campos.length}{' '}
                        {s.campos.length === 1 ? 'campo' : 'campos'}
                        {s.ativo ? '' : ' · oculto'}
                      </small>
                    </span>
                    <span className="catalogo-acoes">
                      <button type="button" className="botao-secundario botao-pequeno" onClick={() => setEditando(s)}>
                        Editar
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
                    </span>
                  </div>
                ) : (
                  <button type="button" className="catalogo-linha catalogo-pedir" onClick={() => setEscolhido(s.id)}>
                    <span className="catalogo-texto">
                      <strong>{s.nome}</strong>
                      <small>{s.descricao}</small>
                      <small>Quem atende: {ROTULO_AREA[areaDoServico(s)]}</small>
                      <small className="catalogo-prazo">Prazo de atendimento: {prazoEmTexto(prazoEfetivoServico(s.prioridade, s.slaHoras, usuario.empresaId))}</small>
                    </span>
                    <span className="catalogo-acao-pedir">
                      Pedir
                      <ChevronRight size={16} className="icone" aria-hidden="true" />
                    </span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {editando && (
        <EditorServico
          inicial={editando}
          existentes={servicos}
          equipes={equipes}
          onFechar={() => setEditando(null)}
          onSalvar={(s) => {
            const existe = servicos.some((x) => x.id === s.id);
            onSalvar(existe ? servicos.map((x) => (x.id === s.id ? s : x)) : [...servicos, s], `${existe ? 'editou' : 'criou'} o serviço “${s.nome}”`);
            setEditando(null);
          }}
        />
      )}
    </div>
  );
}
