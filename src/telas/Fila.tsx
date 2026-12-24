// Onda 1 — UI da fila madura: presença entre abas/perfis, painel de
// seguidores/pai-filho/merge/split no detalhe e configuração do roteamento
// na tela de Equipes. Regras puras em lib/fila.ts.
import { useState } from 'react';
import { CATEGORIAS, type Chamado } from '../lib/domain';
import {
  ROTULO_ESTRATEGIA,
  filhosDe,
  progressoFilhos,
  type ConfigRoteamento,
  type EstrategiaRoteamento,
} from '../lib/fila';
import { ConfirmarModal, SecaoRecolhivel } from '../componentes';
import type { Tecnico } from '../lib/repositorio';

// ---------------------------------------------------------------------------
// Painel do detalhe: seguidores/CC, pai/filho, merge, split, distribuir
// ---------------------------------------------------------------------------

export function PainelFila({
  chamado,
  todos,
  tecnicos,
  onSeguidores,
  onVincularPai,
  onMesclar,
  onDividir,
  onDistribuir,
  onAbrirChamado,
}: {
  chamado: Chamado;
  /** Chamados visíveis (mesma empresa já filtrada pelo App quando aplicável). */
  todos: Chamado[];
  tecnicos: Tecnico[];
  onSeguidores: (seguidores: string[]) => void;
  onVincularPai: (paiId: string | null) => void;
  onMesclar: (duplicadoId: string) => void;
  onDividir: (titulo: string) => void;
  onDistribuir: () => void;
  onAbrirChamado?: (id: string) => void;
}) {
  const [novoSeguidor, setNovoSeguidor] = useState('');
  const [paiEscolhido, setPaiEscolhido] = useState('');
  const [duplicado, setDuplicado] = useState('');
  const [confirmarMerge, setConfirmarMerge] = useState(false);
  const [tituloSplit, setTituloSplit] = useState('');

  const seguidores = chamado.seguidores ?? [];
  const pai = todos.find((c) => c.id === chamado.paiId) ?? null;
  const filhos = filhosDe(chamado.id, todos);
  const progresso = progressoFilhos(chamado.id, todos);
  const candidatosPai = todos.filter((c) => c.id !== chamado.id && !c.mescladoEmId && c.id !== chamado.paiId);
  const candidatosMerge = todos.filter(
    (c) => c.id !== chamado.id && !c.mescladoEmId && (c.status === 'aberto' || c.status === 'em_atendimento' || c.status === 'aguardando_solicitante'),
  );
  const dup = candidatosMerge.find((c) => c.id === duplicado) ?? null;

  return (
    <>
      <SecaoRecolhivel
        id="detalhe-seguidores"
        titulo="Seguidores (CC)"
        resumo={seguidores.length ? seguidores.join(', ') : 'ninguém em cópia'}
      >
        <p className="texto-suave">
          Quem segue recebe aviso das respostas públicas deste chamado, sem ser o responsável.
        </p>
        {seguidores.length > 0 && (
          <ul className="lista-seguidores">
            {seguidores.map((nome) => (
              <li key={nome}>
                <span>{nome}</span>
                <button
                  type="button"
                  className="link-acao"
                  aria-label={`Remover ${nome} dos seguidores`}
                  onClick={() => onSeguidores(seguidores.filter((s) => s !== nome))}
                >
                  remover
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="fila-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!novoSeguidor) return;
            onSeguidores([...seguidores, novoSeguidor]);
            setNovoSeguidor('');
          }}
        >
          <label>
            Adicionar seguidor
            <select value={novoSeguidor} onChange={(e) => setNovoSeguidor(e.target.value)} aria-label="Adicionar seguidor">
              <option value="">Escolher pessoa…</option>
              {tecnicos
                .filter((t) => !seguidores.includes(t.nome) && t.nome !== chamado.tecnico)
                .map((t) => (
                  <option key={t.id} value={t.nome}>{t.nome}</option>
                ))}
            </select>
          </label>
          <button type="submit" className="botao-secundario botao-pequeno" disabled={!novoSeguidor}>Adicionar</button>
        </form>
      </SecaoRecolhivel>

      <SecaoRecolhivel
        id="detalhe-organizar"
        titulo="Organizar chamado"
        resumo={
          pai
            ? `filho de ${pai.codigo}`
            : progresso
              ? `${progresso.resolvidos} de ${progresso.total} filhos resolvidos`
              : 'pai/filho, duplicado, dividir'
        }
      >
        {!chamado.tecnico && !chamado.mescladoEmId && (
          <p>
            <button type="button" className="botao-secundario botao-pequeno" onClick={onDistribuir}>
              Distribuir para um técnico agora
            </button>{' '}
            <span className="texto-suave">Usa a regra de distribuição das Equipes e explica a escolha no histórico.</span>
          </p>
        )}

        <h3 className="subtitulo">Chamado pai</h3>
        {pai ? (
          <p>
            Filho de{' '}
            <button type="button" className="link-acao" onClick={() => onAbrirChamado?.(pai.id)}>
              {pai.codigo} — {pai.titulo}
            </button>{' '}
            <button type="button" className="link-acao" onClick={() => onVincularPai(null)}>desvincular</button>
          </p>
        ) : (
          <form
            className="fila-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (paiEscolhido) onVincularPai(paiEscolhido);
            }}
          >
            <label>
              Vincular como filho de
              <select value={paiEscolhido} onChange={(e) => setPaiEscolhido(e.target.value)} aria-label="Chamado pai">
                <option value="">Escolher chamado…</option>
                {candidatosPai.slice(0, 100).map((c) => (
                  <option key={c.id} value={c.id}>{c.codigo} — {c.titulo}</option>
                ))}
              </select>
            </label>
            <button type="submit" className="botao-secundario botao-pequeno" disabled={!paiEscolhido}>Vincular</button>
          </form>
        )}
        {filhos.length > 0 && (
          <>
            <h3 className="subtitulo">
              Chamados filhos{progresso ? ` (${progresso.resolvidos} de ${progresso.total} resolvidos)` : ''}
            </h3>
            <ul className="lista-filhos">
              {filhos.map((f) => (
                <li key={f.id}>
                  <button type="button" className="link-acao" onClick={() => onAbrirChamado?.(f.id)}>
                    {f.codigo} — {f.titulo}
                  </button>
                  <span className="texto-suave"> {f.status === 'resolvido' || f.status === 'fechado' ? '· resolvido' : '· em aberto'}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        <h3 className="subtitulo">Juntar duplicado aqui</h3>
        <p className="texto-suave">
          O duplicado fecha e o atendimento continua neste chamado. As respostas dele entram como notas
          internas — nada é apagado.
        </p>
        <form
          className="fila-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (dup) setConfirmarMerge(true);
          }}
        >
          <label>
            Chamado duplicado
            <select value={duplicado} onChange={(e) => setDuplicado(e.target.value)} aria-label="Chamado duplicado para mesclar">
              <option value="">Escolher duplicado…</option>
              {candidatosMerge.slice(0, 100).map((c) => (
                <option key={c.id} value={c.id}>{c.codigo} — {c.titulo} ({c.solicitante})</option>
              ))}
            </select>
          </label>
          <button type="submit" className="botao-secundario botao-pequeno" disabled={!dup}>Mesclar aqui</button>
        </form>

        <h3 className="subtitulo">Dividir assunto</h3>
        <p className="texto-suave">Cria um chamado novo, filho deste, para o assunto que merece atendimento próprio.</p>
        <form
          className="fila-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (tituloSplit.trim().length >= 5) {
              onDividir(tituloSplit.trim());
              setTituloSplit('');
            }
          }}
        >
          <label>
            Título do chamado novo
            <input
              value={tituloSplit}
              onChange={(e) => setTituloSplit(e.target.value)}
              maxLength={200}
              placeholder="Ex.: trocar o mouse também"
              aria-label="Título do chamado novo (dividir)"
            />
          </label>
          <button type="submit" className="botao-secundario botao-pequeno" disabled={tituloSplit.trim().length < 5}>
            Dividir
          </button>
        </form>
      </SecaoRecolhivel>

      {confirmarMerge && dup && (
        <ConfirmarModal
          titulo={`Mesclar ${dup.codigo} em ${chamado.codigo}?`}
          mensagem={
            <>
              <p>
                <strong>{dup.codigo} — {dup.titulo}</strong> (de {dup.solicitante}) será fechado como duplicado e o
                atendimento continua em <strong>{chamado.codigo}</strong>.
              </p>
              <p>As respostas dele entram aqui como notas internas e o histórico é preservado. Não dá para desfazer pela tela.</p>
            </>
          }
          rotuloConfirmar="Mesclar"
          onConfirmar={() => {
            setConfirmarMerge(false);
            onMesclar(dup.id);
            setDuplicado('');
          }}
          onCancelar={() => setConfirmarMerge(false)}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Configuração do roteamento (tela de Equipes)
// ---------------------------------------------------------------------------

export function ConfigRoteamentoSecao({
  config,
  tecnicos,
  onSalvar,
}: {
  config: ConfigRoteamento;
  tecnicos: Tecnico[];
  onSalvar: (config: ConfigRoteamento, detalhe: string) => void;
}) {
  const [rascunho, setRascunho] = useState<ConfigRoteamento>(config);
  const [configVista, setConfigVista] = useState(config);
  if (configVista !== config) {
    setConfigVista(config);
    setRascunho(config);
  }

  const categoriasDe = (nome: string) => rascunho.habilidades.find((h) => h.tecnico === nome)?.categorias ?? [];
  const alternarCategoria = (nome: string, categoria: (typeof CATEGORIAS)[number]) => {
    const atuais = categoriasDe(nome);
    const novas = atuais.includes(categoria) ? atuais.filter((c) => c !== categoria) : [...atuais, categoria];
    setRascunho((r) => ({
      ...r,
      habilidades: [
        ...r.habilidades.filter((h) => h.tecnico !== nome),
        ...(novas.length ? [{ tecnico: nome, categorias: novas }] : []),
      ],
    }));
  };

  return (
    <section className="painel roteamento" aria-labelledby="titulo-roteamento">
      <h2 id="titulo-roteamento">Distribuição automática</h2>
      <p className="texto-suave">
        Quando ligada, chamado novo sem técnico (e sem regra/plantão que já atribua) cai para um técnico da
        equipe da categoria — e o histórico explica por que foi para aquela pessoa.
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={rascunho.ativo}
          onChange={(e) => setRascunho((r) => ({ ...r, ativo: e.target.checked }))}
        />
        Distribuir automaticamente
      </label>
      <div className="fila-form">
        <label>
          Como escolher
          <select
            value={rascunho.estrategia}
            onChange={(e) => setRascunho((r) => ({ ...r, estrategia: e.target.value as EstrategiaRoteamento }))}
            aria-label="Estratégia de distribuição"
          >
            {(Object.keys(ROTULO_ESTRATEGIA) as EstrategiaRoteamento[]).map((e) => (
              <option key={e} value={e}>{ROTULO_ESTRATEGIA[e]}</option>
            ))}
          </select>
        </label>
        <label>
          Limite de chamados ativos por técnico (vazio = sem limite)
          <input
            type="number"
            min={1}
            max={200}
            value={rascunho.limitePorTecnico ?? ''}
            onChange={(e) =>
              setRascunho((r) => ({ ...r, limitePorTecnico: e.target.value ? Math.max(1, Number(e.target.value)) : null }))
            }
            aria-label="Limite de chamados ativos por técnico"
          />
        </label>
      </div>
      <h3 className="subtitulo">Habilidades por técnico</h3>
      <p className="texto-suave">Usadas na estratégia “Quem entende do assunto”.</p>
      {tecnicos.map((t) => (
        <fieldset key={t.id} className="habilidades-tecnico">
          <legend>{t.nome}</legend>
          <div className="habilidades-grade">
            {CATEGORIAS.map((categoria) => (
              <label key={categoria} className="check">
                <input
                  type="checkbox"
                  checked={categoriasDe(t.nome).includes(categoria)}
                  onChange={() => alternarCategoria(t.nome, categoria)}
                />
                {categoria}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <button
        type="button"
        className="botao-primario"
        onClick={() =>
          onSalvar(rascunho, `${rascunho.ativo ? 'ligada' : 'desligada'} · ${ROTULO_ESTRATEGIA[rascunho.estrategia]}`)
        }
      >
        Salvar distribuição
      </button>
    </section>
  );
}
