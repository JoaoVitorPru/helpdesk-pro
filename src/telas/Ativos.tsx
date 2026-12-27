import { useMemo, useState } from 'react';
import { useValorAtrasado } from '../hooks';
import { Boxes, ChevronRight, Laptop, Pencil, Plus, Search, Ticket } from 'lucide-react';
import type { Chamado, Usuario } from '../lib/domain';
import { ROTULO_STATUS_SIMPLES } from '../lib/papeis';
import {
  ROTULO_GARANTIA,
  ROTULO_SITUACAO_ATIVO,
  TIPOS_ATIVO,
  ativosDoResponsavel,
  ativosProblematicos,
  buscarAtivos,
  chamadosDoAtivo,
  diasDeGarantia,
  estadoGarantia,
  proximoPatrimonio,
  validarAtivo,
  type Ativo,
  type SituacaoAtivo,
  type TipoAtivo,
} from '../lib/ativos';
import type { Escopo } from '../lib/operacao';
import { BadgeStatus, EstadoVazio, Modal, TituloComSelo } from '../componentes';
import { DEPARTAMENTOS } from '../lib/constantes';
import { formatarData } from '../lib/util';

function SeloGarantia({ ativo, agora }: { ativo: Ativo; agora: Date }) {
  const estado = estadoGarantia(ativo, agora);
  const dias = diasDeGarantia(ativo, agora);
  const titulo =
    dias === null ? 'Sem data de garantia' : dias >= 0 ? `Garantia até ${ativo.garantiaAte.split('-').reverse().join('/')} (${dias} ${dias === 1 ? 'dia' : 'dias'})` : `Venceu há ${-dias} ${-dias === 1 ? 'dia' : 'dias'}`;
  return (
    <span className={`badge garantia-${estado}`} title={titulo}>
      {ROTULO_GARANTIA[estado]}
    </span>
  );
}

function HistoricoAtivo({ chamados, onAbrir }: { chamados: Chamado[]; onAbrir: (id: string) => void }) {
  if (chamados.length === 0) return <p className="texto-suave">Nenhum chamado vinculado a este equipamento.</p>;
  return (
    <ul className="historico-ativo">
      {chamados.map((c) => (
        <li key={c.id}>
          <button type="button" onClick={() => onAbrir(c.id)}>
            <span className="codigo">{c.codigo}</span>
            <span className="historico-ativo-titulo">{c.titulo}</span>
            <BadgeStatus status={c.status} />
            <small className="texto-suave">{formatarData(c.criadoEm)}</small>
          </button>
        </li>
      ))}
    </ul>
  );
}

