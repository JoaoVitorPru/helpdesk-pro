import { useState } from 'react';
import { CalendarClock, MoonStar, Plus, Repeat } from 'lucide-react';
import type { Equipe } from '../lib/equipes';
import {
  horasPlantaoPorTecnico,
  novoTurno,
  plantonistaDaEquipe,
  proximosTurnos,
  trocarPlantao,
  turnoAtivo,
  validarTurno,
  type TurnoPlantao,
} from '../lib/plantao';
import type { Escopo } from '../lib/operacao';
import { Avatar, EstadoVazio, Modal } from '../componentes';

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const paraInputLocal = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function TelaPlantao({
  turnos,
  equipes,
  tecnicos,
  agora,
  podeGerenciar,
  modo,
  onSalvar,
}: {
  turnos: TurnoPlantao[];
  equipes: Equipe[];
  tecnicos: string[];
  agora: Date;
  podeGerenciar: boolean;
  modo: Escopo;
  onSalvar: (lista: TurnoPlantao[], detalhe: string) => void;
}) {
  const [criando, setCriando] = useState(false);
  const proximos = proximosTurnos(turnos, agora, 21);
  const carga = horasPlantaoPorTecnico(turnos, agora);
  const nomeEquipe = (id: string) => equipes.find((e) => e.id === id)?.nome ?? id;

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Escala de plantão</h1>
          <p className="texto-suave">
            Quem responde fora do expediente, por equipe. Chamado <strong>crítico ou alto</strong> aberto
            durante o plantão já nasce atribuído ao plantonista da equipe — ninguém precisa caçar quem
            está de plantão às 2h da manhã.
          </p>
        </div>
        {podeGerenciar && (
          <div className="cabecalho-acoes">
            <button className="botao-primario" onClick={() => setCriando(true)}>
              <Plus size={16} className="icone" aria-hidden="true" /> Novo turno
            </button>
          </div>
        )}
      </header>
      {modo !== 'demo' && (
        <p className="aviso-simulacao">
          Na conta real, a escala fica neste navegador por enquanto — a migração{' '}
          <code>supabase/v7.sql</code> leva para o banco quando for executada.
        </p>
      )}
      {!podeGerenciar && <p className="aviso-simulacao">Seu cargo vê a escala, mas não edita — somente leitura.</p>}

      <h2 className="painel-sub">
        <MoonStar size={16} className="icone" aria-hidden="true" /> De plantão agora
      </h2>
      <div className="grade-plantao-agora">
        {equipes.map((equipe) => {
          const turno = plantonistaDaEquipe(turnos, equipe.id, agora);
          const proximo = proximos.find((t) => t.equipeId === equipe.id && !turnoAtivo(t, agora));
          return (
            <section key={equipe.id} className="painel cartao-plantonista" aria-label={`Plantão de ${equipe.nome}`}>
              <span className="equipe-nome">{equipe.nome}</span>
              {turno ? (
                <>
                  <span className="quem">
                    <span className="ponto-plantao" aria-hidden="true" />
                    <Avatar nome={turno.tecnico} /> {turno.tecnico}
                  </span>
                  <span className="texto-suave">
                    Até {dataHora(turno.fim)}
                    {turno.trocadoCom ? ` · assumiu no lugar de ${turno.trocadoCom}` : ''}
                  </span>
                </>
              ) : (
                <>
                  <span className="quem">
                    <span className="ponto-plantao ponto-plantao-fora" aria-hidden="true" />
                    Ninguém agora
                  </span>
                  <span className="texto-suave">
                    {proximo
                      ? `Próximo: ${proximo.tecnico}, ${dataHora(proximo.inicio)}`
                      : 'Sem próximo turno escalado.'}{' '}
                    Chamado urgente neste horário fica na fila da equipe.
                  </span>
                </>
              )}
            </section>
          );
        })}
      </div>

      <section className="painel" aria-labelledby="titulo-proximos-turnos">
        <h2 id="titulo-proximos-turnos">
          <CalendarClock size={16} className="icone" aria-hidden="true" /> Próximos turnos
        </h2>
        {proximos.length === 0 ? (
          <EstadoVazio icone={CalendarClock} titulo="Nenhum turno escalado" texto="Monte a escala da semana para o urgente ter dono fora do expediente." />
        ) : (
          <ul className="lista-turnos">
            {proximos.map((t) => (
              <li key={t.id}>
                <span className="quando">
                  {dataHora(t.inicio)} → {dataHora(t.fim)}
                  {turnoAtivo(t, agora) && <span className="badge badge-problema-resolvido" style={{ marginLeft: 8 }}>agora</span>}
                </span>
                <span className="quem-turno">
                  <strong>{t.tecnico}</strong> · {nomeEquipe(t.equipeId)}
                  {t.trocadoCom ? <span className="texto-suave"> (trocou com {t.trocadoCom})</span> : null}
                  {t.observacao ? <span className="texto-suave"> · {t.observacao}</span> : null}
                </span>
                {podeGerenciar && (
                  <label>
                    <span className="texto-suave">
                      <Repeat size={14} className="icone" aria-hidden="true" /> Trocar com{' '}
                    </span>
                    <select
                      aria-label={`Trocar plantão de ${t.tecnico} (${nomeEquipe(t.equipeId)})`}
                      value=""
                      onChange={(e) => {
                        if (!e.target.value) return;
                        onSalvar(trocarPlantao(turnos, t.id, e.target.value), `${e.target.value} assumiu o plantão de ${t.tecnico} (${nomeEquipe(t.equipeId)})`);
                      }}
                    >
                      <option value="">escolher…</option>
                      {tecnicos.filter((x) => x !== t.tecnico).map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {carga.length > 0 && (
        <section className="painel" aria-labelledby="titulo-carga-plantao" style={{ marginTop: 16 }}>
          <h2 id="titulo-carga-plantao">Carga de plantão nos próximos 7 dias</h2>
          <ul className="lista-turnos">
            {carga.map((c) => (
              <li key={c.tecnico}>
                <span className="quem-turno">
                  <strong>{c.tecnico}</strong>
                </span>
                <span>
                  {c.horas.toLocaleString('pt-BR')}h em {c.turnos} {c.turnos === 1 ? 'turno' : 'turnos'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {criando && (
        <EditorTurno
          equipes={equipes}
          tecnicos={tecnicos}
          turnos={turnos}
          agora={agora}
          onFechar={() => setCriando(false)}
          onSalvar={(turno) => {
            onSalvar([...turnos, turno], `escalou ${turno.tecnico} (${nomeEquipe(turno.equipeId)})`);
            setCriando(false);
          }}
        />
      )}
    </>
  );
}

function EditorTurno({
  equipes,
  tecnicos,
  turnos,
  agora,
  onFechar,
  onSalvar,
}: {
  equipes: Equipe[];
  tecnicos: string[];
  turnos: TurnoPlantao[];
  agora: Date;
  onFechar: () => void;
  onSalvar: (turno: TurnoPlantao) => void;
}) {
  const inicioPadrao = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1, 18, 0);
  const [tecnico, setTecnico] = useState(tecnicos[0] ?? '');
  const [equipeId, setEquipeId] = useState(equipes[0]?.id ?? '');
  const [inicio, setInicio] = useState(paraInputLocal(inicioPadrao));
  const [fim, setFim] = useState(paraInputLocal(new Date(inicioPadrao.getTime() + 14 * 60 * 60 * 1000)));
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState('');

  return (
    <Modal titulo="Novo turno de plantão" onFechar={onFechar}>
      <form
        className="form-config"
        onSubmit={(e) => {
          e.preventDefault();
          const turno = novoTurno({
            tecnico,
            equipeId,
            inicio: new Date(inicio).toISOString(),
            fim: new Date(fim).toISOString(),
            observacao,
          });
          const problema = validarTurno(turno, turnos);
          if (problema) return setErro(problema);
          onSalvar(turno);
        }}
      >
        <div className="grade-form grade-form-2">
          <label>
            Técnico
            <select value={tecnico} onChange={(e) => setTecnico(e.target.value)}>
              {tecnicos.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Equipe
            <select value={equipeId} onChange={(e) => setEquipeId(e.target.value)}>
              {equipes.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.nome}
                </option>
              ))}
            </select>
          </label>
          <label>
            Começa
            <input type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} />
          </label>
          <label>
            Termina
            <input type="datetime-local" value={fim} onChange={(e) => setFim(e.target.value)} />
          </label>
        </div>
        <label>
          Observação (opcional)
          <input maxLength={200} value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: plantão do feriado" />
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
            Escalar plantão
          </button>
        </div>
      </form>
    </Modal>
  );
}
