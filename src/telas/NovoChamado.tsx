import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, CircleCheck, Send } from 'lucide-react';
import { ICONE_CATEGORIA } from '../icones';
import {
  CATEGORIAS,
  PRIORIDADES,
  ROTULO_PRIORIDADE,
  SLA_HORAS,
  sugerirArtigos,
  type Anexo,
  type Artigo,
  type Categoria,
  type Prioridade,
} from '../lib/domain';
import type { NovoChamadoDados } from '../lib/repositorio';
import { SecaoRecolhivel, SeletorAnexos } from '../componentes';
import { anexarArquivos, imagensDoColar } from '../lib/anexos';
import { mensagemAmigavel } from '../lib/erros';
import { ROTULO_IMPACTO, linhaImpacto, possivelDuplicado, type Impacto } from '../lib/abertura';
import type { Chamado } from '../lib/domain';
import { ErroCampo, ResumoErros } from '../formErros';
import { itensDoResumo, propsDeErro, useErrosFormulario } from '../formErrosEstado';
import { ROTULO_SENTIMENTO, ROTULO_URGENCIA, registrarTriagem, triar } from '../lib/triagem';
import { CHAVE_CONTEXTO_ARTIGO, lerContextoArtigo } from '../lib/helpcenter';
import type { Ativo } from '../lib/ativos';
import { DEPARTAMENTOS } from '../lib/constantes';
import { useToast } from '../toast';
import { chaveRascunho, gravarRascunho, lerRascunho } from '../lib/rascunho';

/** Abaixo disso o texto ainda é curto demais para a triagem opinar. */
const MIN_TEXTO_TRIAGEM = 12;

/** Rótulo curto dos botões de impacto; o texto gravado usa ROTULO_IMPACTO. */
const ROTULO_IMPACTO_CURTO: Record<Impacto, string> = {
  so_voce: 'Só eu',
  equipe: 'Minha equipe',
  empresa: 'Empresa toda',
};

/** Mesma redação no resumo e junto ao campo. */
const REGRAS_NOVO = {
  titulo: (v: string) => (v.trim().length < 8 ? 'Dê um título claro ao problema (mínimo de 8 caracteres).' : null),
  descricao: (v: string) =>
    v.trim().length < 20
      ? 'Descreva o problema com mais detalhes (mínimo de 20 caracteres): o que acontece, desde quando e o que você já tentou.'
      : null,
};

