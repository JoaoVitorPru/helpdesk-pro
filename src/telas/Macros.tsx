import { useState } from 'react';
import { MessageSquareText, Pencil, Plus, Trash } from 'lucide-react';
import { PRIORIDADES, ROTULO_PRIORIDADE, ROTULO_STATUS, STATUS_LIST, type Prioridade, type Status, type Usuario } from '../lib/domain';
import {
  VARIAVEIS_MACRO,
  descreverAcoes,
  novaMacroVazia,
  substituirVariaveis,
  trechosDaMacro,
  validarMacro,
  type Macro,
} from '../lib/macros';
import { ConfirmarModal, EstadoVazio, Modal } from '../componentes';
import type { Equipe } from '../lib/equipes';

const EXEMPLO = { solicitante: 'Fernanda Rocha', codigo: 'CH-1048', titulo: 'Outlook não sincroniza e pede senha toda hora' };

function EditorMacro({
  inicial,
  existentes,
  usuario,
  equipes = [],
  onSalvar,
  onFechar,
}: {
  inicial: Macro;
  existentes: Macro[];
  usuario: Usuario;
  equipes?: Equipe[];
  onSalvar: (m: Macro) => void;
  onFechar: () => void;
}) {
  const [m, setM] = useState<Macro>(inicial);
  const [erro, setErro] = useState('');
  const novo = !existentes.some((x) => x.id === inicial.id);

  function inserir(variavel: string) {
    setM((x) => ({ ...x, texto: `${x.texto}${x.texto && !x.texto.endsWith(' ') ? ' ' : ''}${variavel}` }));
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    const problema = validarMacro(m, existentes, m.id);
    if (problema) {
      setErro(problema);
      return;
    }
    onSalvar({ ...m, nome: m.nome.trim(), texto: m.texto.trim() });
  }

  return (
    <Modal titulo={novo ? 'Nova macro' : `Editar “${inicial.nome}”`} onFechar={onFechar} largo>
      <form className="form-config" onSubmit={salvar}>
        <label>
          Nome da macro
          <input maxLength={200} value={m.nome} onChange={(e) => setM({ ...m, nome: e.target.value })} placeholder="Ex.: Pedir print do erro" />
        </label>
        <label>
          Texto da resposta
          <textarea maxLength={20000} rows={6} value={m.texto} onChange={(e) => setM({ ...m, texto: e.target.value })} />
        </label>
        <div className="variaveis" role="group" aria-label="Inserir variável">
          <span className="texto-suave">Variáveis:</span>
          {VARIAVEIS_MACRO.map((v) => (
            <button key={v.chave} type="button" className="chip-variavel" title={v.descricao} onClick={() => inserir(v.chave)}>
              {v.chave}
            </button>
          ))}
        </div>
        <fieldset className="grade-form">
          <legend>Ações ao aplicar</legend>
          <label>
            Mudar status para
            <select
              value={m.acoes.status ?? ''}
              onChange={(e) => setM({ ...m, acoes: { ...m.acoes, status: (e.target.value || null) as Status | null } })}
            >
              <option value="">Não mudar</option>
              {STATUS_LIST.map((s) => (
                <option key={s} value={s}>
                  {ROTULO_STATUS[s]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Mudar prioridade para
            <select
              value={m.acoes.prioridade ?? ''}
              onChange={(e) => setM({ ...m, acoes: { ...m.acoes, prioridade: (e.target.value || null) as Prioridade | null } })}
            >
              <option value="">Não mudar</option>
              {PRIORIDADES.map((p) => (
                <option key={p} value={p}>
                  {ROTULO_PRIORIDADE[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(m.acoes.atribuirAMim)}
              onChange={(e) => setM({ ...m, acoes: { ...m.acoes, atribuirAMim: e.target.checked } })}
            />
            Atribuir a mim
          </label>
          {equipes.length > 0 && (
            <label>
              Transferir para a equipe
              <select
                value={m.acoes.equipeId ?? ''}
                onChange={(e) => setM({ ...m, acoes: { ...m.acoes, equipeId: e.target.value || null } })}
              >
                <option value="">Não transferir</option>
                {equipes.map((eq) => (
                  <option key={eq.id} value={eq.id}>{eq.nome}</option>
                ))}
              </select>
            </label>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(m.pessoal)}
              onChange={(e) => setM({ ...m, pessoal: e.target.checked, donoId: e.target.checked ? (usuario.id ?? usuario.nome) : m.donoId })}
            />
            Só para mim (macro pessoal — a equipe não vê)
          </label>
        </fieldset>
        {m.texto.trim() && (
          <figure className="previa-macro">
            <figcaption className="texto-suave">Prévia com um chamado de exemplo ({EXEMPLO.codigo})</figcaption>
            <pre>{substituirVariaveis(m.texto, EXEMPLO, usuario.nome)}</pre>
          </figure>
        )}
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
            Salvar macro
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Gestão de macros: respostas prontas + ações, aplicáveis em 1 clique no detalhe. */
export function TelaMacros({
  macros,
  usuario,
  equipes = [],
  onSalvar,
}: {
  macros: Macro[];
  usuario: Usuario;
  equipes?: Equipe[];
  onSalvar: (lista: Macro[], detalhe: string) => void;
}) {
  const [editando, setEditando] = useState<Macro | null>(null);
  const [excluindo, setExcluindo] = useState<Macro | null>(null);

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Macros</h1>
          <p className="texto-suave">
            Respostas prontas que também mudam status, prioridade ou atribuem o chamado — aplicadas em 1 clique no detalhe.
            Os <span className="variavel-macro">campos destacados</span> são preenchidos com os dados do chamado na hora de aplicar.
          </p>
        </div>
        <div className="cabecalho-acoes">
          <button type="button" className="botao-primario" onClick={() => setEditando(novaMacroVazia())}>
            <Plus size={16} className="icone" />
            Nova macro
          </button>
        </div>
      </header>

      {macros.length === 0 ? (
        <section className="painel">
          <EstadoVazio
            icone={MessageSquareText}
            titulo="Nenhuma macro ainda"
            texto="Crie respostas para o que você escreve todo dia."
            acao={{ rotulo: 'Criar a primeira', onClick: () => setEditando(novaMacroVazia()), icone: Plus }}
          />
        </section>
      ) : (
        <ul className="lista-config">
          {macros.map((m) => (
            <li key={m.id} className="painel cartao-config" data-testid="macro">
              <div className="cartao-config-topo">
                <h2>{m.nome}</h2>
                <div className="cartao-config-acoes">
                  <button type="button" className="botao-icone-claro" aria-label={`Editar ${m.nome}`} onClick={() => setEditando(m)}>
                    <Pencil size={16} />
                  </button>
                  <button type="button" className="botao-icone-claro" aria-label={`Excluir ${m.nome}`} onClick={() => setExcluindo(m)}>
                    <Trash size={16} />
                  </button>
                </div>
              </div>
              {m.texto && (
                <p className="cartao-config-texto" data-testid="macro-texto">
                  {trechosDaMacro(m.texto).map((t, i) =>
                    t.tipo === 'texto' ? (
                      t.valor
                    ) : (
                      <span
                        key={i}
                        className={`variavel-macro${t.conhecida ? '' : ' variavel-desconhecida'}`}
                        title={t.conhecida ? `Preenchido automaticamente (${t.chave})` : `Variável desconhecida ${t.chave}: fica como está`}
                      >
                        <span className="visualmente-oculto">variável: </span>
                        {t.rotulo}
                      </span>
                    ),
                  )}
                </p>
              )}
              <p className="cartao-config-tags">
                {m.pessoal && <span className="badge">Só sua</span>}
                {descreverAcoes(m.acoes, equipes).map((a) => (
                  <span key={a} className="badge status-em_atendimento">
                    {a}
                  </span>
                ))}
                {descreverAcoes(m.acoes, equipes).length === 0 && <span className="texto-suave">Só texto</span>}
              </p>
            </li>
          ))}
        </ul>
      )}

      {editando && (
        <EditorMacro
          inicial={editando}
          existentes={macros}
          usuario={usuario}
          equipes={equipes}
          onFechar={() => setEditando(null)}
          onSalvar={(m) => {
            const existe = macros.some((x) => x.id === m.id);
            onSalvar(existe ? macros.map((x) => (x.id === m.id ? m : x)) : [...macros, m], `${existe ? 'editou' : 'criou'} a macro “${m.nome}”`);
            setEditando(null);
          }}
        />
      )}
      {excluindo && (
        <ConfirmarModal
          titulo="Excluir macro?"
          mensagem={
            <p>
              A macro <strong>{excluindo.nome}</strong> sai da lista. Regras de automação que usam ela deixam de aplicar o texto.
            </p>
          }
          rotuloConfirmar="Excluir macro"
          onCancelar={() => setExcluindo(null)}
          onConfirmar={() => {
            onSalvar(macros.filter((x) => x.id !== excluindo.id), `excluiu a macro “${excluindo.nome}”`);
            setExcluindo(null);
          }}
        />
      )}
    </>
  );
}
