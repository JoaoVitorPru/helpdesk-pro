import { useId, useState } from 'react';
import { Check, Copy, Pencil, Plug, Plus, Send, Trash, Unplug, Webhook as IconeWebhook } from 'lucide-react';
import {
  EVENTOS_WEBHOOK,
  exemploPayloadSupabase,
  montarPayload,
  resumoDisparo,
  validarWebhook,
  type DisparoWebhook,
  type EventoWebhook,
  type Webhook,
} from '../lib/webhooks';
import { chamadosSeed } from '../lib/seed';
import type { Escopo } from '../lib/operacao';
import { ConfirmarModal, EstadoVazio, Modal, SecaoRecolhivel, TituloComSelo } from '../componentes';
import { formatarData } from '../lib/util';
import {
  CATALOGO_INTEGRACOES,
  rotuloIntegracao,
  alternarConexao,
  estadoIntegracao,
  resumoMarketplace,
  type ConexaoIntegracao,
} from '../lib/marketplace';

const URL_EXEMPLO = 'https://SEU-PROJETO.supabase.co';
const URL_PROJETO_REAL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || URL_EXEMPLO;

function BlocoCodigo({ codigo, rotulo }: { codigo: string; rotulo: string }) {
  const [copiado, setCopiado] = useState(false);
  const [falhou, setFalhou] = useState(false);
  return (
    <div className="bloco-codigo">
      <button
        type="button"
        className="bloco-codigo-copiar"
        aria-label={`Copiar: ${rotulo}`}
        onClick={() => {
          if (!navigator.clipboard?.writeText) {
            setFalhou(true);
            return;
          }
          void navigator.clipboard
            .writeText(codigo)
            .then(() => {
              setFalhou(false);
              setCopiado(true);
              setTimeout(() => setCopiado(false), 1500);
            })
            .catch(() => setFalhou(true));
        }}
      >
        {copiado ? <Check size={14} /> : <Copy size={14} />}
        {copiado ? 'Copiado' : falhou ? 'Selecione e copie' : 'Copiar'}
      </button>
      <pre>
        <code>{codigo}</code>
      </pre>
    </div>
  );
}

/** Código fica fechado: a tela mostra o que cada coisa faz; o exemplo abre quando se pede. */
function ExemploCodigo({ codigo, rotulo }: { codigo: string; rotulo: string }) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  return (
    <div className="exemplo-codigo">
      <button type="button" className="link-acao" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto((v) => !v)}>
        {aberto ? 'Esconder exemplo' : 'Ver exemplo'}
        <span className="visualmente-oculto">: {rotulo}</span>
      </button>
      <div id={id} hidden={!aberto}>
        {aberto && <BlocoCodigo rotulo={rotulo} codigo={codigo} />}
      </div>
    </div>
  );
}

interface Endpoint {
  metodo: 'GET' | 'POST' | 'PATCH';
  caminho: string;
  titulo: string;
  quem: string;
  curl: string;
}

const H = `  -H "apikey: $SUPABASE_ANON_KEY" \\\n  -H "Authorization: Bearer $TOKEN"`;