function EditorAtivo({
  inicial,
  existentes,
  onSalvar,
  onFechar,
}: {
  inicial: Ativo;
  existentes: Ativo[];
  onSalvar: (a: Ativo) => void;
  onFechar: () => void;
}) {
  const [a, setA] = useState(inicial);
  const [erro, setErro] = useState('');
  function salvar(e: React.FormEvent) {
    e.preventDefault();
    const final = { ...a, patrimonio: a.patrimonio.trim().toUpperCase(), modelo: a.modelo.trim(), responsavel: a.responsavel.trim() };
    const problema = validarAtivo(final, existentes);
    if (problema) {
      setErro(problema);
      return;
    }
    onSalvar(final);
  }
  return (
    <Modal titulo={existentes.some((x) => x.id === inicial.id) ? `Editar ${inicial.patrimonio}` : 'Novo ativo'} onFechar={onFechar} largo>
      <form className="form-config" onSubmit={salvar}>
        <div className="grade-form">
          <label>
            Patrimônio
            <input maxLength={200} className="mono" value={a.patrimonio} onChange={(e) => setA({ ...a, patrimonio: e.target.value })} />
          </label>
          <label>
            Tipo
            <select value={a.tipo} onChange={(e) => setA({ ...a, tipo: e.target.value as TipoAtivo })}>
              {TIPOS_ATIVO.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Situação
            <select value={a.situacao} onChange={(e) => setA({ ...a, situacao: e.target.value as SituacaoAtivo })}>
              {(Object.keys(ROTULO_SITUACAO_ATIVO) as SituacaoAtivo[]).map((s) => (
                <option key={s} value={s}>
                  {ROTULO_SITUACAO_ATIVO[s]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grade-form">
          <label>
            Marca e modelo
            <input maxLength={200} value={a.modelo} onChange={(e) => setA({ ...a, modelo: e.target.value })} placeholder="Ex.: Dell Latitude 5440" />
          </label>
          <label>
            Número de série
            <input maxLength={200} className="mono" value={a.numeroSerie} onChange={(e) => setA({ ...a, numeroSerie: e.target.value })} />
          </label>
        </div>
        <div className="grade-form">
          <label>
            Responsável (pessoa ou setor)
            <input maxLength={200} value={a.responsavel} onChange={(e) => setA({ ...a, responsavel: e.target.value })} />
          </label>
          <label>
            Departamento
            <select value={a.departamento} onChange={(e) => setA({ ...a, departamento: e.target.value })}>
              {DEPARTAMENTOS.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label>
            Garantia até
            <input type="date" value={a.garantiaAte} onChange={(e) => setA({ ...a, garantiaAte: e.target.value })} />
          </label>
        </div>
        <label>
          Observação
          <textarea maxLength={5000} rows={2} value={a.observacao} onChange={(e) => setA({ ...a, observacao: e.target.value })} />
        </label>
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
            Salvar ativo
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Cadastro de ativos para o técnico: patrimônio, responsável, garantia e chamados. */
export function TelaAtivos({
  ativos,
  chamados,
  agora,
  modo,
  onAbrirChamado,
  onSalvar,
}: {
  ativos: Ativo[];
  chamados: Chamado[];
  agora: Date;
  modo: Escopo;
  onAbrirChamado: (id: string) => void;
  onSalvar: (lista: Ativo[], detalhe: string) => void;
}) {
  const [termo, setTermo] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);
  const [editando, setEditando] = useState<Ativo | null>(null);
  // Busca com debounce (~200 ms): ativos não têm teto de exibição.
  const termoBusca = useValorAtrasado(termo, 200, (v) => v.trim() === '');
  const lista = useMemo(() => buscarAtivos(ativos, termoBusca), [ativos, termoBusca]);
  const emUso = ativos.filter((a) => a.situacao === 'em_uso').length;
  const vencendo = ativos.filter((a) => a.situacao !== 'baixado' && estadoGarantia(a, agora) === 'vencendo').length;
  const vencidas = ativos.filter((a) => a.situacao !== 'baixado' && estadoGarantia(a, agora) === 'vencida').length;
  const reincidentes = ativosProblematicos(ativos, chamados);

  const novo = (): Ativo => ({
    id: `at-${Date.now().toString(36)}`,
    patrimonio: proximoPatrimonio(ativos),
    tipo: 'Notebook',
    modelo: '',
    numeroSerie: '',
    responsavel: '',
    departamento: 'Administrativo',
    garantiaAte: '',
    situacao: 'em_uso',
    observacao: '',
  });

  return (
    <>
      <header className="cabecalho">
        <div>
          <TituloComSelo titulo="Ativos" rotuloSelo={modo === 'demo' ? 'Demo' : 'Conta real'} explicacao={modo === 'demo' ? 'Demonstração: o cadastro de ativos fica neste navegador, com dados de exemplo.' : 'Os ativos ficam salvos na sua conta: o cadastro aparece em qualquer aparelho em que você entrar.'} />
          <p className="texto-suave">Equipamentos com patrimônio, responsável e garantia — e todos os chamados de cada um.</p>
        </div>
        <div className="cabecalho-acoes">
          <button type="button" className="botao-primario" onClick={() => setEditando(novo())}>
            <Plus size={16} className="icone" /> Novo ativo
          </button>
        </div>
      </header>

      <dl className="faixa-sla-numeros faixa-ativos">
        <div>
          <dt>Em uso</dt>
          <dd>{emUso}</dd>
        </div>
        <div>
          <dt>Garantia vencendo (60 dias)</dt>
          <dd className={vencendo ? 'texto-alerta' : ''}>{vencendo}</dd>
        </div>
        <div>
          <dt>Garantia vencida</dt>
          <dd>{vencidas}</dd>
        </div>
        <div>
          <dt>Com 2+ chamados</dt>
          <dd className={reincidentes.length ? 'texto-perigo' : ''}>{reincidentes.length}</dd>
        </div>
      </dl>

      <section className="filtros">
        <label className="campo-busca">
          <Search size={16} aria-hidden="true" />
          <input maxLength={120}
            type="search"
            aria-label="Buscar ativo"
            placeholder="Patrimônio, modelo ou pessoa"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
          />
        </label>
      </section>

      {lista.length === 0 ? (
        <section className="painel">
          <EstadoVazio
            icone={Boxes}
            titulo={ativos.length ? 'Nenhum ativo encontrado' : 'Nenhum ativo cadastrado'}
            acao={{ rotulo: 'Cadastrar ativo', onClick: () => setEditando(novo()), icone: Plus }}
          />
        </section>
      ) : (
        <ul className="lista-ativos">
          {lista.map((a) => {
            const doAtivo = chamadosDoAtivo(chamados, a.id);
            const expandido = aberto === a.id;
            return (
              <li key={a.id} className={`painel ativo-item${expandido ? ' expandido' : ''}`} data-testid="ativo">
                <button type="button" className="ativo-linha" aria-expanded={expandido} onClick={() => setAberto(expandido ? null : a.id)}>
                  <span className="mono ativo-patrimonio">{a.patrimonio}</span>
                  <span className="ativo-modelo">
                    <strong>{a.modelo}</strong>
                    <span className="visualmente-oculto"> · </span>
                    <small className="texto-suave">
                      {a.tipo} · {a.responsavel} · {a.departamento}
                    </small>
                  </span>
                  <SeloGarantia ativo={a} agora={agora} />
                  <span className="ativo-contagem" title="Chamados vinculados">
                    <Ticket size={14} aria-hidden="true" /> {doAtivo.length}
                  </span>
                  <ChevronRight size={18} className="ativo-seta" aria-hidden="true" />
                </button>
                {expandido && (
                  <div className="ativo-detalhe">
                    <dl className="detalhes detalhes-compactos">
                      <div>
                        <dt>Situação</dt>
                        <dd>{ROTULO_SITUACAO_ATIVO[a.situacao]}</dd>
                      </div>
                      <div>
                        <dt>Nº de série</dt>
                        <dd className="mono">{a.numeroSerie || '—'}</dd>
                      </div>
                      <div>
                        <dt>Garantia até</dt>
                        <dd>{a.garantiaAte ? a.garantiaAte.split('-').reverse().join('/') : '—'}</dd>
                      </div>
                      {a.observacao && (
                        <div>
                          <dt>Observação</dt>
                          <dd>{a.observacao}</dd>
                        </div>
                      )}
                    </dl>
                    <h3 className="subtitulo">Histórico de chamados</h3>
                    <HistoricoAtivo chamados={doAtivo} onAbrir={onAbrirChamado} />
                    <button type="button" className="botao-secundario botao-pequeno" onClick={() => setEditando(a)}>
                      <Pencil size={14} className="icone" /> Editar ativo
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editando && (
        <EditorAtivo
          inicial={editando}
          existentes={ativos}
          onFechar={() => setEditando(null)}
          onSalvar={(a) => {
            const existe = ativos.some((x) => x.id === a.id);
            onSalvar(existe ? ativos.map((x) => (x.id === a.id ? a : x)) : [a, ...ativos], `${existe ? 'editou' : 'cadastrou'} o ativo ${a.patrimonio}`);
            setEditando(null);
          }}
        />
      )}
    </>
  );
}

/** "Meus equipamentos": o que está com o solicitante, garantia e chamados de cada item. */
export function MeusEquipamentos({
  ativos,
  chamados,
  usuario,
  agora,
  modo,
  onAbrirChamado,
  onNovoChamado,
}: {
  ativos: Ativo[];
  chamados: Chamado[];
  usuario: Usuario;
  agora: Date;
  modo: Escopo;
  onAbrirChamado: (id: string) => void;
  onNovoChamado: (ativoId: string) => void;
}) {
  const meus = ativosDoResponsavel(ativos, usuario.nome);
  return (
    <div className="sol-inicio">
      <header className="cabecalho">
        <div>
          <h1>Meus equipamentos</h1>
          <p className="texto-suave">O que está registrado no seu nome. Se algo estiver errado, avise a TI.</p>
        </div>
      </header>
      {meus.length === 0 ? (
        <section className="painel">
          <EstadoVazio
            icone={Laptop}
            titulo="Nenhum equipamento no seu nome"
            texto={
              modo !== 'demo'
                ? 'Quando a TI registrar um notebook, monitor ou celular para você, ele aparece aqui.'
                : 'Quando a TI registrar um notebook, monitor ou celular para você, ele aparece aqui.'
            }
          />
        </section>
      ) : (
        <ul className="meus-equipamentos">
          {meus.map((a) => {
            const doAtivo = chamadosDoAtivo(chamados, a.id);
            return (
              <li key={a.id} className="painel equipamento-cartao" data-testid="meu-equipamento">
                <div className="equipamento-topo">
                  <span className="servico-icone" aria-hidden="true">
                    <Laptop size={20} />
                  </span>
                  <div className="equipamento-titulo">
                    <strong>{a.modelo}</strong>
                    <span className="visualmente-oculto"> · </span>
                    <small className="texto-suave">
                      {a.tipo} · número do equipamento: <span className="mono">{a.patrimonio}</span>
                    </small>
                  </div>
                  <SeloGarantia ativo={a} agora={agora} />
                </div>
                <p className="texto-suave equipamento-linha">
                  {doAtivo.length === 0
                    ? 'Nenhum chamado sobre este equipamento.'
                    : `${doAtivo.length} ${doAtivo.length === 1 ? 'chamado' : 'chamados'} · último: ${ROTULO_STATUS_SIMPLES[doAtivo[0].status].toLowerCase()}`}
                </p>
                {doAtivo.length > 0 && <HistoricoAtivo chamados={doAtivo} onAbrir={onAbrirChamado} />}
                <button type="button" className="botao-secundario botao-pequeno" onClick={() => onNovoChamado(a.id)}>
                  <Plus size={14} className="icone" /> Abrir chamado sobre ele
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
