import { useMemo, useState } from 'react';
import { BookOpen, CircleCheck, Send } from 'lucide-react';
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
import { SeletorImagens } from '../componentes';
import { DEPARTAMENTOS } from '../lib/constantes';
import { useToast } from '../toast';

export function NovoChamado({
  artigos,
  departamentoInicial,
  onCriar,
  onCancelar,
  onAbrirArtigo,
  onEnviarAnexo,
  onVoltarInicio,
}: {
  artigos: Artigo[];
  departamentoInicial?: string;
  onCriar: (dados: NovoChamadoDados) => Promise<void>;
  onCancelar: () => void;
  onAbrirArtigo: (id: string) => void;
  onEnviarAnexo: (arquivo: File) => Promise<Anexo>;
  onVoltarInicio: () => void;
}) {
  const notificar = useToast();
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState<Categoria>('Windows');
  const [prioridade, setPrioridade] = useState<Prioridade>('media');
  const [departamento, setDepartamento] = useState(departamentoInicial ?? 'Administrativo');
  const [anexos, setAnexos] = useState<Anexo[]>([]);
  const [resolvidoPeloArtigo, setResolvidoPeloArtigo] = useState(false);
  const [confirmado, setConfirmado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  const sugestoes = useMemo(
    () => sugerirArtigos(artigos, { titulo, descricao, categoria }, 3),
    [artigos, titulo, descricao, categoria],
  );
  const marcaResolvido = resolvidoPeloArtigo && sugestoes.length > 0;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (marcaResolvido) {
      setConfirmado(true);
      notificar('Que bom! Nenhum chamado foi aberto.', 'info');
      return;
    }
    if (titulo.trim().length < 8) {
      setErro('Dê um título claro ao problema (mínimo de 8 caracteres).');
      return;
    }
    if (descricao.trim().length < 20) {
      setErro(
        'Descreva o problema com mais detalhes (mínimo de 20 caracteres): o que acontece, desde quando e o que você já tentou.',
      );
      return;
    }
    setErro('');
    setEnviando(true);
    try {
      await onCriar({
        titulo: titulo.trim(),
        descricao: descricao.trim(),
        categoria,
        prioridade,
        departamento,
        anexos,
      });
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
              Ir para o dashboard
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
              }}
            >
              Descrever outro problema
            </button>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Novo chamado</h1>
          <p className="texto-suave">
            Descreva o problema com detalhes — quanto melhor a descrição, mais rápido o atendimento.
          </p>
        </div>
      </header>
      <form className="painel form-novo" onSubmit={enviar}>
        <label>
          Título do problema
          <input
            placeholder="Ex.: Outlook não sincroniza e pede senha toda hora"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
          />
        </label>
        <label>
          Descrição
          <textarea
            rows={5}
            placeholder="O que está acontecendo? Desde quando? Aparece alguma mensagem de erro? O que você já tentou?"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </label>
        <div className="grade-form">
          <label>
            Categoria
            <select value={categoria} onChange={(e) => setCategoria(e.target.value as Categoria)}>
              {CATEGORIAS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label>
            Prioridade
            <select value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade)}>
              {PRIORIDADES.map((p) => (
                <option key={p} value={p}>
                  {ROTULO_PRIORIDADE[p]} — SLA de {SLA_HORAS[p]}h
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

        {sugestoes.length > 0 && (
          <aside className="sugestoes" aria-label="Artigos sugeridos">
            <h2>
              <BookOpen size={17} className="icone" />
              Estes artigos podem resolver agora
            </h2>
            <ul>
              {sugestoes.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => onAbrirArtigo(a.id)}>
                    <strong>{a.titulo}</strong>
                    <small>{a.categoria} · ler passo a passo</small>
                  </button>
                </li>
              ))}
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

        {!marcaResolvido && (
          <div className="campo-anexo">
            <span className="rotulo-campo">Imagem do problema (opcional)</span>
            <SeletorImagens anexos={anexos} onChange={setAnexos} enviar={onEnviarAnexo} rotulo="Anexar imagem" />
          </div>
        )}

        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <div className="acoes-form">
          <button type="button" className="botao-secundario" onClick={onCancelar}>
            Cancelar
          </button>
          <button type="submit" className="botao-primario" disabled={enviando}>
            {marcaResolvido ? <CircleCheck size={16} className="icone" /> : <Send size={16} className="icone" />}
            {marcaResolvido ? 'Confirmar: problema resolvido' : enviando ? 'Abrindo…' : 'Abrir chamado'}
          </button>
        </div>
      </form>
    </>
  );
}