function endpoints(urlProjeto: string): Endpoint[] {
  return [
  {
    metodo: 'GET',
    caminho: '/rest/v1/chamados',
    titulo: 'Listar chamados ativos',
    quem: 'Técnico vê todos; solicitante só os próprios (RLS).',
    curl: `curl "${urlProjeto}/rest/v1/chamados?select=codigo,titulo,status,prioridade,criado_em&status=in.(aberto,em_atendimento)&order=criado_em.desc" \\\n${H}`,
  },
  {
    metodo: 'GET',
    caminho: '/rest/v1/chamados?codigo=eq.…',
    titulo: 'Um chamado com comentários e histórico',
    quem: 'Quem pode ler o chamado.',
    curl: `curl "${urlProjeto}/rest/v1/chamados?codigo=eq.CH-1049&select=*,comentarios(texto,criado_em),historico(descricao,criado_em)" \\\n${H}`,
  },
  {
    metodo: 'POST',
    caminho: '/rest/v1/chamados',
    titulo: 'Abrir chamado',
    quem: 'Qualquer usuário autenticado, sempre em nome dele mesmo (solicitante_id = auth.uid()).',
    curl: `curl -X POST "${urlProjeto}/rest/v1/chamados" \\\n${H} \\\n  -H "Content-Type: application/json" \\\n  -H "Prefer: return=representation" \\\n  -d '{"titulo":"VPN não conecta em casa","descricao":"Erro 809 ao conectar desde ontem à noite.","categoria":"Rede","prioridade":"alta","departamento":"Comercial","solicitante_id":"<seu-uuid>"}'`,
  },
  {
    metodo: 'PATCH',
    caminho: '/rest/v1/chamados?id=eq.…',
    titulo: 'Mudar status / atribuir',
    quem: 'Só técnico (policy chamados_atualizacao_tecnico).',
    curl: `curl -X PATCH "${urlProjeto}/rest/v1/chamados?id=eq.<uuid-do-chamado>" \\\n${H} \\\n  -H "Content-Type: application/json" \\\n  -d '{"status":"em_atendimento","tecnico_id":"<uuid-do-tecnico>"}'`,
  },
  {
    metodo: 'POST',
    caminho: '/rest/v1/comentarios',
    titulo: 'Comentar',
    quem: 'Técnico ou quem abriu o chamado.',
    curl: `curl -X POST "${urlProjeto}/rest/v1/comentarios" \\\n${H} \\\n  -H "Content-Type: application/json" \\\n  -d '{"chamado_id":"<uuid-do-chamado>","autor_id":"<seu-uuid>","texto":"Reiniciei o roteador, pode testar?"}'`,
  },
  {
    metodo: 'POST',
    caminho: '/rest/v1/rpc/avaliar_chamado',
    titulo: 'Avaliar atendimento (1–5)',
    quem: 'Só quem abriu, depois de resolvido (função controlada).',
    curl: `curl -X POST "${urlProjeto}/rest/v1/rpc/avaliar_chamado" \\\n${H} \\\n  -H "Content-Type: application/json" \\\n  -d '{"p_chamado":"<uuid-do-chamado>","p_nota":5}'`,
  },
  ];
}

const curlToken = (urlProjeto: string) => `curl -X POST "${urlProjeto}/auth/v1/token?grant_type=password" \\
  -H "apikey: $SUPABASE_ANON_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"email":"voce@empresa.com","password":"sua-senha"}'
# → copie "access_token" da resposta para a variável TOKEN`;