export function NovoChamado({
  artigos,
  ativos = [],
  ativoInicialId = null,
  departamentoInicial,
  podeGerenciar = false,
  onCriar,
  onCancelar,
  onAbrirArtigo,
  onEnviarAnexo,
  onVoltarInicio,
  onCatalogo,
  donoRascunho,
  meusAbertos = [],
  onAcompanharExistente,
}: {
  artigos: Artigo[];
  ativos?: Ativo[];
  /** Equipamento vindo de "Abrir chamado sobre ele" (Meus equipamentos). */
  ativoInicialId?: string | null;
  departamentoInicial?: string;
  podeGerenciar?: boolean;
  /** true = chamado criado; false = falhou (o texto fica na tela). */
  onCriar: (dados: NovoChamadoDados) => Promise<boolean>;
  onCancelar: () => void;
  onAbrirArtigo: (id: string) => void;
  onEnviarAnexo: (arquivo: File) => Promise<Anexo>;
  onVoltarInicio: () => void;
  onCatalogo?: () => void;
  /** Escopo + pessoa (lib/rascunho): o rascunho de uma pessoa não aparece para outra. */
  donoRascunho: string;
  /** Chamados ativos da própria pessoa, para o aviso de possível duplicado. */
  meusAbertos?: Pick<Chamado, 'id' | 'codigo' | 'titulo' | 'descricao' | 'status'>[];
  onAcompanharExistente?: (id: string) => void;
}) {
  const notificar = useToast();
  // Rascunho preservado na aba (por escopo + pessoa): recarregar/trocar de
  // tela não apaga o texto, e quem entrar depois nesta aba não o vê.
  const chave = chaveRascunho(donoRascunho, 'novo');
  const [rascunho] = useState(() => lerRascunho<{ titulo?: string; descricao?: string }>(chave) ?? {});
  const [titulo, setTitulo] = useState(rascunho.titulo ?? '');
  // Veio da central de ajuda ("não resolveu"): a descrição já conta o guia tentado.
  const [descricao, setDescricao] = useState(() => {
    if (rascunho.descricao?.trim()) return rascunho.descricao;
    const contexto = lerContextoArtigo(sessionStorage);
    return contexto ? `${contexto}\n\n` : (rascunho.descricao ?? '');
  });
  useEffect(() => {
    gravarRascunho(chave, titulo || descricao ? { titulo, descricao } : null);
  }, [titulo, descricao, chave]);
  useEffect(() => {
    // Contexto do artigo é de uso único: lido na abertura, apagado em seguida.
    try { sessionStorage.removeItem(CHAVE_CONTEXTO_ARTIGO); } catch { /* ignora */ }
  }, []);
  const [categoriaEscolhida, setCategoria] = useState<Categoria | null>(null);
  const [prioridadeEscolhida, setPrioridade] = useState<Prioridade | null>(null);
  const [ativoId, setAtivoId] = useState(ativoInicialId ?? '');
  const [departamento, setDepartamento] = useState(departamentoInicial ?? 'Administrativo');
  const [anexos, setAnexos] = useState<Anexo[]>([]);
  const [impacto, setImpacto] = useState<Impacto | null>(null);
  const [duplicadoIgnorado, setDuplicadoIgnorado] = useState<string | null>(null);
  const [resolvidoPeloArtigo, setResolvidoPeloArtigo] = useState(false);
  const [confirmado, setConfirmado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  // Padrão único de erro (formErros.tsx): resumo focável + erro junto ao campo.
  const { erros, validarTodos, aoMudar, aoSair } = useErrosFormulario(REGRAS_NOVO);
  const [sinalResumo, setSinalResumo] = useState(0);
  const [erroEnvio, setErroEnvio] = useState(false);
  const refTitulo = useRef<HTMLInputElement>(null);
  const refDescricao = useRef<HTMLTextAreaElement>(null);

  // Triagem automática: preenche categoria/prioridade até a pessoa escolher.
  // A PRIMEIRA classificação confiante TRAVA: completar a descrição não pode
  // trocar a categoria sozinha (Impressora → Windows) sem a pessoa perceber.
  const textoSuficiente = `${titulo} ${descricao}`.trim().length >= MIN_TEXTO_TRIAGEM;
  const sugestao = useMemo(() => triar({ titulo: titulo.slice(0, 200), descricao: descricao.slice(0, 5000) }), [titulo, descricao]);
  const [categoriaTravada, setCategoriaTravada] = useState<Categoria | null>(null);
  const [prioridadeTravada, setPrioridadeTravada] = useState<Prioridade | null>(null);
  useEffect(() => {
    if (!categoriaTravada && textoSuficiente && sugestao.categoria !== 'Outro' && sugestao.confianca !== 'baixa')
      setCategoriaTravada(sugestao.categoria);
  }, [sugestao, textoSuficiente, categoriaTravada]);
  useEffect(() => {
    if (!prioridadeTravada && textoSuficiente && sugestao.confianca !== 'baixa')
      setPrioridadeTravada(sugestao.prioridade);
  }, [sugestao, textoSuficiente, prioridadeTravada]);
  const categoria: Categoria =
    categoriaEscolhida ?? categoriaTravada ?? (textoSuficiente && sugestao.categoria !== 'Outro' ? sugestao.categoria : 'Windows');
  const prioridade: Prioridade = prioridadeEscolhida ?? prioridadeTravada ?? (textoSuficiente ? sugestao.prioridade : 'media');
  const categoriaSugerida = !categoriaEscolhida && textoSuficiente && categoria !== 'Windows';
  const prioridadeSugerida = !prioridadeEscolhida && textoSuficiente;

  const sugestoes = useMemo(
    () => sugerirArtigos(artigos, { titulo: titulo.slice(0, 200), descricao: descricao.slice(0, 5000), categoria }, 3),
    [artigos, titulo, descricao, categoria],
  );
  const marcaResolvido = resolvidoPeloArtigo && sugestoes.length > 0;
  const duplicado = useMemo(
    () => possivelDuplicado(titulo, descricao, meusAbertos),
    [titulo, descricao, meusAbertos],
  );
  const mostrarDuplicado = duplicado && duplicado.chamado.id !== duplicadoIgnorado;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (marcaResolvido) {
      setConfirmado(true);
      notificar('Que bom! Nenhum chamado foi aberto.', 'info');
      return;
    }
    // Todos os erros de uma vez: resumo no topo recebe o foco, cada item
    // leva ao campo; o texto digitado fica onde está.
    const novosErros = validarTodos({ titulo, descricao });
    if (novosErros.titulo || novosErros.descricao) {
      setSinalResumo((n) => n + 1);
      return;
    }
    setEnviando(true);
    setErroEnvio(false);
    try {
      const criado = await onCriar({
        titulo: titulo.trim(),
        descricao: impacto ? `${descricao.trim()}\n\n${linhaImpacto(impacto)}` : descricao.trim(),
        categoria,
        prioridade,
        departamento,
        anexos,
        ativoId: ativoId || null,
        triagem: registrarTriagem(sugestao, { categoria, prioridade }),
      });
      // Só apaga depois de confirmado: falhou, o texto fica para tentar de novo.
      if (!criado) {
        setErroEnvio(true);
        return;
      }
      gravarRascunho(chave, null);
      setTitulo('');
      setDescricao('');
    } catch {
      setErroEnvio(true);
    } finally {
      setEnviando(false);
    }
  }

  if (confirmado) {
    return (
      <>
        <header className="cabecalho">
          <div>
            <h1>Problema resolvido</h1>
          </div>
        </header>
        <section className="painel confirmacao" role="status">
          <span className="confirmacao-icone" aria-hidden="true">
            <CircleCheck size={28} />
          </span>
          <h2>Ótimo! Resolvido pelo artigo — nenhum chamado foi aberto.</h2>
          <p className="texto-suave">
            Se o problema voltar, é só abrir um chamado. Os artigos da base de conhecimento ficam sempre disponíveis.
          </p>
          <div className="acoes-form">
            <button type="button" className="botao-secundario" onClick={onVoltarInicio}>
              {podeGerenciar ? 'Voltar para Hoje' : 'Voltar ao início'}
            </button>
            <button
              type="button"
              className="botao-primario"
              onClick={() => {
                setConfirmado(false);
                setResolvidoPeloArtigo(false);
                setTitulo('');
                setDescricao('');
                setAnexos([]);
                setCategoria(null);
                setPrioridade(null);
              }}
            >
              Descrever outro problema
            </button>
          </div>
        </section>
      </>
    );
  }

  const classificacaoDefinida = textoSuficiente || categoriaEscolhida !== null || prioridadeEscolhida !== null;
  const resumoDetalhes = [
    classificacaoDefinida ? categoria : '',
    classificacaoDefinida ? `prioridade ${ROTULO_PRIORIDADE[prioridade].toLowerCase()}` : '',
    departamento,
    anexos.length ? `${anexos.length} ${anexos.length === 1 ? 'arquivo' : 'arquivos'}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const ativoSelecionado = ativos.find((a) => a.id === ativoId) ?? null;

  return (
    <>
      <header className="cabecalho novo-cabecalho">
        <div>
          {/* No celular a barra superior já diz "Novo chamado": o h1 fica
              só para leitor de tela, sem repetir na tela. */}
          <h1 className="novo-titulo">Novo chamado</h1>
          {onCatalogo && (
            <p className="texto-suave novo-desvio">
              Acesso, equipamento ou senha?{' '}
              <button type="button" className="link-inline" onClick={onCatalogo}>
                Ver catálogo de serviços
              </button>
            </p>
          )}
        </div>
      </header>
      {ativoSelecionado && (
        <p className="texto-suave novo-sobre-ativo">
          Sobre: <strong>{ativoSelecionado.tipo} · {ativoSelecionado.modelo}</strong> (patrimônio {ativoSelecionado.patrimonio})
        </p>
      )}
      <form
        className="form-novo"
        onSubmit={enviar}
        noValidate
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.requestSubmit();
          }
        }}
        onPaste={(e) => {
          const imagens = imagensDoColar(e);
          if (!imagens.length) return;
          e.preventDefault();
          void anexarArquivos(imagens, anexos, onEnviarAnexo)
            .then(setAnexos)
            .catch((err: unknown) => notificar(mensagemAmigavel(err, 'Não foi possível anexar o print.'), 'erro'));
        }}
      >
        <ResumoErros
          itens={itensDoResumo(erros, [
            { campo: 'titulo', idCampo: 'novo-titulo' },
            { campo: 'descricao', idCampo: 'novo-descricao' },
          ])}
          focarSinal={sinalResumo}
        />
        <label>
          Título do problema
          <input maxLength={200}
            ref={refTitulo}
            placeholder="Ex.: Outlook pede senha toda hora"
            value={titulo}
            {...propsDeErro('novo-titulo', erros.titulo)}
            onChange={(e) => { setTitulo(e.target.value); aoMudar('titulo', e.target.value); }}
            onBlur={(e) => aoSair('titulo', e.target.value)}
          />
          <ErroCampo idCampo="novo-titulo" erro={erros.titulo} />
        </label>
        <label>
          Descrição
          <textarea maxLength={20000}
            ref={refDescricao}
            rows={6}
            placeholder="Conte o que acontece e desde quando."
            value={descricao}
            {...propsDeErro('novo-descricao', erros.descricao)}
            onChange={(e) => { setDescricao(e.target.value); aoMudar('descricao', e.target.value); }}
            onBlur={(e) => aoSair('descricao', e.target.value)}
          />
          <ErroCampo idCampo="novo-descricao" erro={erros.descricao} />
          <small className="texto-suave dica-campo">Se aparecer mensagem de erro, copie aqui. Conte também o que você já tentou.</small>
        </label>

        {mostrarDuplicado && (
          <aside className="aviso-duplicado" role="note" aria-label="Possível chamado duplicado">
            <p>
              Você já tem um chamado aberto parecido com esse:{' '}
              <strong>{duplicado.chamado.codigo} · {duplicado.chamado.titulo}</strong>. Quer acompanhar ele em
              vez de abrir outro? Se for outro problema, pode continuar normalmente.
            </p>
            <div className="acoes-form">
              {onAcompanharExistente && (
                <button type="button" className="botao-secundario" onClick={() => onAcompanharExistente(duplicado.chamado.id)}>
                  Acompanhar o {duplicado.chamado.codigo}
                </button>
              )}
              <button type="button" className="link-acao" onClick={() => setDuplicadoIgnorado(duplicado.chamado.id)}>
                É outro problema, continuar
              </button>
            </div>
          </aside>
        )}

        <fieldset className="impacto-novo">
          <legend>
            Isso está parando quem? <span className="texto-suave impacto-opcional">(opcional)</span>
          </legend>
          <div
            className="impacto-opcoes"
            role="radiogroup"
            aria-label="Impacto do problema"
            onKeyDown={(e) => {
              if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
              e.preventDefault();
              const opcoes = Object.keys(ROTULO_IMPACTO) as Impacto[];
              const atual = impacto ? opcoes.indexOf(impacto) : -1;
              const passo = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
              const proxima = opcoes[(atual + passo + opcoes.length) % opcoes.length];
              setImpacto(proxima);
              document.getElementById(`impacto-${proxima}`)?.focus();
            }}
          >
            {(Object.keys(ROTULO_IMPACTO) as Impacto[]).map((i) => (
              <button
                key={i}
                id={`impacto-${i}`}
                type="button"
                role="radio"
                aria-checked={impacto === i}
                aria-label={ROTULO_IMPACTO[i]}
                className={impacto === i ? 'impacto-opcao ativa' : 'impacto-opcao'}
                onClick={() => setImpacto(impacto === i ? null : i)}
              >
                {impacto === i && <Check size={15} aria-hidden="true" className="impacto-check" />}
                {ROTULO_IMPACTO_CURTO[i]}
              </button>
            ))}
          </div>
        </fieldset>

        {sugestoes.length > 0 && (
          <aside className="sugestoes" aria-label="Artigos sugeridos">
            <h2>Estes artigos podem resolver agora</h2>
            <ul className="cartoes-artigo">
              {sugestoes.map((a) => {
                const Ic = ICONE_CATEGORIA[a.categoria];
                return (
                  <li key={a.id}>
                    <button type="button" className="cartao-artigo" onClick={() => onAbrirArtigo(a.id)}>
                      <span className="cartao-artigo-icone" aria-hidden="true">
                        <Ic size={20} />
                      </span>
                      <span className="cartao-artigo-texto">
                        <span className="cartao-artigo-titulo">{a.titulo}</span>
                        <span className="cartao-artigo-categoria">{a.categoria}</span>
                      </span>
                      <ChevronRight size={18} className="sol-linha-seta" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
            <label className="check check-sugestao">
              <input
                type="checkbox"
                checked={resolvidoPeloArtigo}
                onChange={(e) => setResolvidoPeloArtigo(e.target.checked)}
              />
              Meu problema foi resolvido pelo artigo — não preciso abrir chamado
            </label>
          </aside>
        )}

        <SecaoRecolhivel
          id="novo-detalhes"
          titulo="Detalhes (opcional)"
          resumo={
            <>
              {resumoDetalhes}
              {(categoriaSugerida || prioridadeSugerida) && (
                <>
                  {' · '}
                  <span className="selo-sugerido">sugerida pelo texto</span>
                </>
              )}
            </>
          }
          className="novo-detalhes"
        >
          <div className="grade-form">
            <label>
              <span className="rotulo-com-selo">
                Categoria
                {categoriaSugerida && <span className="selo-sugerido">sugerida</span>}
              </span>
              <select value={categoria} onChange={(e) => setCategoria(e.target.value as Categoria)}>
                {CATEGORIAS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="rotulo-com-selo">
                Prioridade
                {prioridadeSugerida && <span className="selo-sugerido">sugerida</span>}
              </span>
              <select value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade)}>
                {PRIORIDADES.map((p) => (
                  <option key={p} value={p}>
                    {ROTULO_PRIORIDADE[p]}{podeGerenciar ? ` — SLA de ${SLA_HORAS[p]}h` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Departamento
              <select value={departamento} onChange={(e) => setDepartamento(e.target.value)}>
                {DEPARTAMENTOS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {textoSuficiente && (
            <details className="triagem-aviso" aria-live="polite">
              <summary>
                {/* Só cita o que ainda é sugestão e com o valor do campo:
                    antes dizia "prioridade média" com Crítica já escolhida
                    à mão (print do dono, 28/12/2026). */}
                {categoriaSugerida && prioridadeSugerida
                  ? `Por que ${categoria} e prioridade ${ROTULO_PRIORIDADE[prioridade].toLowerCase()}?`
                  : categoriaSugerida
                    ? `Por que ${categoria}?`
                    : prioridadeSugerida
                      ? `Por que prioridade ${ROTULO_PRIORIDADE[prioridade].toLowerCase()}?`
                      : 'Você ajustou a sugestão da triagem, e tudo bem. Ver o que ela sugeria'}
              </summary>
              <ul>
                {sugestao.motivos.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
              <p className="texto-suave">
                {podeGerenciar ? (
                  <>
                    Sugerida por palavras do texto, sem IA externa · {ROTULO_SENTIMENTO[sugestao.sentimento]} ·{' '}
                    {ROTULO_URGENCIA[sugestao.urgencia]} · confiança {sugestao.confianca}
                  </>
                ) : (
                  'Sugerida pelo texto que você escreveu. Se não estiver certo, é só trocar acima.'
                )}
              </p>
            </details>
          )}

          {ativos.length > 0 && (
            <label>
              {podeGerenciar ? 'Equipamento relacionado' : 'É sobre algum dos seus equipamentos?'}
              <select value={ativoId} onChange={(e) => setAtivoId(e.target.value)}>
                <option value="">Nenhum / não sei</option>
                {ativos.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.tipo} · {a.modelo} ({a.patrimonio}){podeGerenciar ? ` · ${a.responsavel}` : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          {!marcaResolvido && (
            <div className="campo-anexo">
              <span className="rotulo-campo">Arquivo do problema (print, PDF ou log)</span>
              <SeletorAnexos anexos={anexos} onChange={setAnexos} enviar={onEnviarAnexo} rotulo="Anexar arquivo" />
            </div>
          )}
        </SecaoRecolhivel>

        {erroEnvio && !enviando && (
          <p className="erro" role="alert" id="erro-envio-novo">
            Não deu para abrir o chamado agora. Seu texto continua aqui: tente de novo em instantes.
          </p>
        )}
        <div className="acoes-form">
          <button type="button" className="botao-secundario" onClick={() => {
            if ((titulo.trim() || descricao.trim()) && !window.confirm('Descartar o texto escrito? O rascunho será apagado.')) return;
            gravarRascunho(chave, null);
            setTitulo('');
            setDescricao('');
            onCancelar();
          }}>
            Cancelar
          </button>
          <button type="submit" className="botao-primario" disabled={enviando} aria-describedby={erroEnvio ? 'erro-envio-novo' : undefined}>
            {marcaResolvido ? <CircleCheck size={16} className="icone" /> : <Send size={16} className="icone" />}
            {marcaResolvido ? 'Confirmar: problema resolvido' : enviando ? 'Abrindo…' : 'Abrir chamado'}
          </button>
        </div>
        <small className="texto-suave dica-envio">Ctrl+Enter abre o chamado · cole um print com Ctrl+V</small>
      </form>
    </>
  );
}
