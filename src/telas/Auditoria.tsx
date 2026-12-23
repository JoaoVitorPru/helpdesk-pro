import { useState } from 'react';
import { Download, ScrollText, Search } from 'lucide-react';
import {
  ROTULO_ACAO,
  auditoriaParaCsv,
  filtrarAuditoria,
  type AcaoAuditoria,
  type FiltroAuditoria,
  type RegistroAuditoria,
} from '../lib/auditoria';
import type { Escopo } from '../lib/operacao';
import { Avatar, EstadoVazio } from '../componentes';
import { baixarCsv, dataParaNomeArquivo } from '../lib/util';

const POR_PAGINA = 50;

/** Trilha de auditoria: quem fez o quê, quando — com filtros e exportação CSV. */
export function TelaAuditoria({ registros, modo }: { registros: RegistroAuditoria[]; modo: Escopo }) {
  const [filtro, setFiltro] = useState<FiltroAuditoria>({ busca: '', ator: 'todos', acao: 'todas' });
  const [limite, setLimite] = useState(POR_PAGINA);
  const atores = [...new Set(registros.map((r) => r.ator))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const acoes = [...new Set(registros.map((r) => r.acao))];
  const lista = filtrarAuditoria(registros, filtro);

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Auditoria</h1>
          <p className="texto-suave">Cada ação registrada com autor, horário e o que mudou. Registros não são editáveis pela interface.</p>
        </div>
        <div className="cabecalho-acoes">
          <button
            type="button"
            className="botao-secundario"
            disabled={lista.length === 0}
            onClick={() => baixarCsv(`auditoria-${dataParaNomeArquivo()}.csv`, auditoriaParaCsv(lista))}
          >
            <Download size={16} className="icone" /> Exportar CSV
          </button>
        </div>
      </header>

      <p className="aviso-simulacao">
        {modo === 'demo'
          ? 'Na demonstração, a trilha fica neste navegador e registra as ações feitas aqui (os dados de exemplo não têm passado auditado).'
          : 'Na conta real, esta tela mostra as ações feitas neste navegador. A trilha à prova de cliente fica no banco: supabase/v4.sql cria a tabela auditoria com trigger em chamados e comentários.'}
      </p>

      <section className="filtros filtros-auditoria">
        <label className="campo-busca">
          <Search size={16} aria-hidden="true" />
          <input maxLength={120}
            type="search"
            aria-label="Buscar na auditoria"
            placeholder="Chamado, pessoa, detalhe…"
            value={filtro.busca}
            onChange={(e) => setFiltro({ ...filtro, busca: e.target.value })}
          />
        </label>
        <select aria-label="Filtrar por pessoa" value={filtro.ator} onChange={(e) => setFiltro({ ...filtro, ator: e.target.value })}>
          <option value="todos">Todas as pessoas</option>
          {atores.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
        <select aria-label="Filtrar por ação" value={filtro.acao} onChange={(e) => setFiltro({ ...filtro, acao: e.target.value as AcaoAuditoria | 'todas' })}>
          <option value="todas">Todas as ações</option>
          {acoes.map((a) => (
            <option key={a} value={a}>
              {ROTULO_ACAO[a]}
            </option>
          ))}
        </select>
      </section>

      {lista.length === 0 ? (
        <section className="painel">
          <EstadoVazio
            icone={ScrollText}
            titulo={registros.length ? 'Nenhum registro com esses filtros' : 'Nada registrado ainda'}
            texto={registros.length ? undefined : 'Mude um status, comente ou altere uma configuração — aparece aqui na hora.'}
          />
        </section>
      ) : (
        <section className="painel sem-padding">
          <ol className="trilha" data-testid="trilha">
            {lista.slice(0, limite).map((r) => (
              <li key={r.id}>
                <time dateTime={r.em}>
                  {new Date(r.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </time>
                <span className="trilha-ator">
                  <Avatar nome={r.ator} tamanho="p" />
                  {r.ator}
                  <small className="texto-suave">{r.papel === 'sistema' ? 'sistema' : r.papel === 'tecnico' ? 'técnico' : 'solicitante'}</small>
                </span>
                <span className="trilha-acao">
                  <strong>{Object.hasOwn(ROTULO_ACAO, r.acao) ? ROTULO_ACAO[r.acao] : r.acao}</strong> <span className="mono">{r.alvo}</span>
                  {r.detalhe && <small className="texto-suave bloco">{r.detalhe}</small>}
                </span>
              </li>
            ))}
          </ol>
          {lista.length > limite && (
            <div className="tabela-rodape">
              <button type="button" className="botao-secundario botao-pequeno" onClick={() => setLimite(limite + POR_PAGINA)}>
                Mostrar mais ({lista.length - limite})
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
