import { useRef, useState } from 'react';
import { ArrowLeft, Inbox, Link2, Mail, RotateCcw, Ticket } from 'lucide-react';
import {
  CATEGORIAS,
  PRIORIDADES,
  ROTULO_PRIORIDADE,
  type Categoria,
  type Chamado,
  type Prioridade,
} from '../lib/domain';
import {
  EML_EXEMPLO,
  ENDERECO_CENTRAL,
  LIMITE_EML_BYTES,
  caixaExemplo,
  codigoNoAssunto,
  emailParaChamado,
  parsearEml,
  type ItemCaixa,
} from '../lib/email';
import { ROTULO_SENTIMENTO, triar } from '../lib/triagem';
import type { Escopo } from '../lib/operacao';
import { EstadoVazio, TituloComSelo } from '../componentes';
import { baixarArquivo, tempoRelativo } from '../lib/util';
import { useToast } from '../toast';

/** Estado do e-mail em texto curto (lista e leitura usam o mesmo). */
function rotuloEstado(item: ItemCaixa, existente: Chamado | undefined): { texto: string; classe: string } {
  if (item.estado === 'convertido') return { texto: `Virou ${item.chamadoCodigo}`, classe: 'status-resolvido' };
  if (item.estado === 'anexado') return { texto: `Anexado ao ${item.chamadoCodigo}`, classe: 'status-resolvido' };
  if (item.estado === 'descartado') return { texto: 'Arquivado', classe: 'status-fechado' };
  if (existente) return { texto: `Resposta ao ${existente.codigo}`, classe: 'status-em_atendimento' };
  return { texto: 'Novo', classe: 'status-aberto' };
}

function chamadoCitado(item: ItemCaixa, chamados: Chamado[]): Chamado | undefined {
  const codigo = codigoNoAssunto(item.assunto);
  return codigo ? chamados.find((c) => c.codigo === codigo) : undefined;
}