function DocApi({ demo }: { demo: boolean }) {
  // Na demonstração, endereço de exemplo: a URL real do projeto não aparece.
  const urlProjeto = demo ? URL_EXEMPLO : URL_PROJETO_REAL;
  const exemplo = chamadosSeed()[0];
  const payloadApp = JSON.stringify(montarPayload('chamado.status_alterado', exemplo, { ...exemplo, status: 'aberto' }, new Date(exemplo.atualizadoEm)), null, 2);
  return (
    <div className="doc-api hub-pagina hub-leitura">
      <p className="aviso-simulacao">
        API REST que o Supabase gera do esquema, com as mesmas regras de acesso (RLS) do app: o token define o que cada
        pessoa vê e altera. Nunca use a chave <code>service_role</code> fora do servidor.
      </p>

      <section aria-labelledby="titulo-api-auth">
        <h2 id="titulo-api-auth" className="hub-h2">Autenticação</h2>
        <p>
          Toda chamada leva a <strong>anon key</strong> no cabeçalho <code>apikey</code> e o token do usuário em{' '}
          <code>Authorization: Bearer</code>.
        </p>
        <p className="texto-suave">
          Base: <code>{urlProjeto}</code>
          {demo && ' (endereço de exemplo da demonstração).'}
          {!demo && urlProjeto === URL_EXEMPLO && ' (sem variáveis de ambiente neste build — troque pelo seu projeto).'}
        </p>
        <ExemploCodigo rotulo="obter token" codigo={curlToken(urlProjeto)} />
      </section>

      <section aria-labelledby="titulo-api-endpoints">
        <h2 id="titulo-api-endpoints" className="hub-h2">Endpoints</h2>
        <ul className="lista-hub lista-endpoints">
          {endpoints(urlProjeto).map((e) => (
            <li key={e.titulo} className="endpoint">
              <span className="lista-hub-principal">
                <span>
                  <span className={`metodo metodo-${e.metodo.toLowerCase()}`}>{e.metodo}</span> <strong>{e.titulo}</strong>
                </span>
                <span className="texto-suave">
                  <code>{e.caminho}</code> · {e.quem}
                </span>
                <ExemploCodigo rotulo={e.titulo} codigo={e.curl} />
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="titulo-api-sdk-mcp">
        <h2 id="titulo-api-sdk-mcp" className="hub-h2">SDK e MCP (exemplos no repositório)</h2>
        <p>
          Para operar por fora do app sem custo novo: um cliente de exemplo em JavaScript (
          <code>examples/sdk-exemplo.mjs</code>) e um servidor MCP local (
          <code>tools/mcp-server.mjs</code>, Node puro) para um agente de IA listar, buscar, abrir e comentar
          chamados — sempre com o token de um usuário real e as mesmas regras de acesso (RLS). Não há pacote no
          npm nem servidor hospedado; o passo a passo honesto está em <code>docs/sdk-mcp.md</code>.
        </p>
        <ExemploCodigo
          rotulo="rodar o exemplo de SDK"
          codigo={`SUPABASE_URL=${urlProjeto} \
SUPABASE_ANON_KEY=... \
HELPDESK_EMAIL=voce@empresa.com HELPDESK_SENHA=... \
node examples/sdk-exemplo.mjs`}
        />
        <ExemploCodigo
          rotulo="configurar o servidor MCP local"
          codigo={JSON.stringify(
            {
              mcpServers: {
                'helpdesk-pro': {
                  command: 'node',
                  args: ['tools/mcp-server.mjs'],
                  env: {
                    SUPABASE_URL: urlProjeto,
                    SUPABASE_ANON_KEY: '...',
                    HELPDESK_TOKEN: '<access_token de um usuário real>',
                  },
                },
              },
            },
            null,
            2,
          )}
        />
      </section>

      <div>
        <SecaoRecolhivel id="api-webhook-supabase" titulo="Webhook de mudança de status" resumo="Database Webhooks do Supabase">
          <p>
            No Supabase: <strong>Database → Webhooks → Create a new hook</strong>, tabela <code>chamados</code>, eventos{' '}
            <code>INSERT</code> e <code>UPDATE</code>, POST para a sua URL com um cabeçalho de segredo (ex.:{' '}
            <code>Authorization: Bearer …</code>). Quem recebe compara <code>record.status</code> com{' '}
            <code>old_record.status</code>.
          </p>
          <ExemploCodigo rotulo="payload do Database Webhook" codigo={exemploPayloadSupabase()} />
          <p className="texto-suave">Na demonstração, a aba Webhooks simula disparos com este payload, já “mastigado” pelo app:</p>
          <ExemploCodigo rotulo="payload simulado do app" codigo={payloadApp} />
        </SecaoRecolhivel>
      </div>
    </div>
  );
}

function EditorWebhook({ inicial, onSalvar, onFechar }: { inicial: Webhook; onSalvar: (w: Webhook) => void; onFechar: () => void }) {
  const [w, setW] = useState(inicial);
  const [erro, setErro] = useState('');
  function alternar(ev: EventoWebhook) {
    setW((x) => ({ ...x, eventos: x.eventos.includes(ev) ? x.eventos.filter((e) => e !== ev) : [...x.eventos, ev] }));
  }
  function salvar(e: React.FormEvent) {
    e.preventDefault();
    const problema = validarWebhook(w);
    if (problema) {
      setErro(problema);
      return;
    }
    onSalvar({ ...w, nome: w.nome.trim(), url: w.url.trim() });
  }
  return (
    <Modal titulo={inicial.nome ? `Editar “${inicial.nome}”` : 'Novo webhook'} onFechar={onFechar}>
      <form className="form-config" onSubmit={salvar}>
        <label>
          Nome
          <input maxLength={200} value={w.nome} onChange={(e) => setW({ ...w, nome: e.target.value })} placeholder="Ex.: Planilha de indicadores" />
        </label>
        <label>
          URL (HTTPS)
          <input maxLength={2000} className="mono" value={w.url} onChange={(e) => setW({ ...w, url: e.target.value })} placeholder="https://…" />
        </label>
        <fieldset>
          <legend>Eventos</legend>
          {EVENTOS_WEBHOOK.map((ev) => (
            <label key={ev.id} className="check">
              <input type="checkbox" checked={w.eventos.includes(ev.id)} onChange={() => alternar(ev.id)} />
              {ev.rotulo} <code className="texto-suave">{ev.id}</code>
            </label>
          ))}
        </fieldset>
        <label className="check">
          <input type="checkbox" checked={w.ativo} onChange={(e) => setW({ ...w, ativo: e.target.checked })} />
          Ativo
        </label>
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
            Salvar webhook
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Documentação da API (PostgREST do Supabase) + webhooks configuráveis com log simulado. */
export function Integracoes({
  webhooks,
  disparos,
  modo,
  usuarioNome = '',
  conexoes = [],
  onSalvar,
  onLimparLog,
  onRegistrarDisparo,
  onSalvarConexoes,
}: {
  webhooks: Webhook[];
  disparos: DisparoWebhook[];
  modo: Escopo;
  usuarioNome?: string;
  conexoes?: ConexaoIntegracao[];
  onSalvar: (lista: Webhook[], detalhe: string) => void;
  onLimparLog: () => void;
  onRegistrarDisparo?: (d: DisparoWebhook) => void;
  onSalvarConexoes?: (lista: ConexaoIntegracao[], detalhe: string) => void;
}) {
  const [aba, setAba] = useState<'marketplace' | 'api' | 'webhooks' | 'log'>('api');
  const demo = modo === 'demo';
  const resumo = resumoMarketplace(conexoes, demo ? 'demo' : 'real');
  const [editando, setEditando] = useState<Webhook | null>(null);
  const [excluindo, setExcluindo] = useState<Webhook | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);

  function testar(w: Webhook) {
    const exemplo = chamadosSeed()[0];
    const agora = new Date();
    onRegistrarDisparo?.({
      id: `dp-teste-${agora.getTime().toString(36)}`,
      webhookId: w.id,
      webhookNome: w.nome,
      url: w.url,
      evento: w.eventos[0] ?? 'chamado.criado',
      chamadoCodigo: exemplo.codigo,
      em: agora.toISOString(),
      resultado: 'simulado',
      teste: true,
      payload: montarPayload(w.eventos[0] ?? 'chamado.criado', exemplo, null, agora),
    });
    setAba('log');
  }

  return (
    <>
      <header className="cabecalho">
        <div>
          <TituloComSelo titulo="API e webhooks" rotuloSelo={demo ? 'Demo' : 'Conta real'} explicacao={`${demo ? 'Na demonstração' : 'Na conta real'}, os disparos de webhook dentro do app são simulados: geram o payload e um registro no log, sem sair daqui. “Conectada (simulação)” só registra a conexão. WhatsApp oficial exige custo aprovado e nunca é ligado por conta própria.`} />
        </div>
        {aba === 'webhooks' && (
          <div className="cabecalho-acoes">
            <button
              type="button"
              className="botao-primario"
              onClick={() => setEditando({ id: `wh-${Date.now().toString(36)}`, nome: '', url: 'https://', eventos: ['chamado.status_alterado'], ativo: true })}
            >
              <Plus size={16} className="icone" /> Novo webhook
            </button>
          </div>
        )}
      </header>

      <div className="abas abas-discretas" role="group" aria-label="Integrações">
        <button type="button" aria-pressed={aba === 'marketplace'} className={aba === 'marketplace' ? 'ativo' : ''} onClick={() => setAba('marketplace')}>
          Marketplace <span className="abas-contagem">{resumo.simuladasConectadas}/{resumo.conectaveis} simuladas</span>
        </button>
        <button type="button" aria-pressed={aba === 'api'} className={aba === 'api' ? 'ativo' : ''} onClick={() => setAba('api')}>
          API REST
        </button>
        <button type="button" aria-pressed={aba === 'webhooks'} className={aba === 'webhooks' ? 'ativo' : ''} onClick={() => setAba('webhooks')}>
          Webhooks <span className="abas-contagem">{webhooks.filter((w) => w.ativo).length} ativos</span>
        </button>
        <button type="button" aria-pressed={aba === 'log'} className={aba === 'log' ? 'ativo' : ''} onClick={() => setAba('log')}>
          Disparos <span className="abas-contagem">{disparos.length}</span>
        </button>
      </div>

      {aba === 'marketplace' && (
        <>
          <ul className="grade-marketplace">
            {CATALOGO_INTEGRACOES.map((item) => {
              const estado = estadoIntegracao(item, conexoes, demo ? 'demo' : 'real');
              const conexao = conexoes.find((c) => c.integracaoId === item.id);
              return (
                <li key={item.id} className="painel cartao-integracao">
                  <h2>{item.nome}</h2>
                  <p>
                    <span className="texto-suave">{item.categoria} · </span>
                    {item.descricao}
                  </p>
                  <details className="como-funciona-v8">
                    <summary>Como funciona</summary>
                    <p>{item.comoFunciona}</p>
                  </details>
                  <div className="acoes-integracao">
                    <span className={`badge badge-integracao-${estado}`}>{rotuloIntegracao(item, estado)}</span>
                    {item.natureza === 'simulada' && onSalvarConexoes && (
                      <button
                        type="button"
                        className={estado === 'conectada-simulada' ? 'botao-secundario botao-pequeno' : 'botao-primario botao-pequeno'}
                        onClick={() =>
                          onSalvarConexoes(
                            alternarConexao(conexoes, item, usuarioNome),
                            `${estado === 'conectada-simulada' ? 'desconectou' : 'conectou (simulação)'} a integração ${item.nome}`,
                          )
                        }
                      >
                        {estado === 'conectada-simulada' ? (
                          <>
                            <Unplug size={14} className="icone" /> Desconectar
                          </>
                        ) : (
                          <>
                            <Plug size={14} className="icone" /> Conectar
                          </>
                        )}
                      </button>
                    )}
                    {conexao && (
                      <small className="texto-suave">
                        por {conexao.porQuem} · {formatarData(conexao.conectadaEm)}
                      </small>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {aba === 'api' && <DocApi demo={demo} />}

      {aba === 'webhooks' &&
        (webhooks.length === 0 ? (
          <EstadoVazio icone={IconeWebhook} titulo="Nenhum webhook" />
        ) : (
          <ul className="lista-hub lista-webhooks">
            {webhooks.map((w) => (
              <li key={w.id} className={`cartao-config${w.ativo ? '' : ' inativa'}`}>
                <div className="cartao-config-topo">
                  <h2 className="hub-item-nome">{w.nome}</h2>
                  <div className="cartao-config-acoes">
                    <button
                      type="button"
                      className="botao-secundario botao-pequeno"
                      onClick={() => testar(w)}
                      disabled={!w.ativo}
                      title={w.ativo ? 'Gera um disparo de teste com um chamado de exemplo (simulado, nada sai daqui)' : 'Webhook desativado: ative para testar'}
                    >
                      <Send size={14} className="icone" /> Testar
                    </button>
                    <button type="button" className="botao-icone-claro" aria-label={`Editar ${w.nome}`} onClick={() => setEditando(w)}>
                      <Pencil size={16} />
                    </button>
                    <button type="button" className="botao-icone-claro" aria-label={`Excluir ${w.nome}`} onClick={() => setExcluindo(w)}>
                      <Trash size={16} />
                    </button>
                  </div>
                </div>
                <p className="mono cartao-config-texto">{w.url}</p>
                <p className="texto-suave cartao-config-tags">
                  {w.eventos.map((e, i) => (
                    <span key={e}>
                      {i > 0 && ' · '}
                      <code>{e}</code>
                    </span>
                  ))}
                  {!w.ativo && ' · desativado'}
                </p>
              </li>
            ))}
          </ul>
        ))}

      {aba === 'log' && (
        <section className="painel sem-padding">
          {disparos.length === 0 ? (
            <EstadoVazio icone={IconeWebhook} titulo="Nenhum disparo ainda" texto="Mude o status de um chamado ou use “Testar” num webhook." />
          ) : (
            <>
              <ul className="log-disparos">
                {disparos.map((d) => (
                  <li key={d.id}>
                    <button type="button" aria-expanded={aberto === d.id} onClick={() => setAberto(aberto === d.id ? null : d.id)}>
                      <span className="selo-simulado">{d.teste ? 'teste · chamado de exemplo' : 'simulado'}</span>
                      <span className="log-disparo-resumo">
                        <strong>{resumoDisparo(d)}</strong>
                        <small className="texto-suave">
                          POST {d.url} · {d.webhookNome} · {formatarData(d.em)}
                        </small>
                      </span>
                    </button>
                    {aberto === d.id && <BlocoCodigo rotulo={`payload ${d.evento}`} codigo={JSON.stringify(d.payload, null, 2)} />}
                  </li>
                ))}
              </ul>
              <div className="tabela-rodape">
                <button type="button" className="botao-secundario botao-pequeno" onClick={onLimparLog}>
                  Limpar log
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {editando && (
        <EditorWebhook
          inicial={editando}
          onFechar={() => setEditando(null)}
          onSalvar={(w) => {
            const existe = webhooks.some((x) => x.id === w.id);
            onSalvar(existe ? webhooks.map((x) => (x.id === w.id ? w : x)) : [...webhooks, w], `${existe ? 'editou' : 'criou'} o webhook “${w.nome}”`);
            setEditando(null);
          }}
        />
      )}
      {excluindo && (
        <ConfirmarModal
          titulo="Excluir webhook?"
          mensagem={<p>O webhook <strong>{excluindo.nome}</strong> deixa de receber eventos.</p>}
          rotuloConfirmar="Excluir webhook"
          onCancelar={() => setExcluindo(null)}
          onConfirmar={() => {
            onSalvar(webhooks.filter((x) => x.id !== excluindo.id), `excluiu o webhook “${excluindo.nome}”`);
            setExcluindo(null);
          }}
        />
      )}
    </>
  );
}
