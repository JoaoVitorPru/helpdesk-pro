import { useState } from 'react';
import { Check, Minus } from 'lucide-react';
import type { CargoId } from '../lib/domain';
import {
  PERMISSOES,
  alternarPermissao,
  atribuirCargo,
  permissaoBloqueadaNoServidor,
  pode,
  resumoCargo,
  type AtribuicaoCargo,
  type Cargo,
  type Permissao,
} from '../lib/permissoes';
import type { PessoaCargo } from '../lib/auth';
import type { Escopo } from '../lib/operacao';
import { Avatar, SecaoRecolhivel, TituloComSelo } from '../componentes';

// Densidade (v8): um cargo por vez. A lista abre em leitura; marcar e desmarcar só
// depois de "Editar permissões", para nenhum clique distraído mudar acesso de alguém.
export function TelaPermissoes({
  cargos,
  atribuicoes,
  pessoas,
  pessoasServidor,
  erroPessoasServidor,
  meuNome,
  meuId,
  meuCargo,
  podeEditar,
  modo,
  onSalvarCargos,
  onSalvarAtribuicoes,
  onTrocarCargoServidor,
  onRecarregarPessoas,
}: {
  cargos: Cargo[];
  atribuicoes: AtribuicaoCargo[];
  /** Demonstração: pessoas conhecidas (atribuição local por nome). */
  pessoas: string[];
  /** Conta real: pessoas e cargos como o servidor conhece (perfis.cargo). */
  pessoasServidor?: PessoaCargo[] | null;
  erroPessoasServidor?: string | null;
  meuNome: string;
  meuId?: string | null;
  meuCargo: CargoId;
  podeEditar: boolean;
  modo: Escopo;
  onSalvarCargos: (lista: Cargo[], detalhe: string) => void;
  onSalvarAtribuicoes: (lista: AtribuicaoCargo[], detalhe: string) => void;
  /** Conta real: troca via RPC do servidor; rejeita com a mensagem honesta. */
  onTrocarCargoServidor?: (pessoa: PessoaCargo, cargo: CargoId) => Promise<void>;
  onRecarregarPessoas?: () => void;
}) {
  const contaReal = modo !== 'demo';
  // No servidor só o administrador troca cargo (RPC v20), mesmo que a
  // matriz conceda "editar cargos" a outro cargo.
  const podeTrocarCargo = contaReal ? meuCargo === 'admin' : podeEditar;
  const [trocandoId, setTrocandoId] = useState<string | null>(null);
  const [erroTroca, setErroTroca] = useState<string | null>(null);
  const [avisoTroca, setAvisoTroca] = useState<string | null>(null);

  async function trocarCargoServidor(pessoa: PessoaCargo, novo: CargoId) {
    if (!onTrocarCargoServidor) return;
    setTrocandoId(pessoa.id);
    setErroTroca(null);
    setAvisoTroca(null);
    try {
      await onTrocarCargoServidor(pessoa, novo);
      const nomeCargo = cargos.find((c) => c.id === novo)?.nome ?? novo;
      setAvisoTroca(`${pessoa.nome} agora é ${nomeCargo} no servidor. Vale no próximo acesso da pessoa.`);
    } catch (e) {
      // Sem fingir sucesso: o seletor continua mostrando o cargo do servidor.
      setErroTroca(e instanceof Error ? e.message : 'Não foi possível trocar o cargo.');
    } finally {
      setTrocandoId(null);
    }
  }
  const grupos = [...new Set(PERMISSOES.map((p) => p.grupo))];
  const [selecionadoId, setSelecionadoId] = useState<CargoId>(() =>
    cargos.some((c) => c.id === meuCargo) ? meuCargo : (cargos[0]?.id ?? 'admin'),
  );
  const [editando, setEditando] = useState(false);
  const cargo = cargos.find((c) => c.id === selecionadoId) ?? cargos[0];
  const cargoDaPessoa = (nome: string): CargoId =>
    atribuicoes.find((a) => a.nome === nome)?.cargoId ?? (nome === meuNome ? meuCargo : 'tecnico');
  const editavel = podeEditar && cargo?.id !== 'admin';

  function selecionar(id: CargoId) {
    setSelecionadoId(id);
    setEditando(false);
  }

  function alternar(cargoId: CargoId, permissao: Permissao, rotulo: string) {
    const tinha = pode(cargos, cargoId, permissao);
    const nomeCargo = cargos.find((c) => c.id === cargoId)?.nome ?? cargoId;
    onSalvarCargos(
      alternarPermissao(cargos, cargoId, permissao),
      `${tinha ? 'retirou' : 'concedeu'} “${rotulo}” ${tinha ? 'de' : 'para'} ${nomeCargo}`,
    );
  }

  return (
    <>
      <header className="cabecalho">
        <div>
          <TituloComSelo titulo="Cargos e permissões" rotuloSelo={modo === 'demo' ? 'Demo' : 'Conta real'} explicacao={modo === 'demo' ? 'Demonstração: entre como Beatriz Santos (atendente) ou Clara Auditora (somente leitura) para ver a diferença entre os cargos.' : 'O cargo de cada pessoa vem do servidor e vale em qualquer aparelho. A matriz abaixo controla o que cada cargo vê e faz neste app.'} />
          <p className="texto-suave">
            O papel separa técnico de solicitante; o cargo refina o que cada pessoa vê e faz. Telas e
            ações seguem esta lista.
          </p>
        </div>
      </header>
      {!podeEditar && (
        <p className="aviso-simulacao">
          Seu cargo ({cargos.find((c) => c.id === meuCargo)?.nome}) vê as permissões, mas não edita.
        </p>
      )}
      {contaReal && (
        <p className="aviso-simulacao">
          Esta matriz controla o que cada cargo vê e faz no app. Com a v23 no servidor,
          retirar uma permissão também fecha a escrita no servidor nas áreas amarradas
          (caixa de e-mail, status, CMDB, campo, contratos, catálogo, automação,
          integrações, equipes, governança, retenção, importação e a conversão
          vinculada). O contrário não vale: limites fixos por cargo no servidor não
          afrouxam pela matriz — as caixas travadas abaixo são esses limites.
        </p>
      )}

      <div className="hub-pagina">
        <div className="seletor-cargo" role="group" aria-label="Escolher cargo">
          {cargos.map((c) => (
            <button
              key={c.id}
              type="button"
              className="seletor-cargo-item"
              aria-pressed={c.id === cargo?.id}
              onClick={() => selecionar(c.id)}
            >
              <span className="seletor-cargo-nome">{c.nome}</span>
              <span className="seletor-cargo-resumo">
                {c.id === meuCargo ? 'seu cargo · ' : ''}
                {resumoCargo(c)}
              </span>
            </button>
          ))}
        </div>

        {cargo && (
          <section className="cargo-permissoes" aria-labelledby="titulo-cargo-selecionado">
            <div className="hub-secao-topo">
              <div>
                <h2 id="titulo-cargo-selecionado">{cargo.nome}</h2>
                <p className="texto-suave">{cargo.descricao}</p>
              </div>
              {editavel && (
                <button
                  type="button"
                  className={editando ? 'botao-primario' : 'botao-secundario'}
                  aria-pressed={editando}
                  onClick={() => setEditando((v) => !v)}
                >
                  {editando ? 'Concluir edição' : 'Editar permissões'}
                </button>
              )}
            </div>
            {cargo.id === 'admin' && (
              <p className="texto-suave">O administrador sempre tem tudo: ninguém se tranca fora do próprio sistema.</p>
            )}
            {editando && <p className="texto-suave">Cada marcação vale na hora e entra na auditoria.</p>}

            <div className="grupos-permissao">
              {grupos.map((grupo) => (
                <div key={grupo} className="grupo-permissao">
                  <h3>{grupo}</h3>
                  <ul>
                    {PERMISSOES.filter((p) => p.grupo === grupo).map((p) => {
                      const tem = pode(cargos, cargo.id, p.id);
                      const bloqueio = contaReal
                        ? permissaoBloqueadaNoServidor(cargo.id, p.id)
                        : null;
                      return (
                        <li key={p.id} className={tem ? 'tem' : 'nao-tem'}>
                          {editando && editavel ? (
                            <label title={bloqueio ?? undefined}>
                              <input
                                type="checkbox"
                                checked={tem}
                                // Trava conceder além do servidor; retirar
                                // uma concessão antiga continua possível.
                                disabled={Boolean(bloqueio) && !tem}
                                aria-label={`${p.rotulo} — ${cargo.nome}`}
                                onChange={() => alternar(cargo.id, p.id, p.rotulo)}
                              />
                              {p.rotulo}
                              {bloqueio && (
                                <span className="texto-suave"> (servidor não aceita para este cargo)</span>
                              )}
                            </label>
                          ) : (
                            <>
                              {tem ? <Check size={16} aria-hidden="true" /> : <Minus size={16} aria-hidden="true" />}
                              <span data-testid={`permissao-${p.id}`}>
                                {p.rotulo}
                                <span className="visualmente-oculto">{tem ? ': permitido' : ': não permitido'}</span>
                              </span>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        <SecaoRecolhivel
          id="permissoes-pessoas"
          titulo="Cargo de cada pessoa"
          resumo={contaReal ? `${pessoasServidor?.length ?? 0} pessoas` : `${pessoas.length} pessoas`}
        >
          {contaReal ? (
            <>
              <p className="texto-suave">
                O cargo mostrado é o do servidor, e a troca vale no próximo acesso da pessoa.
                {!podeTrocarCargo && ' Só o administrador troca o cargo de outra pessoa.'}
              </p>
              {erroTroca && <p className="aviso-simulacao" role="alert">{erroTroca}</p>}
              {avisoTroca && <p className="texto-suave" role="status">{avisoTroca}</p>}
              {erroPessoasServidor ? (
                <>
                  <p className="aviso-simulacao" role="alert">{erroPessoasServidor}</p>
                  {onRecarregarPessoas && (
                    <button type="button" className="botao-secundario" onClick={onRecarregarPessoas}>
                      Tentar de novo
                    </button>
                  )}
                </>
              ) : !pessoasServidor ? (
                <p className="texto-suave">Carregando pessoas e cargos do servidor…</p>
              ) : (
                <ul className="lista-pessoas-cargo">
                  {pessoasServidor.map((pessoa) => (
                    <li key={pessoa.id}>
                      <span className="pessoa">
                        <Avatar nome={pessoa.nome} /> {pessoa.nome}
                        {pessoa.id === meuId && <span className="texto-suave"> (você)</span>}
                      </span>
                      <select
                        aria-label={`Cargo de ${pessoa.nome}`}
                        value={pessoa.cargo ?? ''}
                        disabled={!podeTrocarCargo || pessoa.id === meuId || trocandoId === pessoa.id}
                        title={pessoa.id === meuId ? 'Outro administrador troca o seu cargo.' : undefined}
                        onChange={(e) => void trocarCargoServidor(pessoa, e.target.value as CargoId)}
                      >
                        {!pessoa.cargo && <option value="">Sem cargo no servidor</option>}
                        {cargos.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome}
                          </option>
                        ))}
                      </select>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <>
              <p className="texto-suave">
                Demonstração: a atribuição é local, neste navegador, e vale no próximo acesso da pessoa.
              </p>
              <ul className="lista-pessoas-cargo">
                {pessoas.map((nome) => (
                  <li key={nome}>
                    <span className="pessoa">
                      <Avatar nome={nome} /> {nome}
                      {nome === meuNome && <span className="texto-suave"> (você)</span>}
                    </span>
                    <select
                      aria-label={`Cargo de ${nome}`}
                      value={cargoDaPessoa(nome)}
                      disabled={!podeEditar}
                      onChange={(e) => {
                        const novo = e.target.value as CargoId;
                        const nomeCargo = cargos.find((c) => c.id === novo)?.nome ?? novo;
                        onSalvarAtribuicoes(atribuirCargo(atribuicoes, nome, novo), `${nome} agora é ${nomeCargo}`);
                      }}
                    >
                      {cargos.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            </>
          )}
        </SecaoRecolhivel>
      </div>
    </>
  );
}