/** Leitura do e-mail escolhido + a decisão sobre ele (converter, anexar, arquivar). */
function LeituraEmail({
  item,
  chamados,
  onVoltar,
  onConverter,
  onAnexar,
  onArquivar,
  onAbrirChamado,
}: {
  item: ItemCaixa;
  chamados: Chamado[];
  onVoltar: () => void;
  onConverter: (c: { categoria: Categoria; prioridade: Prioridade }) => Promise<void>;
  onAnexar: (c: Chamado) => Promise<void>;
  onArquivar: () => void;
  onAbrirChamado: (id: string) => void;
}) {
  const base = emailParaChamado(item);
  const sugestao = triar({ titulo: base.titulo, descricao: base.descricao });
  const [categoria, setCategoria] = useState<Categoria>(sugestao.categoria);
  const [prioridade, setPrioridade] = useState<Prioridade>(sugestao.prioridade);
  const [ocupado, setOcupado] = useState(false);
  const [erroAcao, setErroAcao] = useState('');
  const existente = chamadoCitado(item, chamados);
  const processado = item.estado !== 'novo';
  const destino = item.chamadoCodigo ? chamados.find((c) => c.codigo === item.chamadoCodigo) : undefined;
  const estado = rotuloEstado(item, existente);

  async function executar(fn: () => Promise<void>) {
    setOcupado(true);
    setErroAcao('');
    try {
      await fn();
    } catch {
      setErroAcao('Não consegui concluir agora. O e-mail continua na caixa; tente de novo.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <article className="painel email-leitura" aria-labelledby={`assunto-${item.id}`} data-testid="email-leitura">
      <button type="button" className="link-acao email-voltar" onClick={onVoltar}>
        <ArrowLeft size={16} className="icone" aria-hidden="true" /> Caixa
      </button>
      <header className="email-leitura-topo">
        <h2 id={`assunto-${item.id}`}>{item.assunto}</h2>
        <p className="texto-suave">
          <strong className="email-remetente">{item.nome}</strong> &lt;{item.email}&gt; · {tempoRelativo(item.recebidoEm)}
          {item.origemArquivo ? ` · importado de ${item.origemArquivo}` : ''}
        </p>
      </header>
      <pre className="email-corpo">{item.corpo || '(sem texto)'}</pre>

      {erroAcao && (
        <p className="erro" role="alert">
          {erroAcao}
        </p>
      )}

      {processado ? (
        <div className="email-decisao">
          <p>
            <span className={`badge ${estado.classe}`}>{estado.texto}</span>
          </p>
          {destino && (
            <div className="acoes-form">
              <button type="button" className="botao-primario" onClick={() => onAbrirChamado(destino.id)}>
                Abrir {destino.codigo}
              </button>
            </div>
          )}
        </div>
      ) : existente ? (
        <div className="email-decisao">
          <p className="texto-suave">
            O assunto cita <strong>{existente.codigo}</strong>. A mensagem entra na conversa desse chamado, sem abrir outro.
          </p>
          <div className="acoes-form">
            <button type="button" className="botao-secundario" onClick={onArquivar} disabled={ocupado}>
              Arquivar
            </button>
            <button type="button" className="botao-primario" disabled={ocupado} onClick={() => void executar(() => onAnexar(existente))}>
              <Link2 size={16} className="icone" /> Anexar à conversa do {existente.codigo}
            </button>
          </div>
        </div>
      ) : (
        <div className="email-decisao">
          <p className="email-triagem texto-suave">
            Triagem: {sugestao.motivos[0]} {ROTULO_SENTIMENTO[sugestao.sentimento]}.
          </p>
          <div className="email-classificacao">
            <label>
              Categoria
              <select value={categoria} onChange={(e) => setCategoria(e.target.value as Categoria)}>
                {CATEGORIAS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Prioridade
              <select value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade)}>
                {PRIORIDADES.map((p) => (
                  <option key={p} value={p}>
                    {ROTULO_PRIORIDADE[p]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="acoes-form">
            <button type="button" className="botao-secundario" onClick={onArquivar} disabled={ocupado}>
              Arquivar
            </button>
            <button type="button" className="botao-primario" disabled={ocupado} onClick={() => void executar(() => onConverter({ categoria, prioridade }))}>
              <Ticket size={16} className="icone" /> {ocupado ? 'Criando…' : 'Converter em chamado'}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

/** Caixa de entrada simulada: e-mails de exemplo e .eml importados viram chamados. */
export function CaixaEmail({
  itens,
  chamados,
  onAtualizarItens,
  onConverter,
  onAnexar,
  onAbrirChamado,
}: {
  itens: ItemCaixa[];
  chamados: Chamado[];
  modo: Escopo;
  onAtualizarItens: (itens: ItemCaixa[]) => void;
  onConverter: (item: ItemCaixa, c: { categoria: Categoria; prioridade: Prioridade }, pessoa: string) => Promise<void>;
  onAnexar: (item: ItemCaixa, chamado: Chamado) => Promise<void>;
  onAbrirChamado: (id: string) => void;
}) {
  const notificar = useToast();
  const [aba, setAba] = useState<'novos' | 'processados'>('novos');
  // A leitura procura em todos os itens: depois de converter, o e-mail sai de "Novos"
  // mas continua aberto, mostrando o resultado e o atalho para o chamado.
  const [selId, setSelId] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const novos = itens.filter((i) => i.estado === 'novo');
  const processados = itens.filter((i) => i.estado !== 'novo');
  const lista = (aba === 'novos' ? novos : processados).slice().sort((a, b) => b.recebidoEm.localeCompare(a.recebidoEm));
  const sel = itens.find((i) => i.id === selId) ?? null;

  function trocarAba(nova: 'novos' | 'processados') {
    setAba(nova);
    setSelId(null);
  }

  async function importar(arquivos: FileList | null) {
    if (!arquivos?.length) return;
    if (arquivos.length > 20) {
      notificar('Importe no máximo 20 e-mails por vez.', 'erro');
      return;
    }
    const lidos: ItemCaixa[] = [];
    for (const arq of Array.from(arquivos)) {
      // Respira entre arquivos: lote de .eml grandes não congela a aba.
      await new Promise((r) => setTimeout(r, 0));
      if (itens.length + lidos.length >= 1000) {
        notificar('Caixa no limite de 1.000 e-mails: processe ou descarte os antigos antes de importar mais.', 'erro');
        break;
      }
      if (arq.size > LIMITE_EML_BYTES) {
        notificar(`“${arq.name}” passa de 2 MB. Exporte o e-mail sem anexos grandes.`, 'erro');
        continue;
      }
      try {
        const email = parsearEml(await arq.text());
        lidos.push({ ...email, estado: 'novo', origemArquivo: arq.name });
      } catch (e) {
        notificar(`“${arq.name}”: ${e instanceof Error ? e.message : 'não foi possível ler o arquivo.'}`, 'erro');
      }
    }
    if (entrada.current) entrada.current.value = '';
    if (lidos.length) {
      onAtualizarItens([...lidos, ...itens]);
      setAba('novos');
      setSelId(lidos.length === 1 ? lidos[0].id : null);
      notificar(lidos.length === 1 ? `E-mail “${lidos[0].assunto}” importado.` : `${lidos.length} e-mails importados.`);
    }
  }

  const explicacao =
    'Caixa simulada nos dois modos: os e-mails aqui são exemplos ou arquivos .eml que você importa. ' +
    'Nenhuma caixa de e-mail real é lida e nenhum e-mail é enviado.';

  return (
    <>
      <header className="cabecalho">
        <div>
          <TituloComSelo titulo="Caixa de e-mail" explicacao={explicacao} rotuloSelo="Simulado" />
          <p className="texto-suave">
            Exemplo de como seria a caixa de <code>{ENDERECO_CENTRAL}</code>: nenhuma mensagem real chega aqui ainda. Converta um e-mail de exemplo (ou um .eml importado) em chamado ou anexe à conversa.
          </p>
        </div>
        <div className="cabecalho-acoes email-importar">
          <input
            ref={entrada}
            type="file"
            accept=".eml,message/rfc822"
            multiple
            hidden
            aria-label="Importar arquivo .eml"
            onChange={(e) => void importar(e.target.files)}
          />
          <button type="button" className="link-acao" onClick={() => entrada.current?.click()}>
            Importar .eml
          </button>
          <button type="button" className="link-acao" onClick={() => baixarArquivo('exemplo-chamado.eml', EML_EXEMPLO, 'message/rfc822')}>
            Baixar exemplo
          </button>
        </div>
      </header>

      <div className="abas" role="group" aria-label="Caixa de e-mail">
        <button type="button" aria-pressed={aba === 'novos'} className={aba === 'novos' ? 'ativo' : ''} onClick={() => trocarAba('novos')}>
          Novos <span className="chip-contador">{novos.length}</span>
        </button>
        <button type="button" aria-pressed={aba === 'processados'} className={aba === 'processados' ? 'ativo' : ''} onClick={() => trocarAba('processados')}>
          Processados <span className="chip-contador">{processados.length}</span>
        </button>
      </div>

      <div className={`caixa-layout${sel ? ' caixa-layout-com-leitura' : ''}`}>
        <section className="caixa-lista" aria-label={aba === 'novos' ? 'E-mails novos' : 'E-mails processados'}>
          {lista.length === 0 ? (
            <div className="painel">
              <EstadoVazio
                compacto
                icone={Inbox}
                titulo={aba === 'novos' ? 'Caixa em dia' : 'Nada processado ainda'}
                texto={aba === 'novos' ? 'Importe um .eml do Outlook ou Gmail, ou recarregue os exemplos.' : undefined}
                acao={
                  aba === 'novos'
                    ? {
                        rotulo: 'Recarregar e-mails de exemplo',
                        icone: RotateCcw,
                        onClick: () => {
                          const exemplos = caixaExemplo().filter((e) => !itens.some((i) => i.id === e.id && i.estado === 'novo'));
                          onAtualizarItens([...exemplos, ...itens.filter((i) => !exemplos.some((e) => e.id === i.id))]);
                        },
                      }
                    : undefined
                }
              />
            </div>
          ) : (
            <ul className="emails">
              {lista.slice(0, 50).map((item) => {
                const estado = rotuloEstado(item, item.estado === 'novo' ? chamadoCitado(item, chamados) : undefined);
                const ativo = item.id === selId;
                return (
                  <li key={item.id} data-testid="email-item">
                    <button
                      type="button"
                      className={`email-linha${ativo ? ' ativo' : ''}${item.estado === 'novo' ? ' email-novo' : ''}`}
                      aria-current={ativo ? 'true' : undefined}
                      onClick={() => setSelId(item.id)}
                    >
                      <span className="email-linha-topo">
                        <strong className="email-remetente">{item.nome}</strong>
                        <time dateTime={item.recebidoEm}>{tempoRelativo(item.recebidoEm)}</time>
                      </span>
                      <span className="email-linha-assunto">{item.assunto}</span>
                      <span className="email-linha-meta">
                        <span className={`badge ${estado.classe}`}>{estado.texto}</span>
                        {item.origemArquivo && <span className="texto-suave">importado de {item.origemArquivo}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {lista.length > 50 && (
            <p className="texto-suave">Mostrando os 50 mais recentes de {lista.length}. Processe os antigos para ver o restante.</p>
          )}
        </section>

        {sel ? (
          <LeituraEmail
            key={sel.id}
            item={sel}
            chamados={chamados}
            onVoltar={() => setSelId(null)}
            onAbrirChamado={onAbrirChamado}
            onConverter={(c) => onConverter(sel, c, emailParaChamado(sel).solicitante)}
            onAnexar={(ch) => onAnexar(sel, ch)}
            onArquivar={() => onAtualizarItens(itens.map((x) => (x.id === sel.id ? { ...x, estado: 'descartado' } : x)))}
          />
        ) : (
          lista.length > 0 && (
            <div className="painel email-leitura email-leitura-vazia">
              <EstadoVazio compacto icone={Mail} titulo="Escolha um e-mail" texto="Ele abre aqui para você ler e decidir." />
            </div>
          )
        )}
      </div>
    </>
  );
}
