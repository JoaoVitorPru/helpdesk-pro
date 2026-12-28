// Onda 2 (v8.2) — telas: configuração (SLA por empresa, aguardando
// solicitante, OLA, campos personalizados), timeline 360º do solicitante e
// tags/campos no detalhe. Regras em lib/onda2.ts.
import { useState } from 'react';
import { Plus, Star, Trash, X } from 'lucide-react';
import { SecaoRecolhivel } from '../componentes';
import {
  PRIORIDADES,
  ROTULO_PRIORIDADE,
  ROTULO_STATUS,
  SLA_HORAS,
  formatarDuracao,
  type Chamado,
  type PoliticaSla,
  type Prioridade,
} from '../lib/domain';
import type { Empresa } from '../lib/empresas';
import type { Equipe } from '../lib/equipes';
import type { Ativo } from '../lib/ativos';
import type { Contrato } from '../lib/contratos';
import {
  ROTULO_OLA,
  adicionarTag,
  removerTag,
  timelineSolicitante,
  validarCampoPersonalizado,
  validarConfigOnda2,
  valorCampoValido,
  type CampoPersonalizado,
  type ConfigOnda2,
  type SituacaoOla,
} from '../lib/onda2';
import { formatarData } from '../lib/util';
import { useToast } from '../toast';

// ---------------------------------------------------------------------------
// Configuração (dentro de Expediente e SLA)
// ---------------------------------------------------------------------------

