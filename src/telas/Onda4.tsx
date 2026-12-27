// Onda 4 (v8.4): página de status pública + gestão, widget de chat
// embutível, CMDB com impacto, ordem de serviço em campo (offline local) e
// importação CSV com prévia. Identidade "balcão", português didático.
import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as EventoPonteiro } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Eraser,
  FileUp,
  Link2,
  MapPin,
  MessageCircle,
  Moon,
  Network,
  PenLine,
  Plus,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { gerarCsv, type Chamado } from '../lib/domain';
import type { Ativo } from '../lib/ativos';
import type { Empresa } from '../lib/empresas';
import { carregarParte, type Escopo } from '../lib/operacao';
import { salvarTema, temaInicial, type Tema } from '../lib/armazenamento';
import { comprimirImagem } from '../lib/imagem';
import { formatarData } from '../lib/util';
import {
  ROTULO_ESTADO_INCIDENTE,
  ROTULO_ESTADO_ORDEM,
  ROTULO_ESTADO_SERVICO,
  ROTULO_RELACIONAMENTO,
  ROTULO_TIPO_ITEM,
  afetadosPorQueda,
  agendaDoDia,
  analisarImportacao,
  ativoDaLinha,
  avisoParaSolicitante,
  criarOrdem,
  dependenciasDe,
  historicoRecente,
  incidentesAtivos,
  modeloCsv,
  mudarEstadoOrdem,
  mudarEstadoServico,
  pendenciasConclusao,
  resumoStatus,
  sincronizarOrdens,
  snippetWidget,
  solicitanteDaLinha,
  validarIncidente,
  validarRelacionamento,
  validarVinculoCmdb,
  type AnaliseImportacao,
  type DadosOnda4,
  type EstadoIncidente,
  type EstadoOrdem,
  type EstadoServico,
  type IncidenteStatus,
  type ItemConfig,
  type LinhaImportacao,
  type OrdemServico,
  type TipoImportacao,
  type TipoItemConfig,
  type TipoRelacionamento,
} from '../lib/onda4';
import { EstadoVazio, MarcaIcone, SeloDemo, TituloComSelo } from '../componentes';
import { WidgetChat, useConversasPublicas } from './Chat';
import { carregarStatusPublico } from '../lib/sincronizacao';

type SalvarOnda4 = (dados: DadosOnda4, detalhe: string) => void;

const horaData = (iso: string) => formatarData(iso);

function PontoEstado({ estado }: { estado: EstadoServico }) {
  return <span className={`ponto-estado ponto-${estado}`} aria-hidden="true" />;
}

function baixarTexto(nome: string, texto: string, tipo = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + texto], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Aviso de incidente dentro do app (broadcast para solicitantes)
// ---------------------------------------------------------------------------

const CHAVE_AVISO_VISTO = 'helpdesk-pro-aviso-incidente-visto';

