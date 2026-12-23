import { useRef, useState } from 'react';
import { Archive, Download, FileUp, Inbox, Link2, Mail, MailOpen, RotateCcw, Sparkles, Ticket } from 'lucide-react';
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
import { Avatar, EstadoVazio } from '../componentes';
import { baixarArquivo, tempoRelativo } from '../lib/util';
import { useToast } from '../toast';

const baixarTexto = baixarArquivo;

function ItemEmail({
  item,
  chamados,
  onConverter,
  onAnexar,
  onDescartar,
  onAbrirChamado,
}: {
  item: ItemCaixa;
  chamados: Chamado[];
  onConverter: (c: { categoria: Categoria; prioridade: Prioridade }) => Promise<void>;
  onAnexar: (c: Chamado) => Promise<void>;
  onDescartar: () => void;
  onAbrirChamado: (id: string) => void;
}) {
  const base = emailParaChamado(item);
  const sugestao = triar({ titulo: base.titulo, descricao: base.descricao });
  const [categoria, setCategoria] = useState<Categoria>(sugestao.categoria);
  const [prioridade, setPrioridade] = useState<Prioridade>(sugestao.prioridade);
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erroAcao, setErroAcao] = useState('');
  const codigo = codigoNoAssunto(item.assunto);
  const existente = codigo ? chamados.find((c) => c.codigo === codigo) : undefined;
  const processado = item.estado !== 'novo';
  const destino = item.chamadoCodigo ? chamados.find((c) => c.codigo === item.chamadoCodigo) : undefined;

  async function executar(fn: () => Promise<void>) {
    setOcupado(true);
    setErroAcao('');
    try {
      await fn();
    } catch {
      setErroAcao('Não consegui concluir agora. O item continua na caixa; tente de novo.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <li className={`email-item${processado ? ' email-processado' : ''}`} data-testid="email-item">
      {erroAcao && (
        <p className="erro" role="alert">
          {erroAcao}
        </p>
      )}
      <div className="email-cabeca">
        <Avatar nome={item.nome} />
        <div className="email-de">
          <strong>{item.nome}</strong>
          <small className="texto-suave">
            {item.email} · {tempoRelativo(item.recebidoEm)}
            {item.origemArquivo ? ` · importado de ${item.origemArquivo}` : ''}
          </small>
        </div>
        {processado ? (
          <span className="badge status-resolvido">
            {item.estado === 'convertido' ? `Virou ${item.chamadoCodigo}` : item.estado === 'anexado' ? `Anexado ao ${item.chamadoCodigo}` : 'Arquivado'}
          </span>
        ) : existente ? (
          <span className="badge status-em_atendimento">
            <Link2 size={12} className="icone" /> Resposta ao {existente.codigo}
          </span>
        ) : (
          <span className="badge status-aberto">Novo</span>
        )}
      </div>
      <button type="button" className="email-assunto" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        {aberto ? <MailOpen size={16} aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}
        <span>{item.assunto}</span>
      </button>
      {aberto ? <pre className="email-corpo">{item.corpo || '(sem texto)'}</pre> : <p className="email-previa">{item.corpo.slice(0, 160)}{item.corpo.length > 160 ? '…' : ''}</p>}

      {!processado && (
        <div className="email-acoes">
          {existente ? (
            <>
              <p className="texto-suave">
                O assunto cita <strong>{existente.codigo}</strong>: em vez de abrir chamado duplicado, a mensagem entra na conversa dele.
              </p>
              <div className="acoes-form">
                <button type="button" className="botao-secundario" onClick={onDescartar} disabled={ocupado}>
                  <Archive size={16} className="icone" /> Arquivar
                </button>
                <button type="button" className="botao-primario" disabled={ocupado} onClick={() => void executar(() => onAnexar(existente))}>
                  <Link2 size={16} className="icone" /> Anexar à conversa do {existente.codigo}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="email-triagem">
                <Sparkles size={14} aria-hidden="true" /> Triagem: {sugestao.motivos[0]} {ROTULO_SENTIMENTO[sugestao.sentimento]}.
              </p>
              <div className="grade-form email-classificacao">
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
                <button type="button" className="botao-secundario" onClick={onDescartar} disabled={ocupado}>
                  <Archive size={16} className="icone" /> Arquivar
                </button>
                <button type="button" className="botao-primario" disabled={ocupado} onClick={() => void executar(() => onConverter({ categoria, prioridade }))}>
                  <Ticket size={16} className="icone" /> {ocupado ? 'Criando…' : 'Converter em chamado'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {processado && destino && (
        <button type="button" className="link-inline email-ir" onClick={() => onAbrirChamado(destino.id)}>
          Abrir {destino.codigo}
        </button>
      )}
    </li>
  );
}

/** Caixa de entrada simulada: e-mails de exemplo e .eml importados viram chamados. */
export function CaixaEmail({
  itens,
  chamados,
  modo,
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
  const entrada = useRef<HTMLInputElement>(null);
  const novos = itens.filter((i) => i.estado === 'novo');
  const processados = itens.filter((i) => i.estado !== 'novo');
  const lista = (aba === 'novos' ? novos : processados).slice().sort((a, b) => b.recebidoEm.localeCompare(a.recebidoEm));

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
      notificar(lidos.length === 1 ? `E-mail “${lidos[0].assunto}” importado.` : `${lidos.length} e-mails importados.`);
    }
  }

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Caixa de e-mail</h1>
          <p className="texto-suave">
            Mensagens enviadas para <code>{ENDERECO_CENTRAL}</code> viram chamados — e respostas com o código no assunto
            voltam para a conversa certa.
          </p>
        </div>
        <div className="cabecalho-acoes">
          <input
            ref={entrada}
            type="file"
            accept=".eml,message/rfc822"
            multiple
            hidden
            aria-label="Importar arquivo .eml"
            onChange={(e) => void importar(e.target.files)}
          />
          <button type="button" className="botao-primario" onClick={() => entrada.current?.click()}>
            <FileUp size={16} className="icone" />
            Importar .eml
          </button>
          <button type="button" className="botao-secundario" onClick={() => baixarTexto('exemplo-chamado.eml', EML_EXEMPLO, 'message/rfc822')}>
            <Download size={16} className="icone" />
            <span className="rotulo-opcional">.eml de exemplo</span>
          </button>
        </div>
      </header>

      <p className="aviso-simulacao">
        <strong>Caixa simulada.</strong> {modo === 'demo' ? 'Na demonstração' : 'Neste navegador'}, os e-mails são exemplos
        fictícios ou arquivos .eml que você importa — nenhuma caixa real é lida e nada é enviado. Para ligar num provedor de
        verdade (webhook de e-mail de entrada → Edge Function), veja o README.
      </p>

      <div className="abas" role="group" aria-label="Caixa de e-mail">
        <button type="button" aria-pressed={aba === 'novos'} className={aba === 'novos' ? 'ativo' : ''} onClick={() => setAba('novos')}>
          Novos <span className="chip-contador">{novos.length}</span>
        </button>
        <button type="button" aria-pressed={aba === 'processados'} className={aba === 'processados' ? 'ativo' : ''} onClick={() => setAba('processados')}>
          Processados <span className="chip-contador">{processados.length}</span>
        </button>
      </div>

      {lista.length === 0 ? (
        <section className="painel">
          <EstadoVazio
            icone={Inbox}
            titulo={aba === 'novos' ? 'Caixa em dia' : 'Nada processado ainda'}
            texto={aba === 'novos' ? 'Importe um .eml exportado do Outlook/Gmail ou recarregue os exemplos.' : undefined}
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
        </section>
      ) : (
        <ul className="emails">
          {lista.slice(0, 50).map((item) => (
            <ItemEmail
              key={item.id}
              item={item}
              chamados={chamados}
              onAbrirChamado={onAbrirChamado}
              onConverter={(c) => onConverter(item, c, emailParaChamado(item).solicitante)}
              onAnexar={(ch) => onAnexar(item, ch)}
              onDescartar={() => onAtualizarItens(itens.map((x) => (x.id === item.id ? { ...x, estado: 'descartado' } : x)))}
            />
          ))}
        </ul>
      )}
      {lista.length > 50 && (
        <p className="texto-suave">Mostrando os 50 mais recentes de {lista.length}. Processe os antigos para ver o restante.</p>
      )}
    </>
  );
}
