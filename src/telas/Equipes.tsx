import { useMemo, useState } from 'react';
import { ArrowRightLeft, ChevronRight, Pencil, Plus, Users } from 'lucide-react';
import { CATEGORIAS, estadoSla, ordenarChamados, type Categoria, type Chamado } from '../lib/domain';
import {
  cargaPorEquipe,
  equipeDoChamado,
  filaDaEquipe,
  validarEquipe,
  type AtribuicaoEquipe,
  type Equipe,
} from '../lib/equipes';
import type { Tecnico } from '../lib/repositorio';
import { BadgePrioridade, BadgeSla, BadgeStatus, EstadoVazio, Modal, TituloComSelo } from '../componentes';
import type { Escopo } from '../lib/operacao';
import type { ConfigRoteamento } from '../lib/fila';
import { ConfigRoteamentoSecao } from './Fila';

type Aba = 'carga' | 'fila' | 'cadastro';

/** Seletor + motivo para transferir um chamado de equipe (usado aqui e no detalhe do chamado). */
export function TransferirEquipe({
  chamado,
  equipes,
  atribuicoes,
  onTransferir,
  compacto = false,
}: {
  chamado: Chamado;
  equipes: Equipe[];
  atribuicoes: AtribuicaoEquipe[];
  onTransferir: (paraId: string, motivo: string) => string | null;
  compacto?: boolean;
}) {
  const atual = equipeDoChamado(chamado, equipes, atribuicoes);
  const [para, setPara] = useState('');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const historico = atribuicoes.find((a) => a.chamadoId === chamado.id)?.historico ?? [];
  const nome = (id: string | null) => equipes.find((e) => e.id === id)?.nome ?? 'fila padrão';

  return (
    <div className="transferir-equipe">
      <p className="transferir-atual">
        Fila atual: <strong>{atual?.nome ?? 'sem equipe'}</strong>
        {!atribuicoes.some((a) => a.chamadoId === chamado.id) && <span className="texto-suave"> (pela categoria)</span>}
      </p>
      <form
        className={compacto ? 'transferir-form transferir-form-compacto' : 'transferir-form'}
        onSubmit={(e) => {
          e.preventDefault();
          const r = onTransferir(para, motivo);
          if (r) setErro(r);
          else {
            setErro('');
            setPara('');
            setMotivo('');
          }
        }}
      >
        <label>
          Transferir para
          <select value={para} onChange={(e) => setPara(e.target.value)} aria-label={`Transferir ${chamado.codigo} para a equipe`}>
            <option value="">Escolha a equipe…</option>
            {equipes
              .filter((e) => e.id !== atual?.id)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome}
                </option>
              ))}
          </select>
        </label>
        <label>
          Motivo
          <input maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: é problema de rede" />
        </label>
        <button type="submit" className="botao-secundario" disabled={!para}>
          <ArrowRightLeft size={16} className="icone" /> Transferir
        </button>
      </form>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {historico.length > 0 && (
        <ol className="transferir-historico" aria-label="Histórico de equipes">
          {historico.map((h, i) => (
            <li key={i}>
              {h.de ? `${nome(h.de)} → ` : ''}
              <strong>{nome(h.para)}</strong> · {h.por} · {new Date(h.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
              {h.motivo && <span className="texto-suave"> — {h.motivo}</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function EditorEquipe({
  inicial,
  existentes,
  tecnicos,
  onSalvar,
  onFechar,
}: {
  inicial: Equipe;
  existentes: Equipe[];
  tecnicos: Tecnico[];
  onSalvar: (e: Equipe) => void;
  onFechar: () => void;
}) {
  const [e, setE] = useState(inicial);
  const [erro, setErro] = useState('');
  const nomes = [...new Set([...tecnicos.map((t) => t.nome), ...e.membros])];
  const alternar = <T,>(lista: T[], v: T) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);
  return (
    <Modal titulo={existentes.some((x) => x.id === e.id) ? 'Editar equipe' : 'Nova equipe'} onFechar={onFechar}>
      <form
        className="form-config"
        onSubmit={(ev) => {
          ev.preventDefault();
          const r = validarEquipe(e, existentes);
          if (r) setErro(r);
          else onSalvar({ ...e, nome: e.nome.trim(), descricao: e.descricao.trim() });
        }}
      >
        <label>
          Nome
          <input maxLength={200} value={e.nome} onChange={(ev) => setE({ ...e, nome: ev.target.value })} />
        </label>
        <label>
          Descrição
          <input maxLength={200} value={e.descricao} onChange={(ev) => setE({ ...e, descricao: ev.target.value })} />
        </label>
        <fieldset className="grupo-checks">
          <legend>Categorias que caem nesta fila</legend>
          {CATEGORIAS.map((c: Categoria) => (
            <label key={c} className="check">
              <input type="checkbox" checked={e.categorias.includes(c)} onChange={() => setE({ ...e, categorias: alternar(e.categorias, c) })} />
              {c}
            </label>
          ))}
        </fieldset>
        <fieldset className="grupo-checks">
          <legend>Técnicos</legend>
          {nomes.length === 0 && <p className="texto-suave">Nenhum técnico cadastrado ainda.</p>}
          {nomes.map((n) => (
            <label key={n} className="check">
              <input type="checkbox" checked={e.membros.includes(n)} onChange={() => setE({ ...e, membros: alternar(e.membros, n) })} />
              {n}
            </label>
          ))}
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
            Salvar equipe
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Equipes e filas: carga por equipe, fila filtrável com transferência e cadastro. */
export function TelaEquipes({
  equipes,
  atribuicoes,
  chamados,
  tecnicos,
  agora,
  modo,
  onTransferir,
  onSalvarEquipes,
  onAbrirChamado,
  roteamento,
  onSalvarRoteamento,
}: {
  equipes: Equipe[];
  atribuicoes: AtribuicaoEquipe[];
  chamados: Chamado[];
  tecnicos: Tecnico[];
  agora: Date;
  modo: Escopo;
  onTransferir: (chamado: Chamado, paraId: string, motivo: string) => string | null;
  onSalvarEquipes: (lista: Equipe[], detalhe: string) => void;
  onAbrirChamado: (id: string) => void;
  roteamento: ConfigRoteamento;
  onSalvarRoteamento: (config: ConfigRoteamento, detalhe: string) => void;
}) {
  const [aba, setAba] = useState<Aba>('carga');
  const [filtro, setFiltro] = useState<string | null>(null);
  const [transferindo, setTransferindo] = useState<Chamado | null>(null);
  const [editando, setEditando] = useState<Equipe | null>(null);
  const carga = useMemo(() => cargaPorEquipe(chamados, equipes, atribuicoes, agora), [chamados, equipes, atribuicoes, agora]);
  const ativos = chamados.filter((c) => c.status === 'aberto' || c.status === 'em_atendimento' || c.status === 'aguardando_solicitante');
  // Mesma ordem da fila principal (SLA mais perto primeiro) e teto de
  // exibição: 500 ativos não viram 500 cartões.
  const filaOrdenada = ordenarChamados(filaDaEquipe(ativos, filtro, equipes, atribuicoes), 'sla', agora);
  const [limiteFila, setLimiteFila] = useState(50);
  const fila = filaOrdenada.slice(0, limiteFila);

  return (
    <>
      <header className="cabecalho">
        <div>
          <TituloComSelo titulo="Equipes e filas" rotuloSelo={modo === 'demo' ? 'Demo' : 'Conta real'} explicacao={modo === 'demo' ? 'Demonstração: equipes e atribuições ficam neste navegador, com dados de exemplo.' : 'Equipes e atribuições ficam salvas na sua conta e valem em qualquer aparelho.'} />
          <p className="texto-suave">
            Cada chamado cai na fila da equipe da sua categoria. Transfira quando for de outra equipe — o motivo fica no histórico.
          </p>
        </div>
      </header>
      <div className="abas" role="group" aria-label="Equipes">
        <button type="button" aria-pressed={aba === 'carga'} className={aba === 'carga' ? 'ativo' : ''} onClick={() => setAba('carga')}>
          Carga por equipe
        </button>
        <button type="button" aria-pressed={aba === 'fila'} className={aba === 'fila' ? 'ativo' : ''} onClick={() => setAba('fila')}>
          Fila
        </button>
        <button type="button" aria-pressed={aba === 'cadastro'} className={aba === 'cadastro' ? 'ativo' : ''} onClick={() => setAba('cadastro')}>
          Cadastro
        </button>
      </div>

      {aba === 'carga' && (
        <ul className="grade-equipes">
          {carga.map((c) => (
            <li key={c.equipe.id} className="painel cartao-equipe" data-testid="carga-equipe">
              <h2>{c.equipe.nome}</h2>
              <dl className="carga-numeros">
                <div>
                  <dt>Ativos</dt>
                  <dd>{c.abertos}</dd>
                </div>
                <div>
                  <dt>Aguardando solicitante</dt>
                  <dd>{c.aguardando}</dd>
                </div>
                <div>
                  <dt>Vencidos</dt>
                  <dd className={c.vencidos > 0 ? 'texto-perigo' : ''}>{c.vencidos}</dd>
                </div>
                <div>
                  <dt>Sem técnico</dt>
                  <dd>{c.semTecnico}</dd>
                </div>
              </dl>
              <table className="tabela tabela-compacta">
                <caption className="visualmente-oculto">Carga por técnico em {c.equipe.nome}</caption>
                <thead>
                  <tr>
                    <th scope="col">Técnico</th>
                    <th scope="col">Ativos</th>
                    <th scope="col">Vencidos</th>
                  </tr>
                </thead>
                <tbody>
                  {c.porTecnico.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="texto-suave">
                        Nenhum técnico na equipe.
                      </td>
                    </tr>
                  ) : (
                    c.porTecnico.map((t) => (
                      <tr key={t.tecnico}>
                        <td>{t.tecnico}</td>
                        <td>{t.abertos}</td>
                        <td className={t.vencidos > 0 ? 'texto-perigo' : ''}>{t.vencidos}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              <button
                type="button"
                className="botao-secundario"
                onClick={() => {
                  setFiltro(c.equipe.id);
                  setAba('fila');
                }}
              >
                Ver fila <ChevronRight size={16} className="icone" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {aba === 'fila' && (
        <>
          <div className="filtros-salvos" role="group" aria-label="Filtrar por equipe">
            <span className={`chip ${filtro === null ? 'ativo' : ''}`}>
              <button type="button" aria-pressed={filtro === null} onClick={() => setFiltro(null)}>
                Todas<span className="chip-contador">{ativos.length}</span>
              </button>
            </span>
            {equipes.map((e) => (
              <span key={e.id} className={`chip ${filtro === e.id ? 'ativo' : ''}`}>
                <button type="button" aria-pressed={filtro === e.id} onClick={() => setFiltro(e.id)}>
                  {e.nome}
                  <span className="chip-contador">{filaDaEquipe(ativos, e.id, equipes, atribuicoes).length}</span>
                </button>
              </span>
            ))}
          </div>
          {fila.length === 0 ? (
            <section className="painel">
              <EstadoVazio icone={Users} titulo="Fila vazia" texto="Nenhum chamado ativo nesta equipe." />
            </section>
          ) : (
            <ul className="lista-fila-equipe">
              {fila.map((c) => (
                <li key={c.id} className="painel item-fila-equipe" data-testid="fila-equipe-item">
                  <button type="button" className="item-fila-equipe-abrir" onClick={() => onAbrirChamado(c.id)}>
                    <span className="mono">{c.codigo}</span>
                    <strong>{c.titulo}</strong>
                    <span className="item-fila-equipe-badges">
                      <BadgeStatus status={c.status} />
                      <BadgePrioridade prioridade={c.prioridade} />
                      {estadoSla(c, agora) !== 'dentro' && <BadgeSla chamado={c} agora={agora} />}
                    </span>
                    <small className="texto-suave">
                      {equipeDoChamado(c, equipes, atribuicoes)?.nome} · {c.tecnico ?? 'sem técnico'} · {c.categoria}
                    </small>
                  </button>
                  <button type="button" className="botao-secundario" onClick={() => setTransferindo(c)} aria-label={`Transferir ${c.codigo}`}>
                    <ArrowRightLeft size={16} className="icone" /> Transferir
                  </button>
                </li>
              ))}
            </ul>
          )}
          {filaOrdenada.length > fila.length && (
            <button type="button" className="botao-secundario" onClick={() => setLimiteFila((n) => n + 50)}>
              Mostrar mais ({filaOrdenada.length - fila.length} restantes)
            </button>
          )}
        </>
      )}

      {aba === 'cadastro' && (
        <>
          <div className="acoes-topo">
            <button
              type="button"
              className="botao-primario"
              onClick={() => setEditando({ id: `eq-${Date.now().toString(36)}`, nome: '', descricao: '', categorias: [], membros: [] })}
            >
              <Plus size={16} className="icone" /> Nova equipe
            </button>
          </div>
          <ul className="lista-config">
            {equipes.map((e) => (
              <li key={e.id} className="painel cartao-config">
                <div className="cartao-config-topo">
                  <h2>{e.nome}</h2>
                  <div className="cartao-config-acoes">
                    <button type="button" className="botao-icone-claro" aria-label={`Editar ${e.nome}`} onClick={() => setEditando(e)}>
                      <Pencil size={16} />
                    </button>
                  </div>
                </div>
                <p className="texto-suave">{e.descricao}</p>
                <p className="cartao-config-tags">
                  {e.categorias.map((c) => (
                    <span key={c} className="badge">
                      {c}
                    </span>
                  ))}
                </p>
                <p className="texto-suave">Técnicos: {e.membros.length ? e.membros.join(', ') : 'nenhum ainda'}</p>
              </li>
            ))}
          </ul>
        </>
      )}

      <ConfigRoteamentoSecao config={roteamento} tecnicos={tecnicos} onSalvar={onSalvarRoteamento} />
      {transferindo && (
        <Modal titulo={`Transferir ${transferindo.codigo}`} onFechar={() => setTransferindo(null)}>
          <TransferirEquipe
            chamado={transferindo}
            equipes={equipes}
            atribuicoes={atribuicoes}
            onTransferir={(para, motivo) => {
              const erro = onTransferir(transferindo, para, motivo);
              if (!erro) setTransferindo(null);
              return erro;
            }}
          />
        </Modal>
      )}
      {editando && (
        <EditorEquipe
          inicial={editando}
          existentes={equipes}
          tecnicos={tecnicos}
          onFechar={() => setEditando(null)}
          onSalvar={(e) => {
            const existe = equipes.some((x) => x.id === e.id);
            onSalvarEquipes(existe ? equipes.map((x) => (x.id === e.id ? e : x)) : [...equipes, e], `${existe ? 'editou' : 'criou'} a equipe “${e.nome}”`);
            setEditando(null);
          }}
        />
      )}
    </>
  );
}
