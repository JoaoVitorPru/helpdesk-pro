import { Fragment } from 'react';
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
import { Avatar, TituloComSelo } from '../componentes';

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
  const cargoDaPessoa = (nome: string): CargoId =>
    atribuicoes.find((a) => a.nome === nome)?.cargoId ?? (nome === meuNome ? meuCargo : 'tecnico');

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
            O papel separa técnico de solicitante; o <strong>cargo</strong> refina o que cada pessoa
            pode ver e fazer. A matriz abaixo é aplicada de verdade: navegação, telas e ações
            consultam estas permissões — quem não tem, não vê e não faz.
          </p>
        </div>
      </header>
      {!podeEditar && (
        <p className="aviso-simulacao">
          Seu cargo ({cargos.find((c) => c.id === meuCargo)?.nome}) vê a matriz, mas não edita. Só
          quem tem “Editar cargos e permissões” altera.
        </p>
      )}

      <ul className="grade-cargos">
        {cargos.map((cargo) => (
          <li key={cargo.id} className="painel cartao-cargo">
            <h2>
              {cargo.nome}
              {cargo.id === meuCargo && <span className="badge badge-problema-resolvido">seu cargo</span>}
              <span className="badge badge-problema-fechado">{resumoCargo(cargo)}</span>
            </h2>
            <p>{cargo.descricao}</p>
          </li>
        ))}
      </ul>

      <section className="painel" aria-labelledby="titulo-matriz" style={{ marginBottom: 16 }}>
        <h2 id="titulo-matriz">Matriz de permissões</h2>
        <p className="texto-suave">
          Marque ou desmarque para conceder/retirar. O administrador sempre tem tudo (não dá para se
          trancar fora do próprio sistema).
        </p>
        <div className="matriz-rolagem">
          <table className="matriz-permissoes">
            <thead>
              <tr>
                <th scope="col">Permissão</th>
                {cargos.map((c) => (
                  <th key={c.id} scope="col" className={c.id === meuCargo ? 'meu-cargo' : undefined}>
                    {c.nome}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grupos.map((grupo) => (
                <Fragment key={grupo}>
                  <tr className="grupo-linha">
                    <td colSpan={cargos.length + 1}>{grupo}</td>
                  </tr>
                  {PERMISSOES.filter((p) => p.grupo === grupo).map((p) => (
                    <tr key={p.id}>
                      <td>{p.rotulo}</td>
                      {cargos.map((c) => (
                        <td key={c.id} className={c.id === meuCargo ? 'meu-cargo' : undefined}>
                          <input
                            type="checkbox"
                            checked={pode(cargos, c.id, p.id)}
                            disabled={!podeEditar || c.id === 'admin'}
                            aria-label={`${p.rotulo} — ${c.nome}`}
                            onChange={() => alternar(c.id, p.id, p.rotulo)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="painel" aria-labelledby="titulo-pessoas-cargo">
        <h2 id="titulo-pessoas-cargo">Cargo de cada pessoa</h2>
        <p className="texto-suave">
          Trocar o cargo muda na hora o que a pessoa vê e pode fazer no próximo acesso dela.
        </p>
        <ul className="lista-pessoas-cargo">
          {pessoas.map((nome) => (
            <li key={nome}>
              <span className="pessoa">
                <Avatar nome={nome} /> {nome}
                {nome === meuNome && <span className="badge badge-problema-resolvido">você</span>}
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
      </section>
    </>
  );
}
