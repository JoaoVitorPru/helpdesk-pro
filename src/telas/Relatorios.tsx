import { useMemo, useState } from 'react';
import { Download, Printer, Save } from 'lucide-react';
import { PERIODOS, ROTULO_PERIODO } from '../lib/domain';
import {
  BLOCOS,
  montarRelatorio,
  novaVisaoId,
  relatorioParaCsv,
  validarVisao,
  type BlocoRelatorio,
  type DadosRelatorio,
  type PeriodoRelatorio,
  type VisaoRelatorio,
} from '../lib/relatorios';
import { baixarCsv, dataParaNomeArquivo } from '../lib/util';
import { ConfirmarModal, SecaoRecolhivel, TituloComSelo } from '../componentes';
import type { Escopo } from '../lib/operacao';
import type { DadosOnda3 } from '../lib/onda3';
import { QualidadeVoz } from './Qualidade';

/** Relatórios personalizáveis: blocos + período, visões salvas, CSV e impressão/PDF. */
export function TelaRelatorios({
  dados,
  visoes,
  agora,
  modo,
  onSalvarVisoes,
  onExportado,
  dadosOnda3,
  empresaFiltro = 'todas',
  podeGerenciarLoop = false,
  onConcluirTarefaLoop,
  onAbrirChamado,
}: {
  dados: DadosRelatorio;
  visoes: VisaoRelatorio[];
  agora: Date;
  modo: Escopo;
  onSalvarVisoes: (lista: VisaoRelatorio[], detalhe: string) => void;
  onExportado: (formato: 'CSV' | 'impressão', nome: string) => void;
  dadosOnda3?: DadosOnda3;
  empresaFiltro?: string | 'todas';
  podeGerenciarLoop?: boolean;
  onConcluirTarefaLoop?: (id: string) => void;
  onAbrirChamado?: (id: string) => void;
}) {
  const [atual, setAtual] = useState<VisaoRelatorio>(() => visoes[0] ?? { id: novaVisaoId(agora), nome: '', blocos: ['resumo'], periodo: 'mes' });
  const [erro, setErro] = useState('');
  const [excluindo, setExcluindo] = useState<VisaoRelatorio | null>(null);
  const salva = visoes.find((v) => v.id === atual.id);
  const relatorio = useMemo(() => montarRelatorio(atual, dados, agora), [atual, dados, agora]);
  const alterada = !salva || JSON.stringify(salva) !== JSON.stringify(atual);

  function alternarBloco(id: BlocoRelatorio) {
    setAtual((v) => ({ ...v, blocos: v.blocos.includes(id) ? v.blocos.filter((b) => b !== id) : [...v.blocos, id] }));
  }

  function salvar(comoNova: boolean) {
    const v = comoNova ? { ...atual, id: novaVisaoId() } : atual;
    const r = validarVisao(v, visoes);
    if (r) {
      setErro(r);
      return;
    }
    setErro('');
    const final = { ...v, nome: v.nome.trim(), ...(v.periodo === 'personalizado' ? {} : { de: undefined, ate: undefined }) };
    const existe = visoes.some((x) => x.id === final.id);
    onSalvarVisoes(existe ? visoes.map((x) => (x.id === final.id ? final : x)) : [...visoes, final], `${existe ? 'atualizou' : 'salvou'} a visão de relatório “${final.nome}”`);
    setAtual(final);
  }

  function exportarCsv() {
    baixarCsv(`relatorio-${(atual.nome.trim() || 'personalizado').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'personalizado'}-${dataParaNomeArquivo(agora)}.csv`, relatorioParaCsv(relatorio));
    onExportado('CSV', relatorio.titulo);
  }

  const semBlocos = atual.blocos.length === 0;
  const periodoTexto = atual.periodo === 'personalizado' ? 'datas personalizadas' : ROTULO_PERIODO[atual.periodo].toLowerCase();

  return (
    <>
      <header className="cabecalho">
        <div>
          <TituloComSelo titulo="Relatórios personalizados" rotuloSelo={modo === 'demo' ? 'Demo' : 'Conta real'} explicacao={modo === 'demo' ? 'Demonstração: visões e números ficam neste navegador, com dados de exemplo.' : 'As visões salvas ficam na sua conta. Os números vêm dos chamados e cadastros da conta.'} />
        </div>
        <div className="cabecalho-acoes">
          <button type="button" className="botao-secundario" onClick={exportarCsv} disabled={semBlocos}>
            <Download size={16} className="icone" /> Exportar CSV
          </button>
          <button
            type="button"
            className="botao-secundario"
            disabled={semBlocos}
            onClick={() => {
              onExportado('impressão', relatorio.titulo);
              window.print();
            }}
          >
            <Printer size={16} className="icone" /> Imprimir / PDF
          </button>
        </div>
      </header>

      {dadosOnda3 && (
        <QualidadeVoz
          chamados={dados.chamados}
          dados={dadosOnda3}
          agora={agora}
          empresaFiltro={empresaFiltro}
          podeGerenciar={podeGerenciarLoop}
          onConcluirTarefa={onConcluirTarefaLoop}
          onAbrirChamado={onAbrirChamado}
        />
      )}

      <div className="relatorios-layout relatorios-v8">
        <div className="relatorio-montagem">
          {visoes.length > 0 && (
            <div className="visoes-salvas" role="group" aria-label="Visões salvas">
              <span className="texto-suave">Visões:</span>
              {visoes.map((v) => (
                <span key={v.id} className={`chip ${v.id === atual.id ? 'ativo' : ''}`}>
                  <button type="button" aria-pressed={v.id === atual.id} onClick={() => setAtual(v)}>
                    {v.nome}
                  </button>
                  <button type="button" className="chip-excluir" aria-label={`Excluir visão ${v.nome}`} onClick={() => setExcluindo(v)}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          <SecaoRecolhivel
            id="relatorios-montar"
            titulo="Montar relatório"
            resumo={`${atual.blocos.length} ${atual.blocos.length === 1 ? 'bloco' : 'blocos'} · ${periodoTexto}`}
            abertaInicial={visoes.length === 0}
          >
            <label>
              Nome da visão
              <input maxLength={200} value={atual.nome} onChange={(e) => setAtual({ ...atual, nome: e.target.value })} placeholder="Ex.: Reunião de segunda" />
            </label>
            <fieldset className="blocos-relatorio">
              <legend>Blocos</legend>
              {BLOCOS.map((b) => (
                <label key={b.id} className="bloco-opcao">
                  <input type="checkbox" checked={atual.blocos.includes(b.id)} onChange={() => alternarBloco(b.id)} />
                  <span>
                    <strong>{b.titulo}</strong>
                    <small className="texto-suave">{b.descricao}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            <label>
              Período
              <select value={atual.periodo} onChange={(e) => setAtual({ ...atual, periodo: e.target.value as PeriodoRelatorio })}>
                {PERIODOS.map((p) => (
                  <option key={p} value={p}>
                    {ROTULO_PERIODO[p]}
                  </option>
                ))}
                <option value="personalizado">Personalizado (datas)</option>
              </select>
            </label>
            {atual.periodo === 'personalizado' && (
              <div className="grade-form-2">
                <label>
                  De
                  <input type="date" value={atual.de ?? ''} onChange={(e) => setAtual({ ...atual, de: e.target.value })} />
                </label>
                <label>
                  Até
                  <input type="date" value={atual.ate ?? ''} onChange={(e) => setAtual({ ...atual, ate: e.target.value })} />
                </label>
              </div>
            )}
            {erro && (
              <p className="erro" role="alert">
                {erro}
              </p>
            )}
            <div className="relatorio-botoes">
              <button type="button" className="botao-primario" onClick={() => salvar(false)} disabled={!alterada}>
                <Save size={16} className="icone" /> {salva ? 'Salvar alterações' : 'Salvar visão'}
              </button>
              {salva && (
                <button type="button" className="botao-secundario" onClick={() => salvar(true)}>
                  Salvar como nova
                </button>
              )}
            </div>
          </SecaoRecolhivel>
        </div>

        <article className="folha-imprimivel" aria-label="Prévia do relatório" data-testid="previa-relatorio">
          <header className="folha-cabecalho">
            <div>
              <h2>{relatorio.titulo}</h2>
              <p className="texto-suave">
                Período: {relatorio.periodoRotulo} · gerado em {new Date(relatorio.geradoEm).toLocaleString('pt-BR')}
                {modo === 'demo' && ' · dados de demonstração'}
              </p>
            </div>
          </header>
          {relatorio.secoes.length === 0 ? (
            <p className="texto-suave">Escolha pelo menos um bloco em “Montar relatório” para ver o resultado.</p>
          ) : (
            relatorio.secoes.map((s) => (
              <section key={s.id} className="folha-secao">
                <h3>{s.titulo}</h3>
                {s.linhas.length === 0 ? (
                  <p className="texto-suave">{s.vazio ?? 'Sem dados.'}</p>
                ) : (
                  <div className="tabela-wrap">
                    <table className="tabela tabela-compacta">
                      <thead>
                        <tr>
                          {s.cabecalho.map((h) => (
                            <th key={h} scope="col">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {s.linhas.map((l, i) => (
                          <tr key={i}>
                            {l.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c}</td>))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ))
          )}
        </article>
      </div>

      {excluindo && (
        <ConfirmarModal
          titulo="Excluir visão?"
          mensagem={
            <p>
              A visão <strong>{excluindo.nome}</strong> sai da lista. Nenhum dado é apagado.
            </p>
          }
          rotuloConfirmar="Excluir visão"
          onCancelar={() => setExcluindo(null)}
          onConfirmar={() => {
            const resto = visoes.filter((x) => x.id !== excluindo.id);
            onSalvarVisoes(resto, `excluiu a visão de relatório “${excluindo.nome}”`);
            if (atual.id === excluindo.id) setAtual(resto[0] ?? { id: novaVisaoId(), nome: '', blocos: ['resumo'], periodo: 'mes' });
            setExcluindo(null);
          }}
        />
      )}
    </>
  );
}

