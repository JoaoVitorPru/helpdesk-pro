import { useState } from 'react';
import { Check, Minus } from 'lucide-react';
import type { CargoId } from '../lib/domain';
import {
  PERMISSOES,
  alternarPermissao,
  atribuirCargo,
  pode,
  resumoCargo,
  type AtribuicaoCargo,
  type Cargo,
  type Permissao,
} from '../lib/permissoes';
import type { Escopo } from '../lib/operacao';
import { Avatar, SecaoRecolhivel, TituloComSelo } from '../componentes';

// Densidade (v8): um cargo por vez. A lista abre em leitura; marcar e desmarcar só
// depois de "Editar permissões", para nenhum clique distraído mudar acesso de alguém.
export function TelaPermissoes({
  cargos,
  atribuicoes,
  pessoas,
  meuNome,
  meuCargo,
  podeEditar,
  modo,
  onSalvarCargos,
  onSalvarAtribuicoes,
}: {
  cargos: Cargo[];
  atribuicoes: AtribuicaoCargo[];
  /** Pessoas conhecidas (técnicos + solicitantes dos chamados + eu). */
  pessoas: string[];
  meuNome: string;
  meuCargo: CargoId;
  podeEditar: boolean;
  modo: Escopo;
  onSalvarCargos: (lista: Cargo[], detalhe: string) => void;
  onSalvarAtribuicoes: (lista: AtribuicaoCargo[], detalhe: string) => void;
}) {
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
          <TituloComSelo titulo="Cargos e permissões" explicacao={modo === 'demo' ? 'Na demonstração, quem barra é o próprio app (com testes). Entre como Beatriz Santos (atendente) ou Clara Auditora (somente leitura) para ver a diferença. Na conta real, o banco separa técnico de solicitante; cargos no banco exigem supabase/v7.sql.' : 'Nesta conta, cargos e atribuições ficam neste navegador até rodar supabase/v7.sql. O banco já separa técnico de solicitante.'} />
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
                      return (
                        <li key={p.id} className={tem ? 'tem' : 'nao-tem'}>
                          {editando && editavel ? (
                            <label>
                              <input
                                type="checkbox"
                                checked={tem}
                                aria-label={`${p.rotulo} — ${cargo.nome}`}
                                onChange={() => alternar(cargo.id, p.id, p.rotulo)}
                              />
                              {p.rotulo}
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

        <SecaoRecolhivel id="permissoes-pessoas" titulo="Cargo de cada pessoa" resumo={`${pessoas.length} pessoas`}>
          <p className="texto-suave">A troca vale no próximo acesso da pessoa.</p>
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
        </SecaoRecolhivel>
      </div>
    </>
  );
}
