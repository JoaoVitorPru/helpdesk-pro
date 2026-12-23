import { useState } from 'react';
import { CalendarClock, CalendarPlus, Pause, Play, RotateCcw, Trash } from 'lucide-react';
import {
  META_PRIMEIRA_RESPOSTA_HORAS,
  PRIORIDADES,
  ROTULO_PRIORIDADE,
  SLA_HORAS,
  formatarDuracao,
  prazoSla,
  type Chamado,
  type PoliticaSla,
} from '../lib/domain';
import {
  EXPEDIENTE_PADRAO,
  NOMES_DIAS,
  chaveData,
  dataDaChave,
  descreverExpediente,
  ehHorarioUtil,
  formatarHoraMinutos,
  proximoInicioExpediente,
  rotuloRetomada,
  validarExpediente,
  type Feriado,
} from '../lib/expediente';

const paraHora = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const deHora = (v: string) => {
  const [h, m] = v.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

const ROTULO_TIPO: Record<Feriado['tipo'], string> = {
  nacional: 'Nacional',
  facultativo: 'Ponto facultativo',
  personalizado: 'Da empresa',
};

/** Configuração do calendário de atendimento: modo do SLA, expediente e feriados. */
export function TelaExpediente({
  politica,
  agora,
  onSalvar,
}: {
  politica: PoliticaSla;
  chamados: Chamado[];
  agora: Date;
  onSalvar: (p: PoliticaSla, detalhe: string) => void;
}) {
  const [p, setP] = useState<PoliticaSla>(politica);
  const [novaData, setNovaData] = useState('');
  const [novoNome, setNovoNome] = useState('');
  const [erro, setErro] = useState('');
  const alterado = JSON.stringify(p) !== JSON.stringify(politica);
  const exp = p.expediente;
  const noExpediente = ehHorarioUtil(agora, exp);
  const anos = [...new Set(exp.feriados.map((f) => f.data.slice(0, 4)))].sort();

  function setExp(parcial: Partial<typeof exp>) {
    setP((x) => ({ ...x, expediente: { ...x.expediente, ...parcial } }));
  }

  function alternarDia(d: number) {
    setExp({ dias: exp.dias.includes(d) ? exp.dias.filter((x) => x !== d) : [...exp.dias, d].sort() });
  }

  function adicionarFeriado(e: React.FormEvent) {
    e.preventDefault();
    if (!dataDaChave(novaData)) return setErro('Escolha a data do feriado.');
    if (novoNome.trim().length < 3) return setErro('Dê um nome ao feriado (ex.: Aniversário da cidade).');
    if (exp.feriados.some((f) => f.data === novaData)) return setErro('Já existe um feriado nessa data.');
    setExp({
      feriados: [...exp.feriados, { data: novaData, nome: novoNome.trim(), tipo: 'personalizado' as const, ativo: true }].sort((a, b) =>
        a.data.localeCompare(b.data),
      ),
    });
    setNovaData('');
    setNovoNome('');
    setErro('');
  }

  function salvar() {
    const problema = validarExpediente(exp);
    if (problema) {
      setErro(problema);
      return;
    }
    setErro('');
    onSalvar(p, `${p.modo === 'comercial' ? 'SLA em horário comercial' : 'SLA 24×7'} · ${descreverExpediente(exp)} · ${exp.feriados.filter((f) => f.ativo).length} feriados ativos`);
  }

  // Exemplo vivo: um chamado de cada prioridade aberto agora.
  const exemplo = (prioridade: (typeof PRIORIDADES)[number]) =>
    prazoSla({ prioridade, criadoEm: agora.toISOString() }, p).toLocaleString('pt-BR', {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Expediente e SLA</h1>
          <p className="texto-suave">Quando o relógio do SLA corre e quando ele pausa. Vale para o dashboard, o detalhe e as notificações.</p>
        </div>
        <div className="cabecalho-acoes">
          <button type="button" className="botao-secundario" onClick={() => setP({ ...p, expediente: EXPEDIENTE_PADRAO })}>
            <RotateCcw size={16} className="icone" /> Padrão
          </button>
          <button type="button" className="botao-primario" disabled={!alterado} onClick={salvar}>
            Salvar
          </button>
        </div>
      </header>

      <section className={`faixa-sla faixa-sla-${noExpediente ? 'correndo' : 'pausado'}`} aria-live="polite">
        <div className="faixa-sla-relogio">
          <span className={`faixa-sla-estado ${noExpediente ? 'correndo' : 'pausado'}`}>
            {noExpediente ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
            {noExpediente ? 'Agora: dentro do expediente' : 'Agora: fora do expediente'}
          </span>
          <span className="texto-suave">
            {descreverExpediente(exp)}
            {!noExpediente && ` · volta ${rotuloRetomada(proximoInicioExpediente(agora, exp), agora)}`}
          </span>
        </div>
      </section>

      <div className="grade-2">
        <div className="coluna">
          <section className="painel">
            <h2>SLA de resolução</h2>
            <div className="opcoes-modo" role="radiogroup" aria-label="Como o SLA de resolução conta o tempo">
              <label className={`opcao-modo${p.modo === 'corrido' ? ' ativo' : ''}`}>
                <input type="radio" name="modo-sla" checked={p.modo === 'corrido'} onChange={() => setP({ ...p, modo: 'corrido' })} />
                <strong>24×7 corrido</strong>
                <small>Conta noite, fim de semana e feriado. Para quem tem plantão.</small>
              </label>
              <label className={`opcao-modo${p.modo === 'comercial' ? ' ativo' : ''}`}>
                <input type="radio" name="modo-sla" checked={p.modo === 'comercial'} onChange={() => setP({ ...p, modo: 'comercial' })} />
                <strong>Só horário comercial</strong>
                <small>Pausa fora do expediente e nos feriados abaixo.</small>
              </label>
            </div>
            <p className="texto-suave">A <strong>primeira resposta</strong> é sempre medida em horas de expediente.</p>
          </section>

          <section className="painel">
            <h2>Expediente</h2>
            <div className="dias-semana" role="group" aria-label="Dias de atendimento">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <label key={d} className={`dia${exp.dias.includes(d) ? ' ativo' : ''}`}>
                  <input type="checkbox" checked={exp.dias.includes(d)} onChange={() => alternarDia(d)} />
                  {NOMES_DIAS[d].slice(0, 3)}
                </label>
              ))}
            </div>
            <div className="grade-form">
              <label>
                Início
                <input type="time" value={paraHora(exp.inicio)} onChange={(e) => setExp({ inicio: deHora(e.target.value) })} />
              </label>
              <label>
                Fim
                <input type="time" value={paraHora(exp.fim)} onChange={(e) => setExp({ fim: deHora(e.target.value) })} />
              </label>
            </div>
            {erro && (
              <p className="erro" role="alert">
                {erro}
              </p>
            )}
          </section>

          <section className="painel">
            <h2>Metas e prazos de exemplo</h2>
            <p className="texto-suave">Se um chamado fosse aberto agora, com a configuração acima:</p>
            <div className="tabela-wrap">
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Prioridade</th>
                    <th>1ª resposta</th>
                    <th>Resolução</th>
                    <th>Venceria em</th>
                  </tr>
                </thead>
                <tbody>
                  {[...PRIORIDADES].reverse().map((pr) => (
                    <tr key={pr}>
                      <td>{ROTULO_PRIORIDADE[pr]}</td>
                      <td>{formatarDuracao(META_PRIMEIRA_RESPOSTA_HORAS[pr])} úteis</td>
                      <td>
                        {SLA_HORAS[pr]}h{p.modo === 'comercial' ? ' úteis' : ''}
                      </td>
                      <td>{exemplo(pr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="coluna">
          <section className="painel">
            <h2>
              <CalendarClock size={16} className="icone" aria-hidden="true" /> Feriados
            </h2>
            <p className="texto-suave">
              Nacionais de {anos.join(' e ')} já cadastrados. Carnaval e Corpus Christi são pontos facultativos: ligue se a
              equipe não trabalha.
            </p>
            {anos.map((ano) => (
              <div key={ano} className="feriados-ano">
                <h3 className="subtitulo">{ano}</h3>
                <ul className="feriados">
                  {exp.feriados
                    .filter((f) => f.data.startsWith(ano))
                    .map((f) => {
                      const d = dataDaChave(f.data);
                      return (
                        <li key={f.data} className={f.ativo ? '' : 'inativo'}>
                          <label className="interruptor">
                            <input
                              type="checkbox"
                              role="switch"
                              checked={f.ativo}
                              aria-label={`${f.nome} (${f.data})`}
                              onChange={() => setExp({ feriados: exp.feriados.map((x) => (x.data === f.data ? { ...x, ativo: !x.ativo } : x)) })}
                            />
                            <span aria-hidden="true" />
                          </label>
                          <span className="feriado-data mono">{d ? `${f.data.slice(8, 10)}/${f.data.slice(5, 7)}` : f.data}</span>
                          <span className="feriado-nome">
                            {f.nome}
                            <small className="texto-suave">
                              {ROTULO_TIPO[f.tipo]}
                              {d ? ` · ${NOMES_DIAS[d.getDay()].toLowerCase()}` : ''}
                            </small>
                          </span>
                          {f.tipo === 'personalizado' && (
                            <button
                              type="button"
                              className="botao-icone-claro"
                              aria-label={`Remover ${f.nome}`}
                              onClick={() => setExp({ feriados: exp.feriados.filter((x) => x.data !== f.data) })}
                            >
                              <Trash size={15} />
                            </button>
                          )}
                        </li>
                      );
                    })}
                </ul>
              </div>
            ))}
            <form className="form-feriado" onSubmit={adicionarFeriado}>
              <h3 className="subtitulo">Feriado da empresa ou municipal</h3>
              <div className="grade-form">
                <label>
                  Data
                  <input type="date" value={novaData} min={chaveData(new Date(agora.getFullYear(), 0, 1))} onChange={(e) => setNovaData(e.target.value)} />
                </label>
                <label>
                  Nome
                  <input maxLength={200} value={novoNome} onChange={(e) => setNovoNome(e.target.value)} placeholder="Ex.: Aniversário de Joinville" />
                </label>
              </div>
              <button type="submit" className="botao-secundario botao-pequeno">
                <CalendarPlus size={14} className="icone" /> Adicionar
              </button>
            </form>
            <p className="texto-suave">Expediente atual: {formatarHoraMinutos(exp.inicio)} às {formatarHoraMinutos(exp.fim)}.</p>
          </section>
        </div>
      </div>
    </>
  );
}