export function AvisoIncidente({ dados, empresaId }: { dados: DadosOnda4; empresaId?: string | null }) {
  const aviso = avisoParaSolicitante(dados.incidentes, empresaId ?? null);
  const marca = aviso ? `${aviso.id}:${aviso.atualizadoEm}` : '';
  const [visto, setVisto] = useState(() => {
    try { return localStorage.getItem(CHAVE_AVISO_VISTO) ?? ''; } catch { return ''; }
  });
  if (!aviso || visto === marca) return null;
  return (
    <div className={`aviso-incidente${aviso.maior ? ' aviso-incidente-maior' : ''}`} role="alert">
      <AlertTriangle size={18} aria-hidden="true" />
      <p>
        <strong>{aviso.maior ? 'Incidente importante: ' : 'Aviso: '}{aviso.titulo}.</strong>{' '}
        {aviso.mensagem} <a href="#/status">Ver a página de status</a>
      </p>
      <button
        type="button"
        className="botao-secundario botao-pequeno"
        onClick={() => {
          setVisto(marca);
          try { localStorage.setItem(CHAVE_AVISO_VISTO, marca); } catch { /* ignora */ }
        }}
      >
        Entendi
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Página de status pública (#/status), sem login
// ---------------------------------------------------------------------------

export function PaginaStatusPublica() {
  const [tema, setTema] = useState<Tema>(temaInicial);
  const [dados, setDados] = useState<DadosOnda4>(() => carregarParte('demo', 'onda4'));
  const [doBanco, setDoBanco] = useState(false);
  // Com supabase/v13.sql executado, a página reflete o banco (leitura pública
  // só do que é de todas as empresas); sem ele, reflete este navegador.
  useEffect(() => {
    let ativo = true;
    carregarStatusPublico().then((remoto) => {
      if (!ativo || !remoto?.servicos?.length) return;
      setDoBanco(true);
      setDados((atual) => ({
        ...atual,
        servicos: remoto.servicos!,
        incidentes: remoto.incidentes ?? atual.incidentes,
        historico: remoto.historico ?? atual.historico,
      }));
    });
    return () => { ativo = false; };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    salvarTema(tema);
  }, [tema]);
  useEffect(() => {
    document.title = 'Status dos serviços · HelpDesk Pro';
    return () => { document.title = 'HelpDesk Pro'; };
  }, []);
  const servicos = dados.servicos.filter((s) => s.empresaId === null);
  const resumo = resumoStatus(servicos);
  const ativos = incidentesAtivos(dados.incidentes, null);
  const historico = historicoRecente(dados.incidentes, dados.historico);
  return (
    <main className="pagina-publica">
      <header className="publica-topo">
        <span className="publica-marca"><MarcaIcone /> HelpDesk Pro</span>
        <button type="button" className="botao-secundario botao-pequeno" onClick={() => setTema(tema === 'claro' ? 'escuro' : 'claro')} aria-label="Alternar tema claro/escuro">
          {tema === 'claro' ? <Moon size={16} /> : <Sun size={16} />}
        </button>
      </header>
      <h1>Status dos serviços</h1>
      {doBanco ? (
        <p className="texto-suave">Status publicado pela equipe de suporte, direto do banco de dados.</p>
      ) : (
        <p className="texto-suave">
          <SeloDemo explicacao="Página de demonstração: os serviços e incidentes abaixo são os guardados neste navegador, não o status oficial de uma empresa." />{' '}
          Página de demonstração: reflete este navegador.
        </p>
      )}
      <p className={`status-resumo status-resumo-${resumo.estado}`} role="status">
        <PontoEstado estado={resumo.estado} /> {resumo.texto}
      </p>
      {ativos.length > 0 && (
        <section aria-label="Incidentes em andamento" className="painel">
          <h2>Incidentes em andamento</h2>
          <ul className="lista-simples">
            {ativos.map((i) => (
              <li key={i.id}>
                <strong>{i.titulo}</strong>{i.maior && <span className="badge badge-vermelho">incidente maior</span>}
                <span className="texto-suave"> {ROTULO_ESTADO_INCIDENTE[i.estado]} · atualizado {horaData(i.atualizadoEm)}</span>
                <p>{i.mensagem}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="Serviços" className="painel">
        <h2>Serviços</h2>
        <ul className="lista-status">
          {servicos.map((s) => (
            <li key={s.id}>
              <PontoEstado estado={s.estado} />
              <span className="status-nome"><strong>{s.nome}</strong><small className="texto-suave">{s.descricao}</small></span>
              <span className={`status-rotulo status-rotulo-${s.estado}`}>{ROTULO_ESTADO_SERVICO[s.estado]}</span>
            </li>
          ))}
        </ul>
      </section>
      {historico.length > 0 && (
        <section aria-label="Histórico recente" className="painel">
          <h2>Histórico recente</h2>
          <ul className="lista-simples">
            {historico.map((h, i) => (
              <li key={`${h.em}-${i}`}><span className="texto-suave">{horaData(h.em)} — </span>{h.texto}</li>
            ))}
          </ul>
        </section>
      )}
      <p className="texto-suave">
        Precisa de ajuda? <a href="#/ajuda">Abra a central de ajuda</a> ou{' '}
        <a href="#/widget">fale com a TI pelo chat</a>.
      </p>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Widget de chat embutível: página do iframe (#/widget) + snippet
// ---------------------------------------------------------------------------

export function PaginaWidget() {
  const [conversas, atualizar] = useConversasPublicas();
  useEffect(() => {
    document.title = 'Falar com a TI · HelpDesk Pro';
    return () => { document.title = 'HelpDesk Pro'; };
  }, []);
  return (
    <main className="pagina-widget">
      <h1><MarcaIcone /> Falar com a TI</h1>
      <p className="texto-suave">
        Demonstração sem login: a conversa fica neste navegador e só aparece para o técnico que abrir a
        demonstração no mesmo navegador. Quem entra na conta conversa de verdade, entre aparelhos, pelo
        chat do app.
      </p>
      <WidgetChat
        conversas={conversas}
        onAtualizar={atualizar}
        origem="widget"
        demo
        avisoEscopo="Sem login, a conversa fica neste navegador e aparece para o técnico que abrir a demonstração no mesmo navegador (outra aba). Quem entra na conta conversa entre aparelhos pelo chat no banco — nenhum serviço de terceiro é fingido aqui."
      />
    </main>
  );
}

/** Snippet documentado para colar em qualquer site (tela de Integrações/Status). */
export function SecaoWidget() {
  const [copiado, setCopiado] = useState(false);
  const base = `${window.location.origin}${window.location.pathname.replace(/index\.html$/, '')}`.replace(/\/$/, '');
  const snippet = snippetWidget(base);
  return (
    <section className="painel" aria-label="Widget de chat para seu site">
      <h2>Widget de chat para o seu site</h2>
      <p>
        Cole esta linha no HTML de qualquer página (antes de <code>&lt;/body&gt;</code>): aparece um botão
        “Falar com a TI” que abre o chat, com pré-chat de nome e e-mail. Atenção ao escopo: sem login, a
        conversa fica neste navegador (demonstração) — ela não entra numa fila real nem vira chamado
        sozinha. Quem entra na conta usa o chat logado, que sincroniza entre aparelhos.
      </p>
      <pre className="codigo-bloco" data-testid="snippet-widget">{snippet}</pre>
      <div className="acoes-form">
        <button
          type="button"
          className="botao-secundario"
          onClick={() => {
            void navigator.clipboard?.writeText(snippet).then(() => setCopiado(true)).catch(() => setCopiado(false));
          }}
        >
          <Copy size={16} className="icone" /> {copiado ? 'Copiado!' : 'Copiar o código'}
        </button>
        <a className="botao-secundario" href="#/widget" target="_blank" rel="noreferrer">
          <MessageCircle size={16} className="icone" /> Ver o chat do widget
        </a>
      </div>
      <p className="texto-suave">
        O widget não carrega nenhum serviço de terceiro e a página embutida não tem login nem ações de
        conta — abrir escrita anônima no banco seria convite a spam.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Gestão da página de status (técnico, permissão status.gerenciar)
// ---------------------------------------------------------------------------

export function TelaStatus({
  dados, podeGerenciar, usuarioNome, modo, empresas, onSalvar,
}: {
  dados: DadosOnda4;
  podeGerenciar: boolean;
  usuarioNome: string;
  modo: Escopo;
  empresas: Empresa[];
  onSalvar: SalvarOnda4;
}) {
  const [novoServico, setNovoServico] = useState('');
  const [incidente, setIncidente] = useState<Partial<IncidenteStatus>>({ estado: 'investigando', maior: false, servicoIds: [] });
  const [erro, setErro] = useState('');
  const resumo = resumoStatus(dados.servicos);

  function mudarEstado(id: string, para: EstadoServico) {
    const motivo = window.prompt('Motivo da mudança (aparece no histórico público):', '') ?? '';
    const r = mudarEstadoServico(dados.servicos, id, para, usuarioNome, motivo);
    if (!r.historico) return;
    onSalvar(
      { ...dados, servicos: r.servicos, historico: [r.historico, ...dados.historico].slice(0, 500) },
      `${r.historico.servicoNome}: ${para}`,
    );
  }

  function salvarIncidente(e: FormEvent) {
    e.preventDefault();
    const problema = validarIncidente({
      titulo: incidente.titulo ?? '', mensagem: incidente.mensagem ?? '', vinculoCodigo: incidente.vinculoCodigo ?? null,
    });
    if (problema) { setErro(problema); return; }
    const agora = new Date().toISOString();
    const novo: IncidenteStatus = {
      id: `inc-${Date.now().toString(36)}`,
      titulo: (incidente.titulo ?? '').trim(),
      mensagem: (incidente.mensagem ?? '').trim(),
      estado: incidente.estado ?? 'investigando',
      maior: !!incidente.maior,
      servicoIds: incidente.servicoIds ?? [],
      vinculoCodigo: incidente.vinculoCodigo?.trim() ? incidente.vinculoCodigo.trim().toUpperCase() : null,
      empresaId: incidente.empresaId ?? null,
      criadoEm: agora, atualizadoEm: agora,
      resolvidoEm: incidente.estado === 'resolvido' ? agora : null,
      atualizadoPor: usuarioNome,
    };
    onSalvar({ ...dados, incidentes: [novo, ...dados.incidentes] }, `incidente publicado: ${novo.titulo}`);
    setIncidente({ estado: 'investigando', maior: false, servicoIds: [] });
    setErro('');
  }

  function atualizarIncidente(i: IncidenteStatus, estado: EstadoIncidente) {
    const agora = new Date().toISOString();
    onSalvar(
      {
        ...dados,
        incidentes: dados.incidentes.map((x) =>
          x.id === i.id
            ? { ...x, estado, atualizadoEm: agora, atualizadoPor: usuarioNome, resolvidoEm: estado === 'resolvido' ? agora : null }
            : x,
        ),
      },
      `incidente ${i.titulo}: ${ROTULO_ESTADO_INCIDENTE[estado]}`,
    );
  }

  return (
    <div className="tela-onda4">
      <div className="cabecalho">
        <div>
          <TituloComSelo
            titulo="Página de status"
            rotuloSelo={modo === 'demo' ? 'Demo' : 'Conta real'}
            explicacao="O que todo mundo vê em #/status, sem login: serviços, incidentes em andamento e histórico. Incidente ativo também vira aviso dentro do app para os solicitantes."
          />
          <p className="subtitulo"><PontoEstado estado={resumo.estado} /> {resumo.texto}</p>
        </div>
        <div className="cabecalho-acoes">
          <a className="botao-secundario" href="#/status" target="_blank" rel="noreferrer">
            <Link2 size={16} className="icone" /> Abrir a página pública
          </a>
        </div>
      </div>
      {modo === 'demo' && (
        <p className="texto-suave"><SeloDemo explicacao="Demonstração: o status fica neste navegador e a página pública reflete este navegador." /> Status guardado neste navegador.</p>
      )}
      {!podeGerenciar && <p className="texto-suave">Seu cargo só vê esta tela. Atualizar estado e publicar incidente pede a permissão “Atualizar página de status e incidentes”.</p>}

      <section className="painel" aria-label="Serviços da página de status">
        <h2>Serviços</h2>
        <ul className="lista-status">
          {dados.servicos.map((s) => (
            <li key={s.id}>
              <PontoEstado estado={s.estado} />
              <span className="status-nome">
                <strong>{s.nome}</strong>
                <small className="texto-suave">{s.descricao} · atualizado {horaData(s.atualizadoEm)} por {s.atualizadoPor}</small>
              </span>
              {podeGerenciar ? (
                <label className="status-seletor">
                  <span className="visualmente-oculto">Estado de {s.nome}</span>
                  <select value={s.estado} onChange={(e) => mudarEstado(s.id, e.target.value as EstadoServico)}>
                    {(Object.keys(ROTULO_ESTADO_SERVICO) as EstadoServico[]).map((e) => (
                      <option key={e} value={e}>{ROTULO_ESTADO_SERVICO[e]}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className={`status-rotulo status-rotulo-${s.estado}`}>{ROTULO_ESTADO_SERVICO[s.estado]}</span>
              )}
            </li>
          ))}
        </ul>
        {podeGerenciar && (
          <form
            className="linha-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (novoServico.trim().length < 2) return;
              onSalvar(
                {
                  ...dados,
                  servicos: [...dados.servicos, {
                    id: `svc-${Date.now().toString(36)}`, nome: novoServico.trim(), descricao: '',
                    estado: 'operando', empresaId: null, atualizadoEm: new Date().toISOString(), atualizadoPor: usuarioNome,
                  }],
                },
                `serviço adicionado: ${novoServico.trim()}`,
              );
              setNovoServico('');
            }}
          >
            <label>
              Novo serviço
              <input value={novoServico} onChange={(e) => setNovoServico(e.target.value)} maxLength={120} placeholder="Ex.: Impressoras do Financeiro" />
            </label>
            <button type="submit" className="botao-secundario"><Plus size={16} className="icone" /> Adicionar</button>
          </form>
        )}
      </section>

      <section className="painel" aria-label="Incidentes">
        <h2>Incidentes</h2>
        {dados.incidentes.length === 0 ? (
          <EstadoVazio icone={AlertTriangle} titulo="Nenhum incidente publicado" texto="Quando algo cair ou degradar, publique aqui: aparece na página pública e como aviso para os solicitantes no app." />
        ) : (
          <ul className="lista-simples">
            {dados.incidentes.map((i) => (
              <li key={i.id}>
                <strong>{i.titulo}</strong>
                {i.maior && <span className="badge badge-vermelho">incidente maior</span>}
                {i.vinculoCodigo && <span className="codigo"> {i.vinculoCodigo}</span>}
                <span className="texto-suave"> · {ROTULO_ESTADO_INCIDENTE[i.estado]} · {horaData(i.atualizadoEm)}</span>
                <p>{i.mensagem}</p>
                {podeGerenciar && i.estado !== 'resolvido' && (
                  <div className="acoes-form">
                    {(['identificado', 'monitorando', 'resolvido'] as EstadoIncidente[])
                      .filter((e) => e !== i.estado)
                      .map((e) => (
                        <button key={e} type="button" className="botao-secundario botao-pequeno" onClick={() => atualizarIncidente(i, e)}>
                          Marcar: {ROTULO_ESTADO_INCIDENTE[e]}
                        </button>
                      ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {podeGerenciar && (
          <form className="form-config" onSubmit={salvarIncidente}>
            <h3>Publicar incidente</h3>
            <div className="grade-form">
              <label>
                Título
                <input value={incidente.titulo ?? ''} onChange={(e) => setIncidente({ ...incidente, titulo: e.target.value })} maxLength={160} placeholder="Ex.: Wi-Fi do 2º andar instável" />
              </label>
              <label>
                Estado
                <select value={incidente.estado} onChange={(e) => setIncidente({ ...incidente, estado: e.target.value as EstadoIncidente })}>
                  {(Object.keys(ROTULO_ESTADO_INCIDENTE) as EstadoIncidente[]).map((e) => (
                    <option key={e} value={e}>{ROTULO_ESTADO_INCIDENTE[e]}</option>
                  ))}
                </select>
              </label>
              <label>
                Vínculo (problema/chamado/mudança)
                <input value={incidente.vinculoCodigo ?? ''} onChange={(e) => setIncidente({ ...incidente, vinculoCodigo: e.target.value })} maxLength={30} placeholder="PB-101, CH-1042 ou GM-201" />
              </label>
              <label>
                Empresa
                <select value={incidente.empresaId ?? ''} onChange={(e) => setIncidente({ ...incidente, empresaId: e.target.value || null })}>
                  <option value="">Todas (página pública)</option>
                  {empresas.map((emp) => <option key={emp.id} value={emp.id}>{emp.nome}</option>)}
                </select>
              </label>
            </div>
            <label>
              Mensagem para todo mundo (linguagem simples: o que houve e o que fazer)
              <textarea value={incidente.mensagem ?? ''} onChange={(e) => setIncidente({ ...incidente, mensagem: e.target.value })} rows={3} maxLength={1000} />
            </label>
            <fieldset>
              <legend>Serviços afetados</legend>
              <div className="grade-checks">
                {dados.servicos.map((s) => (
                  <label key={s.id} className="check-linha">
                    <input
                      type="checkbox"
                      checked={(incidente.servicoIds ?? []).includes(s.id)}
                      onChange={(e) =>
                        setIncidente({
                          ...incidente,
                          servicoIds: e.target.checked
                            ? [...(incidente.servicoIds ?? []), s.id]
                            : (incidente.servicoIds ?? []).filter((x) => x !== s.id),
                        })
                      }
                    /> {s.nome}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="check-linha">
              <input type="checkbox" checked={!!incidente.maior} onChange={(e) => setIncidente({ ...incidente, maior: e.target.checked })} />
              Incidente maior (aviso com destaque para todos os solicitantes)
            </label>
            {erro && <p className="erro" role="alert">{erro}</p>}
            <div className="acoes-form">
              <button type="submit" className="botao-primario">Publicar incidente</button>
            </div>
          </form>
        )}
      </section>
      <SecaoWidget />
    </div>
  );
}

// ---------------------------------------------------------------------------
// CMDB simples com relacionamentos e impacto
// ---------------------------------------------------------------------------

export function TelaCmdb({
  dados, podeGerenciar, ativos, modo, onSalvar,
}: {
  dados: DadosOnda4;
  podeGerenciar: boolean;
  ativos: Ativo[];
  modo: Escopo;
  onSalvar: SalvarOnda4;
}) {
  const [selecionadoId, setSelecionadoId] = useState<string | null>(dados.itensCmdb[0]?.id ?? null);
  const [novo, setNovo] = useState<Partial<ItemConfig>>({ tipo: 'sistema', criticidade: 'media' });
  const [rel, setRel] = useState<{ deId: string; paraId: string; tipo: TipoRelacionamento }>({ deId: '', paraId: '', tipo: 'depende_de' });
  const [vinculo, setVinculo] = useState<{ tipo: 'chamado' | 'problema' | 'mudanca'; codigo: string }>({ tipo: 'chamado', codigo: '' });
  const [erro, setErro] = useState('');
  const selecionado = dados.itensCmdb.find((i) => i.id === selecionadoId) ?? null;
  const afetados = useMemo(
    () => (selecionado ? afetadosPorQueda(dados.itensCmdb, dados.relacionamentos, selecionado.id) : []),
    [dados, selecionado],
  );
  const dependencias = useMemo(
    () => (selecionado ? dependenciasDe(dados.itensCmdb, dados.relacionamentos, selecionado.id) : []),
    [dados, selecionado],
  );
  const nomeDe = (id: string) => dados.itensCmdb.find((i) => i.id === id)?.nome ?? id;

  function adicionarItem(e: FormEvent) {
    e.preventDefault();
    if ((novo.nome ?? '').trim().length < 2) { setErro('Dê um nome ao item (ex.: “Servidor principal”).'); return; }
    const item: ItemConfig = {
      id: `cmdb-${Date.now().toString(36)}`,
      nome: (novo.nome ?? '').trim(),
      tipo: novo.tipo ?? 'sistema',
      descricao: (novo.descricao ?? '').trim(),
      responsavel: (novo.responsavel ?? '').trim(),
      criticidade: novo.criticidade ?? 'media',
      empresaId: null,
      ativoId: novo.ativoId ?? null,
    };
    onSalvar({ ...dados, itensCmdb: [...dados.itensCmdb, item] }, `item CMDB criado: ${item.nome}`);
    setSelecionadoId(item.id);
    setNovo({ tipo: 'sistema', criticidade: 'media' });
    setErro('');
  }

  function adicionarRelacionamento(e: FormEvent) {
    e.preventDefault();
    const problema = validarRelacionamento(dados.itensCmdb, dados.relacionamentos, rel);
    if (problema) { setErro(problema); return; }
    onSalvar(
      { ...dados, relacionamentos: [...dados.relacionamentos, { id: `rel-${Date.now().toString(36)}`, ...rel }] },
      `relacionamento: ${nomeDe(rel.deId)} ${ROTULO_RELACIONAMENTO[rel.tipo]} ${nomeDe(rel.paraId)}`,
    );
    setErro('');
  }

  return (
    <div className="tela-onda4">
      <div className="cabecalho">
        <div>
          <TituloComSelo
            titulo="CMDB — o que depende do quê"
            rotuloSelo={modo === 'demo' ? 'Demo' : 'Conta real'}
            explicacao="Itens de configuração (serviço, sistema, ativo) ligados entre si. Escolha um item e veja: se ele cair, o que mais é afetado — calculado pelo grafo de dependências."
          />
          <p className="subtitulo">Cadastro manual e honesto: descoberta automática de rede/ativos (discovery) é produto à parte, com agente e operação — não é fingido aqui.</p>
        </div>
      </div>
      {modo === 'demo' && <p className="texto-suave"><SeloDemo explicacao="Demonstração: itens de exemplo neste navegador." /> Itens de exemplo neste navegador.</p>}
      {!podeGerenciar && <p className="texto-suave">Seu cargo só vê o CMDB. Editar pede a permissão “Editar CMDB”.</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}

      <div className="grade-duas">
        <section className="painel" aria-label="Itens de configuração">
          <h2>Itens</h2>
          {dados.itensCmdb.length === 0 ? (
            <EstadoVazio icone={Network} titulo="Nenhum item ainda" texto="Cadastre serviços, sistemas e ativos e ligue quem depende de quem." />
          ) : (
            <ul className="lista-simples">
              {dados.itensCmdb.map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    className={`item-cmdb${i.id === selecionadoId ? ' item-cmdb-ativo' : ''}`}
                    onClick={() => setSelecionadoId(i.id)}
                    aria-pressed={i.id === selecionadoId}
                  >
                    <Network size={16} aria-hidden="true" />
                    <span><strong>{i.nome}</strong><small className="texto-suave"> {ROTULO_TIPO_ITEM[i.tipo]} · criticidade {i.criticidade === 'media' ? 'média' : i.criticidade}</small></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {podeGerenciar && (
            <form className="form-config" onSubmit={adicionarItem}>
              <h3>Novo item</h3>
              <div className="grade-form">
                <label>Nome<input value={novo.nome ?? ''} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} maxLength={120} placeholder="Ex.: Banco de dados" /></label>
                <label>
                  Tipo
                  <select value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value as TipoItemConfig })}>
                    {(Object.keys(ROTULO_TIPO_ITEM) as TipoItemConfig[]).map((t) => <option key={t} value={t}>{ROTULO_TIPO_ITEM[t]}</option>)}
                  </select>
                </label>
                <label>Responsável<input value={novo.responsavel ?? ''} onChange={(e) => setNovo({ ...novo, responsavel: e.target.value })} maxLength={120} /></label>
                <label>
                  Criticidade
                  <select value={novo.criticidade} onChange={(e) => setNovo({ ...novo, criticidade: e.target.value as ItemConfig['criticidade'] })}>
                    <option value="baixa">Baixa</option><option value="media">Média</option><option value="alta">Alta</option>
                  </select>
                </label>
                {novo.tipo === 'ativo' && (
                  <label>
                    Ativo do inventário
                    <select value={novo.ativoId ?? ''} onChange={(e) => setNovo({ ...novo, ativoId: e.target.value || null })}>
                      <option value="">Sem vínculo</option>
                      {ativos.map((a) => <option key={a.id} value={a.id}>{a.patrimonio} — {a.modelo}</option>)}
                    </select>
                  </label>
                )}
              </div>
              <label>Descrição<input value={novo.descricao ?? ''} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} maxLength={300} /></label>
              <div className="acoes-form"><button type="submit" className="botao-secundario"><Plus size={16} className="icone" /> Adicionar item</button></div>
            </form>
          )}
        </section>

        <section className="painel" aria-label="Impacto do item selecionado">
          <h2>Impacto</h2>
          {!selecionado ? (
            <p className="texto-suave">Escolha um item ao lado para ver o impacto.</p>
          ) : (
            <>
              <p><strong>Se cair “{selecionado.nome}”</strong>, afeta:</p>
              {afetados.length === 0 ? (
                <p className="texto-suave">Nada mais depende dele (pelos relacionamentos cadastrados).</p>
              ) : (
                <ul className="lista-simples" data-testid="cmdb-afetados">
                  {afetados.map((a) => (
                    <li key={a.item.id}>
                      <strong>{a.item.nome}</strong>
                      <span className="texto-suave"> — {a.nivel === 1 ? 'afetado direto' : `afetado por tabela (nível ${a.nivel})`}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p><strong>“{selecionado.nome}” depende de:</strong>{' '}
                {dependencias.length ? dependencias.map((d) => d.item.nome).join(', ') : 'nada cadastrado.'}
              </p>
              <h3>Relacionamentos</h3>
              <ul className="lista-simples">
                {dados.relacionamentos
                  .filter((r) => r.deId === selecionado.id || r.paraId === selecionado.id)
                  .map((r) => (
                    <li key={r.id}>
                      {nomeDe(r.deId)} <em>{ROTULO_RELACIONAMENTO[r.tipo]}</em> {nomeDe(r.paraId)}
                      {podeGerenciar && (
                        <button
                          type="button" className="botao-secundario botao-pequeno"
                          aria-label={`Remover relacionamento ${nomeDe(r.deId)} ${ROTULO_RELACIONAMENTO[r.tipo]} ${nomeDe(r.paraId)}`}
                          onClick={() => onSalvar({ ...dados, relacionamentos: dados.relacionamentos.filter((x) => x.id !== r.id) }, 'relacionamento removido')}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
              <h3>Chamados, problemas e mudanças ligados</h3>
              <ul className="lista-simples">
                {dados.vinculosCmdb.filter((v) => v.itemId === selecionado.id).map((v) => (
                  <li key={v.id}><span className="codigo">{v.codigo}</span> <span className="texto-suave">({v.tipo})</span></li>
                ))}
                {dados.vinculosCmdb.every((v) => v.itemId !== selecionado.id) && <li className="texto-suave">Nenhum vínculo ainda.</li>}
              </ul>
              {podeGerenciar && (
                <>
                  <form className="form-config" onSubmit={adicionarRelacionamento}>
                    <h3>Novo relacionamento</h3>
                    <div className="grade-form">
                      <label>
                        Quem
                        <select value={rel.deId} onChange={(e) => setRel({ ...rel, deId: e.target.value })} required>
                          <option value="">Escolha…</option>
                          {dados.itensCmdb.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                        </select>
                      </label>
                      <label>
                        Relação
                        <select value={rel.tipo} onChange={(e) => setRel({ ...rel, tipo: e.target.value as TipoRelacionamento })}>
                          {(Object.keys(ROTULO_RELACIONAMENTO) as TipoRelacionamento[]).map((t) => <option key={t} value={t}>{ROTULO_RELACIONAMENTO[t]}</option>)}
                        </select>
                      </label>
                      <label>
                        De quem
                        <select value={rel.paraId} onChange={(e) => setRel({ ...rel, paraId: e.target.value })} required>
                          <option value="">Escolha…</option>
                          {dados.itensCmdb.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="acoes-form"><button type="submit" className="botao-secundario">Ligar itens</button></div>
                  </form>
                  <form
                    className="form-config"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const problema = validarVinculoCmdb(vinculo.codigo, vinculo.tipo);
                      if (problema) { setErro(problema); return; }
                      onSalvar(
                        { ...dados, vinculosCmdb: [...dados.vinculosCmdb, { id: `vinc-${Date.now().toString(36)}`, itemId: selecionado.id, tipo: vinculo.tipo, codigo: vinculo.codigo.trim().toUpperCase() }] },
                        `vínculo CMDB: ${selecionado.nome} ↔ ${vinculo.codigo.trim().toUpperCase()}`,
                      );
                      setVinculo({ tipo: 'chamado', codigo: '' });
                      setErro('');
                    }}
                  >
                    <h3>Ligar chamado/problema/mudança a “{selecionado.nome}”</h3>
                    <div className="grade-form">
                      <label>
                        Tipo
                        <select value={vinculo.tipo} onChange={(e) => setVinculo({ ...vinculo, tipo: e.target.value as typeof vinculo.tipo })}>
                          <option value="chamado">Chamado (CH-)</option>
                          <option value="problema">Problema (PB-)</option>
                          <option value="mudanca">Mudança (GM-)</option>
                        </select>
                      </label>
                      <label>Código<input value={vinculo.codigo} onChange={(e) => setVinculo({ ...vinculo, codigo: e.target.value })} maxLength={30} placeholder="CH-1042" /></label>
                    </div>
                    <div className="acoes-form"><button type="submit" className="botao-secundario">Ligar</button></div>
                  </form>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Field service: agenda do dia, checklist, foto, assinatura, offline local
// ---------------------------------------------------------------------------

function AssinaturaCanvas({ onAssinar }: { onAssinar: (dataUrl: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const desenhando = useRef(false);
  function posicao(e: EventoPonteiro<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  }
  function desenhar(e: EventoPonteiro<HTMLCanvasElement>) {
    if (!desenhando.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = posicao(e);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1e2622';
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  return (
    <div>
      <canvas
        ref={canvasRef}
        width={560}
        height={180}
        className="assinatura-canvas"
        aria-label="Área de assinatura: desenhe com o dedo ou o mouse"
        onPointerDown={(e) => {
          desenhando.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const ctx = canvasRef.current?.getContext('2d');
          const { x, y } = posicao(e);
          ctx?.beginPath();
          ctx?.moveTo(x, y);
        }}
        onPointerMove={desenhar}
        onPointerUp={() => { desenhando.current = false; }}
      />
      <div className="acoes-form">
        <button
          type="button" className="botao-secundario botao-pequeno"
          onClick={() => {
            const c = canvasRef.current;
            c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
          }}
        >
          <Eraser size={14} className="icone" /> Limpar
        </button>
        <button
          type="button" className="botao-primario botao-pequeno"
          onClick={() => { if (canvasRef.current) onAssinar(canvasRef.current.toDataURL('image/png')); }}
        >
          <PenLine size={14} className="icone" /> Guardar assinatura
        </button>
      </div>
    </div>
  );
}

export function TelaCampo({
  dados, chamados, tecnicos, usuarioNome, podeGerenciar, modo, onSalvar, onAbrirChamado,
}: {
  dados: DadosOnda4;
  chamados: Chamado[];
  tecnicos: string[];
  usuarioNome: string;
  podeGerenciar: boolean;
  modo: Escopo;
  onSalvar: SalvarOnda4;
  onAbrirChamado: (codigo: string) => void;
}) {
  const [diaIso] = useState(() => {
    const hoje = new Date();
    return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  });
  const [tecnicoAgenda, setTecnicoAgenda] = useState(usuarioNome);
  const [dia, setDia] = useState(diaIso);
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const [nova, setNova] = useState({ chamadoCodigo: '', tecnico: usuarioNome, local: '', quando: `${diaIso}T10:00` });
  const [erro, setErro] = useState('');
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const ligar = () => setOnline(true);
    const desligar = () => setOnline(false);
    window.addEventListener('online', ligar);
    window.addEventListener('offline', desligar);
    return () => { window.removeEventListener('online', ligar); window.removeEventListener('offline', desligar); };
  }, []);
  // Voltou a rede: sincroniza (local) o que foi mexido offline.
  useEffect(() => {
    if (online && dados.ordens.some((o) => o.pendenteSincronia)) {
      onSalvar({ ...dados, ordens: sincronizarOrdens(dados.ordens) }, 'ordens sincronizadas ao voltar a rede');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const agenda = agendaDoDia(dados.ordens, tecnicoAgenda, dia);
  const pendentes = dados.ordens.filter((o) => o.pendenteSincronia).length;
  const abertos = chamados.filter((c) => c.status !== 'resolvido' && c.status !== 'fechado');

  function gravarOrdem(ordem: OrdemServico, detalhe: string) {
    onSalvar({ ...dados, ordens: dados.ordens.map((o) => (o.id === ordem.id ? ordem : o)) }, detalhe);
  }
  function mexer(ordem: OrdemServico, parcial: Partial<OrdemServico>, detalhe: string) {
    gravarOrdem(
      {
        ...ordem, ...parcial, atualizadaEm: new Date().toISOString(),
        pendenteSincronia: !online,
        sincronizadaEm: online ? new Date().toISOString() : ordem.sincronizadaEm,
      },
      detalhe,
    );
  }
  function transitar(ordem: OrdemServico, para: EstadoOrdem) {
    const r = mudarEstadoOrdem(ordem, para, new Date(), online);
    if (!r.ok) { setErro(r.erro); return; }
    setErro('');
    gravarOrdem(r.ordem, `ordem ${ordem.codigo}: ${ROTULO_ESTADO_ORDEM[para]}`);
  }

  return (
    <div className="tela-onda4">
      <div className="cabecalho">
        <div>
          <TituloComSelo
            titulo="Serviço em campo"
            rotuloSelo={modo === 'demo' ? 'Demo' : 'Conta real'}
            explicacao="Ordem de serviço a partir do chamado: agenda do dia, checklist, foto de evidência e assinatura na tela. Funciona offline no PWA: o que você mexer sem rede fica marcado e sincroniza (local) quando a rede voltar. Sem GPS nem roteirização paga."
          />
          <p className="subtitulo">
            {online ? 'Com rede agora.' : 'Sem rede agora — pode trabalhar: fica tudo guardado neste aparelho.'}
            {pendentes > 0 && ` ${pendentes} ordem(ns) aguardando sincronizar.`}
          </p>
        </div>
      </div>
      {modo === 'demo' && <p className="texto-suave"><SeloDemo explicacao="Demonstração: ordens de exemplo neste navegador." /> Ordens de exemplo neste navegador.</p>}
      {!podeGerenciar && <p className="texto-suave">Seu cargo só vê a agenda. Executar ordem pede a permissão “Criar e executar ordens de serviço em campo”.</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}

      <section className="painel" aria-label="Agenda do dia">
        <h2>Agenda do dia</h2>
        <div className="grade-form">
          <label>
            Técnico
            <select value={tecnicoAgenda} onChange={(e) => setTecnicoAgenda(e.target.value)}>
              {[...new Set([usuarioNome, ...tecnicos, ...dados.ordens.map((o) => o.tecnico)])].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>Dia<input type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></label>
        </div>
        {agenda.length === 0 ? (
          <EstadoVazio icone={ClipboardList} titulo="Nada agendado" texto={`Sem ordens para ${tecnicoAgenda} neste dia.`} />
        ) : (
          <ul className="lista-simples">
            {agenda.map((o) => (
              <li key={o.id} className="ordem-linha">
                <div className="ordem-topo">
                  <strong>{new Date(o.agendadaPara).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · {o.codigo}</strong>
                  <span className="badge">{ROTULO_ESTADO_ORDEM[o.estado]}</span>
                  {o.pendenteSincronia && <span className="badge badge-amarelo">aguardando sincronizar</span>}
                </div>
                <p>
                  {o.titulo} — <button type="button" className="link-botao" onClick={() => onAbrirChamado(o.chamadoCodigo)}>{o.chamadoCodigo}</button>
                  {o.local && <span className="texto-suave"> · <MapPin size={14} aria-hidden="true" /> {o.local}</span>}
                </p>
                <div className="acoes-form">
                  <button type="button" className="botao-secundario botao-pequeno" onClick={() => setAbertaId(abertaId === o.id ? null : o.id)} aria-expanded={abertaId === o.id}>
                    <ClipboardList size={14} className="icone" /> {abertaId === o.id ? 'Fechar ordem' : 'Abrir ordem'}
                  </button>
                  {podeGerenciar && o.estado === 'agendada' && (
                    <button type="button" className="botao-primario botao-pequeno" onClick={() => transitar(o, 'em_campo')}>Cheguei no local</button>
                  )}
                  {podeGerenciar && o.estado === 'em_campo' && (
                    <button type="button" className="botao-primario botao-pequeno" onClick={() => transitar(o, 'concluida')}>
                      <CheckCircle2 size={14} className="icone" /> Concluir ordem
                    </button>
                  )}
                </div>
                {abertaId === o.id && (
                  <div className="ordem-detalhe">
                    <h3>Checklist</h3>
                    <div className="grade-checks">
                      {o.checklist.map((c) => (
                        <label key={c.id} className="check-linha">
                          <input
                            type="checkbox" checked={c.feito} disabled={!podeGerenciar || o.estado === 'concluida'}
                            onChange={(e) =>
                              mexer(o, { checklist: o.checklist.map((x) => (x.id === c.id ? { ...x, feito: e.target.checked } : x)) }, `checklist ${o.codigo}`)
                            }
                          /> {c.texto}
                        </label>
                      ))}
                    </div>
                    <h3>Foto/evidência</h3>
                    {o.evidencias.length > 0 && (
                      <ul className="evidencias">
                        {o.evidencias.map((ev) => (
                          <li key={ev.id}><img src={ev.url} alt={`Evidência ${ev.nome}`} /><small className="texto-suave">{ev.nome}</small></li>
                        ))}
                      </ul>
                    )}
                    {podeGerenciar && o.estado !== 'concluida' && (
                      <label className="botao-secundario botao-pequeno arquivo-botao">
                        <Camera size={14} className="icone" /> Adicionar foto
                        <input
                          type="file" accept="image/*" className="visualmente-oculto"
                          aria-label={`Adicionar foto de evidência na ordem ${o.codigo}`}
                          onChange={(e) => {
                            const arquivo = e.target.files?.[0];
                            if (!arquivo) return;
                            void comprimirImagem(arquivo)
                              .then((url) =>
                                mexer(o, { evidencias: [...o.evidencias, { id: `ev-${Date.now().toString(36)}`, nome: arquivo.name, url, em: new Date().toISOString() }] }, `evidência ${o.codigo}`),
                              )
                              .catch(() => setErro('Não consegui ler essa imagem. Tente uma foto JPG ou PNG.'));
                            e.target.value = '';
                          }}
                        />
                      </label>
                    )}
                    <h3>Assinatura de quem recebeu</h3>
                    {o.assinatura ? (
                      <p>
                        <img src={o.assinatura} alt={`Assinatura de ${o.assinadoPor}`} className="assinatura-img" />
                        <span className="texto-suave"> assinado por {o.assinadoPor || '(nome não informado)'}</span>
                      </p>
                    ) : podeGerenciar && o.estado !== 'concluida' ? (
                      <>
                        <label>
                          Nome de quem vai assinar
                          <input
                            value={o.assinadoPor} maxLength={120}
                            onChange={(e) => mexer(o, { assinadoPor: e.target.value }, `assinante ${o.codigo}`)}
                            placeholder="Ex.: Fernanda Rocha"
                          />
                        </label>
                        <AssinaturaCanvas onAssinar={(url) => mexer(o, { assinatura: url }, `assinatura ${o.codigo}`)} />
                      </>
                    ) : (
                      <p className="texto-suave">Ainda sem assinatura.</p>
                    )}
                    <label>
                      Observação do serviço
                      <textarea
                        value={o.observacao} rows={2} maxLength={2000} disabled={!podeGerenciar || o.estado === 'concluida'}
                        onChange={(e) => mexer(o, { observacao: e.target.value }, `observação ${o.codigo}`)}
                        placeholder="O que foi feito, peças trocadas, o que ficou pendente…"
                      />
                    </label>
                    {o.estado === 'em_campo' && pendenciasConclusao(o).length > 0 && (
                      <p className="texto-suave">Para concluir falta: {pendenciasConclusao(o).join('; ')}.</p>
                    )}
                    {o.sincronizadaEm && <p className="texto-suave">Última sincronização local: {horaData(o.sincronizadaEm)}.</p>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {podeGerenciar && (
        <section className="painel" aria-label="Nova ordem de serviço">
          <h2>Nova ordem a partir de um chamado</h2>
          <form
            className="form-config"
            onSubmit={(e) => {
              e.preventDefault();
              const chamado = abertos.find((c) => c.codigo === nova.chamadoCodigo);
              if (!chamado) { setErro('Escolha um chamado aberto para gerar a ordem.'); return; }
              const ordem = criarOrdem(dados.ordens, {
                chamadoId: chamado.id, chamadoCodigo: chamado.codigo, titulo: chamado.titulo,
                tecnico: nova.tecnico, local: nova.local, agendadaPara: new Date(nova.quando).toISOString(),
              });
              onSalvar({ ...dados, ordens: [...dados.ordens, ordem] }, `ordem criada: ${ordem.codigo} (${chamado.codigo})`);
              setTecnicoAgenda(nova.tecnico);
              setErro('');
            }}
          >
            <div className="grade-form">
              <label>
                Chamado
                <select value={nova.chamadoCodigo} onChange={(e) => setNova({ ...nova, chamadoCodigo: e.target.value })} required>
                  <option value="">Escolha um chamado aberto…</option>
                  {abertos.map((c) => <option key={c.id} value={c.codigo}>{c.codigo} — {c.titulo}</option>)}
                </select>
              </label>
              <label>
                Técnico
                <select value={nova.tecnico} onChange={(e) => setNova({ ...nova, tecnico: e.target.value })}>
                  {[...new Set([usuarioNome, ...tecnicos])].map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <label>Local<input value={nova.local} onChange={(e) => setNova({ ...nova, local: e.target.value })} maxLength={160} placeholder="Ex.: Financeiro, 2º andar" /></label>
              <label>Quando<input type="datetime-local" value={nova.quando} onChange={(e) => setNova({ ...nova, quando: e.target.value })} required /></label>
            </div>
            <div className="acoes-form"><button type="submit" className="botao-primario">Criar ordem de serviço</button></div>
          </form>
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Importação CSV com prévia (exportação já existe na fila/relatórios)
// ---------------------------------------------------------------------------

export function TelaImportar({
  dados, ativos, titulosChamados, modo, onImportarChamados, onImportarAtivos, onSalvar,
}: {
  dados: DadosOnda4;
  ativos: Ativo[];
  titulosChamados: string[];
  modo: Escopo;
  onImportarChamados: (linhas: LinhaImportacao[]) => Promise<number>;
  onImportarAtivos: (novos: Ativo[]) => void;
  onSalvar: SalvarOnda4;
}) {
  const [tipo, setTipo] = useState<TipoImportacao>('chamados');
  const [texto, setTexto] = useState('');
  const [analise, setAnalise] = useState<AnaliseImportacao | null>(null);
  const [resultado, setResultado] = useState('');
  const [importando, setImportando] = useState(false);

  function analisar(conteudo: string, t: TipoImportacao) {
    setAnalise(analisarImportacao(t, conteudo, { ativos, solicitantes: dados.solicitantes, titulosChamados }));
    setResultado('');
  }

  async function importar() {
    if (!analise || analise.validas.length === 0) return;
    setImportando(true);
    try {
      if (tipo === 'chamados') {
        const n = await onImportarChamados(analise.validas);
        setResultado(`${n} chamado(s) importado(s). Linhas com erro ou duplicadas ficaram de fora — corrija e importe de novo se precisar.`);
      } else if (tipo === 'ativos') {
        onImportarAtivos(analise.validas.map((l) => ativoDaLinha(l)));
        setResultado(`${analise.validas.length} ativo(s) importado(s) para o inventário.`);
      } else {
        const novos = analise.validas.map((l) => solicitanteDaLinha(l));
        onSalvar({ ...dados, solicitantes: [...dados.solicitantes, ...novos] }, `importação CSV: ${novos.length} solicitante(s)`);
        setResultado(`${novos.length} solicitante(s) importado(s) para o cadastro. Importar não cria conta de login: a pessoa se cadastra com o mesmo e-mail quando entrar.`);
      }
      setAnalise(null);
      setTexto('');
    } finally {
      setImportando(false);
    }
  }

  const rotuloTipo: Record<TipoImportacao, string> = {
    chamados: 'Chamados', ativos: 'Ativos/equipamentos', solicitantes: 'Solicitantes',
  };

  return (
    <div className="tela-onda4">
      <div className="cabecalho">
        <div>
          <TituloComSelo
            titulo="Importar por CSV"
            rotuloSelo={modo === 'demo' ? 'Demo' : 'Conta real'}
            explicacao="Traga chamados, ativos ou solicitantes de outro sistema (ou de uma planilha). Você vê a prévia linha a linha antes de gravar: erro e duplicado ficam de fora, nada é duplicado."
          />
          <p className="subtitulo">Exportar já existe: CSV da fila de chamados, do dashboard, dos relatórios e da auditoria. Aqui também dá para baixar o modelo e exportar ativos/solicitantes cadastrados.</p>
        </div>
      </div>
      {modo === 'demo' && <p className="texto-suave"><SeloDemo explicacao="Demonstração: a importação grava neste navegador." /> Importação neste navegador.</p>}

      <section className="painel" aria-label="Importação CSV">
        <div className="grade-form">
          <label>
            O que importar
            <select
              value={tipo}
              onChange={(e) => { const t = e.target.value as TipoImportacao; setTipo(t); setAnalise(null); setResultado(''); }}
            >
              {(Object.keys(rotuloTipo) as TipoImportacao[]).map((t) => <option key={t} value={t}>{rotuloTipo[t]}</option>)}
            </select>
          </label>
          <label>
            Arquivo CSV
            <input
              type="file" accept=".csv,text/csv"
              aria-label="Escolher arquivo CSV"
              onChange={(e) => {
                const arquivo = e.target.files?.[0];
                if (!arquivo) return;
                if (arquivo.size > 2_000_000) {
                  setAnalise({
                    tipo, colunas: [], linhas: [], validas: [],
                    erroGeral: 'Arquivo grande demais (máximo de 2 MB). Divida em partes menores para conferir com calma.',
                  });
                  e.target.value = '';
                  return;
                }
                void arquivo.text().then((conteudo) => { setTexto(conteudo); analisar(conteudo, tipo); });
                e.target.value = '';
              }}
            />
          </label>
        </div>
        <div className="acoes-form">
          <button type="button" className="botao-secundario" onClick={() => baixarTexto(`modelo-${tipo}.csv`, modeloCsv(tipo))}>
            <Download size={16} className="icone" /> Baixar modelo de {rotuloTipo[tipo].toLowerCase()}
          </button>
          {tipo === 'ativos' && (
            <button
              type="button" className="botao-secundario"
              onClick={() => baixarTexto('ativos.csv', gerarCsv([
                ['patrimonio', 'tipo', 'modelo', 'responsavel', 'departamento', 'numeroSerie', 'garantiaAte', 'situacao'],
                ...ativos.map((a) => [a.patrimonio, a.tipo, a.modelo, a.responsavel, a.departamento, a.numeroSerie, a.garantiaAte, a.situacao]),
              ]))}
            >
              <Download size={16} className="icone" /> Exportar ativos cadastrados
            </button>
          )}
          {tipo === 'solicitantes' && (
            <button
              type="button" className="botao-secundario"
              onClick={() => baixarTexto('solicitantes.csv', gerarCsv([
                ['nome', 'email', 'departamento'],
                ...dados.solicitantes.map((s) => [s.nome, s.email, s.departamento]),
              ]))}
            >
              <Download size={16} className="icone" /> Exportar solicitantes cadastrados
            </button>
          )}
        </div>
        <label>
          …ou cole o conteúdo do CSV aqui
          <textarea
            value={texto} rows={6} className="csv-colar"
            placeholder={modeloCsv(tipo)}
            onChange={(e) => { setTexto(e.target.value); if (e.target.value.trim()) analisar(e.target.value, tipo); else setAnalise(null); }}
          />
        </label>
        {resultado && <p role="status" className="resultado-ok"><CheckCircle2 size={16} aria-hidden="true" /> {resultado}</p>}
        {analise?.erroGeral && <p className="erro" role="alert">{analise.erroGeral}</p>}
        {analise && !analise.erroGeral && (
          <>
            <h2>Prévia: {analise.validas.length} de {analise.linhas.length} linha(s) prontas para importar</h2>
            <div className="tabela-rolavel">
              <table className="tabela">
                <thead>
                  <tr><th>Linha</th><th>Conteúdo</th><th>Situação</th></tr>
                </thead>
                <tbody>
                  {analise.linhas.slice(0, 100).map((l) => (
                    <tr key={l.numero}>
                      <td>{l.numero}</td>
                      <td>{Object.values(l.dados).filter(Boolean).join(' · ') || '(vazia)'}</td>
                      <td>
                        {l.erros.length === 0
                          ? <span className="status-rotulo-operando">pronta</span>
                          : <span className="erro">{l.erros.join(' ')}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {analise.linhas.length > 100 && <p className="texto-suave">Mostrando as 100 primeiras linhas da prévia.</p>}
            <div className="acoes-form">
              <button type="button" className="botao-primario" disabled={importando || analise.validas.length === 0} onClick={() => void importar()}>
                <FileUp size={16} className="icone" /> {importando ? 'Importando…' : `Importar ${analise.validas.length} linha(s) válida(s)`}
              </button>
              <button type="button" className="botao-secundario" onClick={() => { setAnalise(null); setTexto(''); }}>
                <X size={16} className="icone" /> Descartar prévia
              </button>
            </div>
          </>
        )}
        {tipo === 'solicitantes' && dados.solicitantes.length > 0 && (
          <>
            <h2>Solicitantes cadastrados ({dados.solicitantes.length})</h2>
            <ul className="lista-simples">
              {dados.solicitantes.slice(0, 50).map((s) => (
                <li key={s.id}><strong>{s.nome}</strong> <span className="texto-suave">{s.email}{s.departamento ? ` · ${s.departamento}` : ''}</span></li>
              ))}
            </ul>
          </>
        )}
      </section>
      <p className="texto-suave">
        Formato: separador <code>;</code> ou <code>,</code>, primeira linha é o cabeçalho (baixe o modelo).
        Chamado importado entra pela mesma abertura de sempre (triagem, regras e plantão valem).
        <ArrowRight size={14} aria-hidden="true" /> Duplicado é conferido contra o cadastro atual e dentro do arquivo.
      </p>
    </div>
  );
}
