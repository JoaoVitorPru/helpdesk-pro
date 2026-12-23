import { useState, type FormEvent } from 'react';
import { Clock3, Pencil, Plus, Trash } from 'lucide-react';
import type { Chamado } from '../lib/domain';
import {
  ROTULO_NIVEL,
  chaveMes,
  contratoDoCliente,
  formatarMinutos,
  minutosDoChamado,
  situacaoContrato,
  validarApontamento,
  validarContrato,
  type Apontamento,
  type Contrato,
  type SituacaoContrato,
} from '../lib/contratos';
import { ConfirmarModal, EstadoVazio, Modal } from '../componentes';
import type { Escopo } from '../lib/operacao';

const fmtData = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Barra de consumo do contrato, com o nível em texto (não só cor). */
export function BarraConsumo({ s }: { s: SituacaoContrato }) {
  const pct = Math.round(s.pct * 100);
  return (
    <div className={`consumo consumo-${s.nivel}`}>
      <div
        className="consumo-trilha"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, pct)}
        aria-label={`Consumo do contrato de ${s.contrato.cliente}`}
      >
        <span style={{ width: `${Math.min(100, pct)}%` }} />
        <i className="consumo-marca" style={{ left: '80%' }} aria-hidden="true" />
      </div>
      <p className="consumo-legenda">
        <strong>{pct}%</strong> · {formatarMinutos(s.usadoMin)} de {s.contrato.horasMes} h ·{' '}
        {s.saldoMin >= 0 ? `saldo ${formatarMinutos(s.saldoMin)}` : `excedente ${formatarMinutos(-s.saldoMin)}`}
        {s.nivel !== 'ok' && <span className={`badge consumo-badge-${s.nivel}`}>{ROTULO_NIVEL[s.nivel]}</span>}
      </p>
    </div>
  );
}