export function SecoesConfigOnda2({
  empresas,
  equipes,
  rascunho,
  onRascunho,
  slaEmpresa,
  onSlaEmpresa,
  mostrarExpediente = true,
  mostrarCampos = false,
}: {
  empresas: Empresa[];
  equipes: Equipe[];
  rascunho: ConfigOnda2;
  onRascunho: (c: ConfigOnda2) => void;
  slaEmpresa: PoliticaSla['slaPorEmpresa'];
  onSlaEmpresa: (v: PoliticaSla['slaPorEmpresa']) => void;
  mostrarExpediente?: boolean;
  mostrarCampos?: boolean;
}) {
  const notificar = useToast();
  const [novoCampo, setNovoCampo] = useState('');
  const [tipoCampo, setTipoCampo] = useState<'texto' | 'selecao'>('texto');
  const [opcoesCampo, setOpcoesCampo] = useState('');
  const setRascunho = onRascunho;
  const setSlaEmpresa = (fn: (atual: PoliticaSla['slaPorEmpresa']) => PoliticaSla['slaPorEmpresa']) =>
    onSlaEmpresa(fn(slaEmpresa));

  const horasEmpresa = (empresaId: string, prioridade: Prioridade) =>
    slaEmpresa?.find((e) => e.empresaId === empresaId)?.horas[prioridade];

  function mudarHorasEmpresa(empresaId: string, prioridade: Prioridade, valor: string) {
    const horas = valor.trim() === '' ? undefined : Number(valor);
    setSlaEmpresa((atual) => {
      const lista = [...(atual ?? [])];
      const i = lista.findIndex((e) => e.empresaId === empresaId);
      const entrada = i >= 0 ? { ...lista[i], horas: { ...lista[i].horas } } : { empresaId, horas: {} };
      if (horas === undefined || !Number.isFinite(horas)) delete entrada.horas[prioridade];
      else entrada.horas[prioridade] = Math.min(720, Math.max(1, horas));
      if (i >= 0) lista[i] = entrada;
      else lista.push(entrada);
      return lista.filter((e) => Object.keys(e.horas).length > 0);
    });
  }

  function adicionarCampo(e: React.FormEvent) {
    e.preventDefault();
    const campo: CampoPersonalizado = {
      id: `cp-${Date.now().toString(36)}`,
      rotulo: novoCampo.trim(),
      tipo: tipoCampo,
      opcoes: tipoCampo === 'selecao' ? opcoesCampo.split(',').map((o) => o.trim()).filter(Boolean) : [],
      ativo: true,
    };
    const erro = validarCampoPersonalizado(campo, rascunho.camposPersonalizados);
    if (erro) {
      notificar(erro, 'erro');
      return;
    }
    setRascunho({ ...rascunho, camposPersonalizados: [...rascunho.camposPersonalizados, campo] });
    setNovoCampo('');
    setOpcoesCampo('');
  }


  return (
    <>
      {mostrarExpediente && (<>
      <SecaoRecolhivel
        id="expediente-sla-empresa"
        titulo="SLA por empresa"
        resumo={slaEmpresa?.length ? `${slaEmpresa.length} com meta própria` : 'vale a meta geral'}
      >
        <p className="texto-suave">
          Meta de resolução própria para uma empresa (em horas). Campo vazio = vale a meta geral da
          prioridade. O SLA do serviço do catálogo continua valendo se for mais exigente.
        </p>
        <div className="tabela-wrap">
          <table className="tabela tabela-sla-empresa">
            <thead>
              <tr>
                <th>Empresa</th>
                {[...PRIORIDADES].reverse().map((p) => (
                  <th key={p}>
                    {ROTULO_PRIORIDADE[p]} <small className="texto-suave">(geral {SLA_HORAS[p]}h)</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {empresas.map((empresa) => (
                <tr key={empresa.id}>
                  <td>{empresa.nome}</td>
                  {[...PRIORIDADES].reverse().map((p) => (
                    <td key={p}>
                      <input
                        type="number"
                        min={1}
                        max={720}
                        inputMode="numeric"
                        aria-label={`SLA de ${empresa.nome} para prioridade ${ROTULO_PRIORIDADE[p]}, em horas`}
                        placeholder={String(SLA_HORAS[p])}
                        value={horasEmpresa(empresa.id, p) ?? ''}
                        onChange={(e) => mudarHorasEmpresa(empresa.id, p, e.target.value)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SecaoRecolhivel>

      <SecaoRecolhivel
        id="expediente-aguardando"
        titulo="Aguardando solicitante"
        resumo={`lembrete ${rascunho.lembreteDias || '—'}d · fecha ${rascunho.autoFecharDias || '—'}d`}
      >
        <p className="texto-suave">
          Quando o chamado fica aguardando a resposta de quem pediu, o relógio do SLA pausa. O lembrete
          entra na conversa em linguagem simples; se ninguém responder, o chamado fecha sozinho
          explicando o motivo. Zero desliga.
        </p>
        <div className="grade-form">
          <label>
            Lembrar após (dias)
            <input
              type="number" min={0} max={90} inputMode="numeric"
              value={rascunho.lembreteDias}
              onChange={(e) => setRascunho({ ...rascunho, lembreteDias: Number(e.target.value) || 0 })}
            />
          </label>
          <label>
            Fechar sozinho após (dias)
            <input
              type="number" min={0} max={365} inputMode="numeric"
              value={rascunho.autoFecharDias}
              onChange={(e) => setRascunho({ ...rascunho, autoFecharDias: Number(e.target.value) || 0 })}
            />
          </label>
        </div>
      </SecaoRecolhivel>

      <SecaoRecolhivel id="expediente-ola" titulo="Meta interna entre equipes (OLA)" resumo="combinado interno">
        <p className="texto-suave">
          Tempo máximo que um chamado pode ficar na fila de cada equipe antes de alguém olhar. É um
          combinado interno da equipe — não muda o prazo prometido ao cliente (SLA). Transferiu de
          equipe, o relógio interno recomeça.
        </p>
        <div className="grade-form">
          {equipes.map((equipe) => {
            const atual = rascunho.olaHorasPorEquipe.find((o) => o.equipeId === equipe.id)?.horas;
            return (
              <label key={equipe.id}>
                {equipe.nome} (horas)
                <input
                  type="number" min={1} max={720} inputMode="numeric"
                  placeholder="sem meta"
                  value={atual ?? ''}
                  onChange={(e) => {
                    const valor = e.target.value.trim();
                    const resto = rascunho.olaHorasPorEquipe.filter((o) => o.equipeId !== equipe.id);
                    setRascunho({
                      ...rascunho,
                      olaHorasPorEquipe: valor === '' ? resto : [...resto, { equipeId: equipe.id, horas: Number(valor) || 1 }],
                    });
                  }}
                />
              </label>
            );
          })}
        </div>
      </SecaoRecolhivel>

      </>)}
      {mostrarCampos && (
      <SecaoRecolhivel
        id="expediente-campos"
        titulo="Campos personalizados do chamado"
        resumo={`${rascunho.camposPersonalizados.filter((c) => c.ativo).length} ativos`}
      >
        <p className="texto-suave">
          Campos extras que a equipe preenche no detalhe do chamado (texto livre ou lista de opções).
          Desligar um campo esconde ele sem apagar o que já foi preenchido.
        </p>
        <ul className="lista-campos-personalizados">
          {rascunho.camposPersonalizados.map((campo) => (
            <li key={campo.id}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={campo.ativo}
                  onChange={() =>
                    setRascunho({
                      ...rascunho,
                      camposPersonalizados: rascunho.camposPersonalizados.map((c) =>
                        c.id === campo.id ? { ...c, ativo: !c.ativo } : c,
                      ),
                    })
                  }
                />
                <strong>{campo.rotulo}</strong>
                <span className="texto-suave">
                  {campo.tipo === 'selecao' ? `seleção: ${campo.opcoes.join(', ')}` : 'texto'}
                </span>
              </label>
              <button
                type="button"
                className="botao-icone-claro"
                aria-label={`Excluir campo ${campo.rotulo}`}
                onClick={() =>
                  setRascunho({
                    ...rascunho,
                    camposPersonalizados: rascunho.camposPersonalizados.filter((c) => c.id !== campo.id),
                  })
                }
              >
                <Trash size={15} />
              </button>
            </li>
          ))}
        </ul>
        <form className="form-campo-personalizado" onSubmit={adicionarCampo}>
          <div className="grade-form">
            <label>
              Nome do campo
              <input maxLength={80} value={novoCampo} onChange={(e) => setNovoCampo(e.target.value)} placeholder="Ex.: Andar" />
            </label>
            <label>
              Tipo
              <select value={tipoCampo} onChange={(e) => setTipoCampo(e.target.value as 'texto' | 'selecao')}>
                <option value="texto">Texto livre</option>
                <option value="selecao">Lista de opções</option>
              </select>
            </label>
            {tipoCampo === 'selecao' && (
              <label>
                Opções (separadas por vírgula)
                <input maxLength={300} value={opcoesCampo} onChange={(e) => setOpcoesCampo(e.target.value)} placeholder="Ex.: Baixo, Médio, Alto" />
              </label>
            )}
          </div>
          <button type="submit" className="botao-secundario botao-pequeno" disabled={!novoCampo.trim()}>
            <Plus size={14} className="icone" /> Adicionar campo
          </button>
        </form>
      </SecaoRecolhivel>
      )}
    </>
  );
}

/** Casa própria dos campos do chamado (Configurações), fora do Expediente. */
export function TelaCamposPersonalizados({ config, onSalvar }: { config: ConfigOnda2; onSalvar: (c: ConfigOnda2, detalhe: string) => boolean }) {
  const notificar = useToast();
  const [rascunho, setRascunho] = useState<ConfigOnda2>(config);
  const alterado = JSON.stringify(rascunho.camposPersonalizados) !== JSON.stringify(config.camposPersonalizados);
  function salvar() {
    const novo = { ...config, camposPersonalizados: rascunho.camposPersonalizados };
    const erro = validarConfigOnda2(novo);
    if (erro) { notificar(erro, 'erro'); return; }
    if (onSalvar(novo, `${novo.camposPersonalizados.filter((c) => c.ativo).length} campos personalizados ativos`)) notificar('Campos do chamado salvos.');
  }
  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Campos do chamado</h1>
          <p className="texto-suave">Informações extras que a equipe preenche em cada chamado.</p>
        </div>
        <div className="cabecalho-acoes">
          <button type="button" className="botao-primario" disabled={!alterado} onClick={salvar}>Salvar</button>
        </div>
      </header>
      <div className="hub-pagina hub-leitura">
        <SecoesConfigOnda2 empresas={[]} equipes={[]} rascunho={rascunho} onRascunho={setRascunho} slaEmpresa={[]} onSlaEmpresa={() => {}} mostrarExpediente={false} mostrarCampos />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Timeline 360º do solicitante (lateral do detalhe, recolhida)
// ---------------------------------------------------------------------------

export function PainelTimelineSolicitante({
  chamado,
  todos,
  ativos,
  contratos,
  empresaNome,
  onAbrirChamado,
}: {
  chamado: Chamado;
  todos: Chamado[];
  ativos: Ativo[];
  contratos: Contrato[];
  empresaNome?: string;
  onAbrirChamado?: (id: string) => void;
}) {
  const t = timelineSolicitante(chamado, todos, ativos, contratos);
  const resumo =
    t.totalAnteriores === 0
      ? 'primeiro chamado'
      : `${t.totalAnteriores} ${t.totalAnteriores === 1 ? 'chamado anterior' : 'chamados anteriores'}`;
  return (
    <SecaoRecolhivel id="detalhe-solicitante-360" titulo={`Quem pediu: ${chamado.solicitante}`} resumo={resumo}>
      <dl className="lista-dados">
        <div>
          <dt>Empresa</dt>
          <dd>{empresaNome ?? '—'}{chamado.departamento ? ` · ${chamado.departamento}` : ''}</dd>
        </div>
        {t.contrato && (
          <div>
            <dt>Contrato</dt>
            <dd>{t.contrato.cliente} · {t.contrato.horasMes}h/mês</dd>
          </div>
        )}
        <div>
          <dt>Histórico</dt>
          <dd>
            {t.totalAnteriores === 0
              ? 'Nenhum chamado anterior.'
              : `${t.totalAnteriores} ${t.totalAnteriores === 1 ? 'anterior' : 'anteriores'} · ${t.abertosAgora} ainda ${t.abertosAgora === 1 ? 'aberto' : 'abertos'}`}
          </dd>
        </div>
        {t.satisfacaoMedia !== null && (
          <div>
            <dt>Avaliações</dt>
            <dd>
              <Star size={13} className="icone" aria-hidden="true" /> {t.satisfacaoMedia.toFixed(1).replace('.', ',')} de 5
              {' '}({t.avaliacoes} {t.avaliacoes === 1 ? 'avaliação' : 'avaliações'})
            </dd>
          </div>
        )}
        {t.equipamentos.length > 0 && (
          <div>
            <dt>Equipamentos</dt>
            <dd>{t.equipamentos.map((a) => `${a.patrimonio} (${a.modelo})`).join(' · ')}</dd>
          </div>
        )}
      </dl>
      {t.anteriores.length > 0 && (
        <ul className="timeline-anteriores">
          {t.anteriores.map((c) => (
            <li key={c.id}>
              {onAbrirChamado ? (
                <button type="button" className="link-inline" onClick={() => onAbrirChamado(c.id)}>
                  {c.codigo} · {c.titulo}
                </button>
              ) : (
                <strong>{c.codigo} · {c.titulo}</strong>
              )}
              <small className="texto-suave bloco">
                {ROTULO_STATUS[c.status]} · {formatarData(c.criadoEm)}
                {c.satisfacao ? ` · avaliou ${c.satisfacao} de 5` : ''}
              </small>
            </li>
          ))}
        </ul>
      )}
    </SecaoRecolhivel>
  );
}

// ---------------------------------------------------------------------------
// Tags e campos personalizados no detalhe + linha do OLA
// ---------------------------------------------------------------------------

export function PainelTagsCampos({
  chamado,
  campos,
  podeGerenciar,
  onAtualizar,
}: {
  chamado: Chamado;
  campos: CampoPersonalizado[];
  podeGerenciar: boolean;
  onAtualizar: (novo: Chamado, mensagem: string) => void;
}) {
  const notificar = useToast();
  const [novaTag, setNovaTag] = useState('');
  const ativos = campos.filter((c) => c.ativo);
  const tags = chamado.tags ?? [];
  if (!podeGerenciar && tags.length === 0 && ativos.every((c) => !chamado.camposPersonalizados?.[c.id])) return null;

  function enviarTag(e: React.FormEvent) {
    e.preventDefault();
    const r = adicionarTag(chamado, novaTag);
    if (r.erro) {
      notificar(r.erro, 'erro');
      return;
    }
    setNovaTag('');
    onAtualizar(r.chamado, `Tag adicionada a ${chamado.codigo}.`);
  }

  function mudarCampo(campo: CampoPersonalizado, valor: string) {
    if (!valorCampoValido(campo, valor)) {
      notificar(`“${valor}” não é uma opção de ${campo.rotulo}.`, 'erro');
      return;
    }
    const iso = new Date().toISOString();
    onAtualizar(
      {
        ...chamado,
        camposPersonalizados: { ...(chamado.camposPersonalizados ?? {}), [campo.id]: valor },
        atualizadoEm: iso,
        historico: [
          ...chamado.historico,
          { id: `ev-${Date.now()}-campo`, descricao: `${campo.rotulo}: ${valor || '(limpo)'}`, criadoEm: iso },
        ],
      },
      `${campo.rotulo} atualizado.`,
    );
  }

  return (
    <SecaoRecolhivel
      id="detalhe-tags-campos"
      titulo="Tags e campos"
      resumo={tags.length ? tags.map((t) => `#${t}`).join(' ') : undefined}
    >
      <div className="tags-chamado">
        {tags.length === 0 && <span className="texto-suave">Sem tags ainda.</span>}
        {tags.map((tag) => (
          <span key={tag} className="tag-chip">
            #{tag}
            {podeGerenciar && (
              <button
                type="button"
                aria-label={`Remover tag ${tag}`}
                onClick={() => onAtualizar(removerTag(chamado, tag), `Tag ${tag} removida.`)}
              >
                <X size={12} />
              </button>
            )}
          </span>
        ))}
      </div>
      {podeGerenciar && (
        <form className="form-nova-tag" onSubmit={enviarTag}>
          <input
            aria-label="Nova tag"
            maxLength={40}
            placeholder="Nova tag (ex.: vip)"
            value={novaTag}
            onChange={(e) => setNovaTag(e.target.value)}
          />
          <button type="submit" className="botao-secundario botao-pequeno" disabled={!novaTag.trim()}>
            Adicionar
          </button>
        </form>
      )}
      {ativos.length > 0 && (
        <div className="campos-personalizados">
          {ativos.map((campo) => {
            const valor = chamado.camposPersonalizados?.[campo.id] ?? '';
            return (
              <label key={campo.id}>
                {campo.rotulo}
                {campo.tipo === 'selecao' ? (
                  <select
                    aria-label={campo.rotulo}
                    value={valor}
                    disabled={!podeGerenciar}
                    onChange={(e) => mudarCampo(campo, e.target.value)}
                  >
                    <option value="">Não informado</option>
                    {campo.opcoes.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    aria-label={campo.rotulo}
                    maxLength={500}
                    defaultValue={valor}
                    disabled={!podeGerenciar}
                    placeholder="Não informado"
                    onBlur={(e) => {
                      if (e.target.value.trim() !== valor) mudarCampo(campo, e.target.value.trim());
                    }}
                  />
                )}
              </label>
            );
          })}
        </div>
      )}
    </SecaoRecolhivel>
  );
}

/** Linha compacta do OLA para a lateral (meta interna da equipe atual). */
export function LinhaOla({ ola }: { ola: SituacaoOla }) {
  if (!ola.equipe || ola.estado === 'sem_meta' || ola.estado === 'encerrado') return null;
  return (
    <small className={`texto-suave bloco ola-linha ola-${ola.estado}`}>
      Meta interna ({ola.equipe.nome}): {formatarDuracao(ola.horasNaEquipe)} de {ola.metaHoras}h · {ROTULO_OLA[ola.estado].toLowerCase()}
    </small>
  );
}