/** Apontamento de tempo dentro do detalhe do chamado (só técnico). */
export function PainelTempo({
  chamado,
  apontamentos,
  contratos,
  agora,
  onApontar,
}: {
  chamado: Chamado;
  apontamentos: Apontamento[];
  contratos: Contrato[];
  agora: Date;
  onApontar: (minutos: number, descricao: string) => void;
}) {
  const [minutos, setMinutos] = useState('');
  const [descricao, setDescricao] = useState('');
  const [erro, setErro] = useState('');
  const doChamado = apontamentos.filter((a) => a.chamadoCodigo === chamado.codigo);
  const contrato = contratoDoCliente(contratos, chamado.departamento);
  const s = contrato ? situacaoContrato(contrato, apontamentos, agora) : null;

  function enviar(e: FormEvent) {
    e.preventDefault();
    const m = Number(minutos);
    const problema = validarApontamento(m, descricao);
    if (problema) {
      setErro(problema);
      return;
    }
    onApontar(m, descricao);
    setMinutos('');
    setDescricao('');
    setErro('');
  }

  return (
    <section className="painel painel-tempo" aria-labelledby="titulo-tempo">
      <h2 id="titulo-tempo">
        <Clock3 size={16} className="icone" aria-hidden="true" /> Tempo gasto
        <span className="contador-inline">{formatarMinutos(minutosDoChamado(apontamentos, chamado.codigo))}</span>
      </h2>
      {s ? (
        <BarraConsumo s={s} />
      ) : (
        <p className="texto-suave">{chamado.departamento} não tem contrato de horas: o tempo fica registrado, sem saldo.</p>
      )}
      <form className="form-tempo" onSubmit={enviar} noValidate>
        <label>
          Minutos
          <input type="number" inputMode="numeric" min={1} max={720} step={1} value={minutos} onChange={(e) => setMinutos(e.target.value)} />
        </label>
        <label>
          O que foi feito
          <input maxLength={200} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: troca do cabo de rede" />
        </label>
        <button type="submit" className="botao-secundario">
          <Plus size={16} className="icone" /> Apontar
        </button>
      </form>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {doChamado.length > 0 && (
        <ul className="lista-apontamentos">
          {[...doChamado].reverse().map((a) => (
            <li key={a.id}>
              <strong>{formatarMinutos(a.minutos)}</strong> · {a.tecnico} · {fmtData(a.em)}
              <span className="texto-suave"> — {a.descricao}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EditorContrato({
  inicial,
  existentes,
  sugestoes,
  onSalvar,
  onFechar,
}: {
  inicial: Contrato;
  existentes: Contrato[];
  sugestoes: string[];
  onSalvar: (c: Contrato) => void;
  onFechar: () => void;
}) {
  const [c, setC] = useState(inicial);
  const [horas, setHoras] = useState(inicial.horasMes ? String(inicial.horasMes) : '');
  const [erro, setErro] = useState('');
  return (
    <Modal titulo={existentes.some((x) => x.id === c.id) ? 'Editar contrato' : 'Novo contrato'} onFechar={onFechar}>
      <form
        className="form-config"
        onSubmit={(e) => {
          e.preventDefault();
          const final = { ...c, cliente: c.cliente.trim(), horasMes: Number(horas.replace(',', '.')) };
          const r = validarContrato(final, existentes);
          if (r) setErro(r);
          else onSalvar(final);
        }}
      >
        <label>
          Cliente ou departamento
          <input maxLength={200} value={c.cliente} onChange={(e) => setC({ ...c, cliente: e.target.value })} list="clientes-contrato" />
          <datalist id="clientes-contrato">
            {sugestoes.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <label>
          Horas contratadas por mês
          <input maxLength={200} inputMode="decimal" value={horas} onChange={(e) => setHoras(e.target.value)} />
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
            Salvar contrato
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Contratos por cliente/departamento: horas do mês, saldo, alertas e apontamentos. */
export function TelaContratos({
  contratos,
  apontamentos,
  chamados,
  agora,
  modo,
  onSalvar,
  onAbrirChamado,
}: {
  contratos: Contrato[];
  apontamentos: Apontamento[];
  chamados: Chamado[];
  agora: Date;
  modo: Escopo;
  onSalvar: (lista: Contrato[], detalhe: string) => void;
  onAbrirChamado: (codigo: string) => void;
}) {
  const [editando, setEditando] = useState<Contrato | null>(null);
  const [excluindo, setExcluindo] = useState<Contrato | null>(null);
  const mes = chaveMes(agora);
  const doMes = apontamentos.filter((a) => chaveMes(new Date(a.em)) === mes).sort((a, b) => b.em.localeCompare(a.em));
  const situacoes = contratos.map((c) => situacaoContrato(c, apontamentos, agora)).sort((a, b) => b.pct - a.pct);
  const alertas = situacoes.filter((s) => s.nivel !== 'ok');
  const departamentos = [...new Set(chamados.map((c) => c.departamento))].sort();
  const nomeMes = agora.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Contratos e horas</h1>
          <p className="texto-suave">
            Horas contratadas por cliente ou departamento, consumidas pelo tempo apontado nos chamados. Alerta em 80% e 100% do mês.
          </p>
        </div>
        <div className="cabecalho-acoes">
          <button type="button" className="botao-primario" onClick={() => setEditando({ id: `ct-${Date.now().toString(36)}`, cliente: '', horasMes: 0 })}>
            <Plus size={16} className="icone" /> Novo contrato
          </button>
        </div>
      </header>
      {modo !== 'demo' && (
        <p className="aviso-simulacao">
          <strong>Neste navegador.</strong> Contratos e apontamentos ficam salvos aqui, como os cadastros da 4.0; cada apontamento também entra no
          histórico do chamado no banco.
        </p>
      )}
      {alertas.length > 0 && (
        <div className="alerta-consumo" role="status">
          {alertas.map((s) => (
            <p key={s.contrato.id}>
              <strong>{s.contrato.cliente}:</strong> {s.nivel === 'esgotado' ? 'horas do mês esgotadas' : 'passou de 80% das horas do mês'} (
              {Math.round(s.pct * 100)}%).
            </p>
          ))}
        </div>
      )}

      <h2 className="subtitulo-secao">Saldo de {nomeMes}</h2>
      {situacoes.length === 0 ? (
        <section className="painel">
          <EstadoVazio
            icone={Clock3}
            titulo="Nenhum contrato"
            texto="Cadastre as horas mensais de um cliente ou departamento para acompanhar o saldo."
            acao={{ rotulo: 'Cadastrar contrato', onClick: () => setEditando({ id: `ct-${Date.now().toString(36)}`, cliente: '', horasMes: 0 }), icone: Plus }}
          />
        </section>
      ) : (
        <ul className="grade-contratos">
          {situacoes.map((s) => (
            <li key={s.contrato.id} className="painel cartao-contrato" data-testid="contrato">
              <div className="cartao-config-topo">
                <h3>{s.contrato.cliente}</h3>
                <div className="cartao-config-acoes">
                  <button type="button" className="botao-icone-claro" aria-label={`Editar contrato de ${s.contrato.cliente}`} onClick={() => setEditando(s.contrato)}>
                    <Pencil size={16} />
                  </button>
                  <button type="button" className="botao-icone-claro" aria-label={`Excluir contrato de ${s.contrato.cliente}`} onClick={() => setExcluindo(s.contrato)}>
                    <Trash size={16} />
                  </button>
                </div>
              </div>
              <BarraConsumo s={s} />
            </li>
          ))}
        </ul>
      )}

      <section className="painel">
        <h2>Apontamentos do mês</h2>
        {doMes.length === 0 ? (
          <p className="texto-suave">Nenhum tempo apontado neste mês. Aponte no detalhe de um chamado (painel “Tempo gasto”).</p>
        ) : (
          <div className="tabela-wrap">
            <table className="tabela">
              <thead>
                <tr>
                  <th scope="col">Quando</th>
                  <th scope="col">Chamado</th>
                  <th scope="col">Cliente</th>
                  <th scope="col">Técnico</th>
                  <th scope="col">Tempo</th>
                  <th scope="col">O que foi feito</th>
                </tr>
              </thead>
              <tbody>
                {doMes.map((a) => (
                  <tr key={a.id}>
                    <td>{fmtData(a.em)}</td>
                    <td>
                      <button type="button" className="link-botao mono" onClick={() => onAbrirChamado(a.chamadoCodigo)}>
                        {a.chamadoCodigo}
                      </button>
                    </td>
                    <td>{a.departamento}</td>
                    <td>{a.tecnico}</td>
                    <td>{formatarMinutos(a.minutos)}</td>
                    <td>{a.descricao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editando && (
        <EditorContrato
          inicial={editando}
          existentes={contratos}
          sugestoes={departamentos}
          onFechar={() => setEditando(null)}
          onSalvar={(c) => {
            const existe = contratos.some((x) => x.id === c.id);
            onSalvar(existe ? contratos.map((x) => (x.id === c.id ? c : x)) : [...contratos, c], `${existe ? 'editou' : 'criou'} o contrato de ${c.cliente} (${c.horasMes} h/mês)`);
            setEditando(null);
          }}
        />
      )}
      {excluindo && (
        <ConfirmarModal
          titulo="Excluir contrato?"
          mensagem={
            <p>
              O contrato de <strong>{excluindo.cliente}</strong> sai da lista. Os apontamentos continuam registrados.
            </p>
          }
          rotuloConfirmar="Excluir contrato"
          onCancelar={() => setExcluindo(null)}
          onConfirmar={() => {
            onSalvar(contratos.filter((x) => x.id !== excluindo.id), `excluiu o contrato de ${excluindo.cliente}`);
            setExcluindo(null);
          }}
        />
      )}
    </>
  );
}
