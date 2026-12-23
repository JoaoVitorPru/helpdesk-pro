import { useState } from 'react';
import { Building2, Pencil, Plus, ShieldCheck, Trash } from 'lucide-react';
import type { Chamado } from '../lib/domain';
import {
  PLANOS_EMPRESA,
  resumoEmpresas,
  validarEmpresa,
  type Empresa,
  type FiltroEmpresa,
  type PlanoEmpresa,
} from '../lib/empresas';
import type { Escopo } from '../lib/operacao';
import { ConfirmarModal, EstadoVazio, Modal } from '../componentes';

function EditorEmpresa({
  inicial,
  existentes,
  onSalvar,
  onFechar,
}: {
  inicial: Empresa;
  existentes: Empresa[];
  onSalvar: (e: Empresa) => void;
  onFechar: () => void;
}) {
  const [e, setE] = useState(inicial);
  const [erro, setErro] = useState('');
  function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    const problema = validarEmpresa(e, existentes);
    if (problema) {
      setErro(problema);
      return;
    }
    onSalvar({ ...e, nome: e.nome.trim(), segmento: e.segmento.trim(), cidade: e.cidade.trim() });
  }
  return (
    <Modal titulo={inicial.nome ? `Editar “${inicial.nome}”` : 'Nova empresa'} onFechar={onFechar}>
      <form className="form-config" onSubmit={salvar}>
        <label>
          Nome da empresa
          <input maxLength={200} value={e.nome} onChange={(ev) => setE({ ...e, nome: ev.target.value })} placeholder="Ex.: Vetor Contabilidade" />
        </label>
        <div className="grade-form grade-form-2">
          <label>
            Segmento
            <input maxLength={200} value={e.segmento} onChange={(ev) => setE({ ...e, segmento: ev.target.value })} placeholder="Ex.: Saúde" />
          </label>
          <label>
            Cidade
            <input maxLength={200} value={e.cidade} onChange={(ev) => setE({ ...e, cidade: ev.target.value })} placeholder="Ex.: Joinville/SC" />
          </label>
        </div>
        <label>
          Plano
          <select value={e.plano} onChange={(ev) => setE({ ...e, plano: ev.target.value as PlanoEmpresa })}>
            {PLANOS_EMPRESA.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={e.ativa} onChange={(ev) => setE({ ...e, ativa: ev.target.checked })} />
          Empresa ativa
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
            Salvar empresa
          </button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Multi-empresa: organizações separadas na mesma operação. O técnico filtra
 * tudo por empresa (seletor na barra lateral); o solicitante só vê a própria.
 */
export function TelaEmpresas({
  empresas,
  chamados,
  filtro,
  modo,
  agora,
  onFiltrar,
  onSalvar,
}: {
  empresas: Empresa[];
  chamados: Chamado[];
  filtro: FiltroEmpresa;
  modo: Escopo;
  agora: Date;
  onFiltrar: (filtro: FiltroEmpresa) => void;
  onSalvar: (lista: Empresa[], detalhe: string) => void;
}) {
  const [editando, setEditando] = useState<Empresa | null>(null);
  const [excluindo, setExcluindo] = useState<Empresa | null>(null);
  const resumo = resumoEmpresas(empresas, chamados, agora);

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Empresas</h1>
          <p className="texto-suave">
            Clientes separados na mesma operação: chamados, contratos e equipamentos de cada empresa
            não se misturam. Você filtra tudo pelo seletor na barra lateral; quem pede ajuda só vê a
            própria empresa.
          </p>
        </div>
        <div className="cabecalho-acoes">
          <button
            type="button"
            className="botao-primario"
            onClick={() =>
              setEditando({
                id: `emp-${Date.now().toString(36)}`,
                nome: '',
                segmento: '',
                cidade: '',
                plano: 'Essencial',
                ativa: true,
              })
            }
          >
            <Plus size={16} className="icone" /> Nova empresa
          </button>
        </div>
      </header>

      <p className="aviso-simulacao">
        <ShieldCheck size={15} className="icone" aria-hidden="true" />{' '}
        {modo === 'demo' ? (
          <>
            Na demonstração, o isolamento é feito pelas regras do app (testadas): solicitante de uma
            empresa não enxerga chamados de outra. Na conta real, rode <code>supabase/v6.sql</code>{' '}
            para o mesmo isolamento virar policy no banco (RLS).
          </>
        ) : (
          <>
            Nesta conta, as empresas ficam neste navegador até rodar <code>supabase/v6.sql</code> no
            projeto — aí o isolamento passa a ser imposto pelo banco (RLS), não só pela tela.
          </>
        )}
      </p>

      {empresas.length === 0 ? (
        <section className="painel">
          <EstadoVazio icone={Building2} titulo="Nenhuma empresa cadastrada" />
        </section>
      ) : (
        <ul className="grade-empresas">
          {resumo.map(({ empresa, total, ativos, slaVencidos, satisfacaoMedia }) => (
            <li key={empresa.id} className={`painel cartao-empresa${empresa.ativa ? '' : ' inativa'}`}>
              <div className="cartao-config-topo">
                <h2>
                  <Building2 size={18} className="icone" aria-hidden="true" /> {empresa.nome}
                </h2>
                <div className="cartao-config-acoes">
                  <button type="button" className="botao-icone-claro" aria-label={`Editar ${empresa.nome}`} onClick={() => setEditando(empresa)}>
                    <Pencil size={16} />
                  </button>
                  <button
                    type="button"
                    className="botao-icone-claro"
                    aria-label={`Excluir ${empresa.nome}`}
                    disabled={empresas.length <= 1}
                    title={empresas.length <= 1 ? 'Precisa existir pelo menos uma empresa' : undefined}
                    onClick={() => setExcluindo(empresa)}
                  >
                    <Trash size={16} />
                  </button>
                </div>
              </div>
              <p className="texto-suave cartao-config-texto">
                {[empresa.segmento, empresa.cidade, `Plano ${empresa.plano}`].filter(Boolean).join(' · ')}
                {!empresa.ativa && ' · inativa'}
              </p>
              <dl className="empresa-numeros">
                <div>
                  <dt>Chamados</dt>
                  <dd>{total}</dd>
                </div>
                <div>
                  <dt>Em aberto</dt>
                  <dd>{ativos}</dd>
                </div>
                <div>
                  <dt>SLA vencido</dt>
                  <dd>{slaVencidos}</dd>
                </div>
                <div>
                  <dt>Satisfação</dt>
                  <dd>{satisfacaoMedia === null ? '—' : `${satisfacaoMedia.toFixed(1).replace('.', ',')}/5`}</dd>
                </div>
              </dl>
              <button
                type="button"
                className={filtro === empresa.id ? 'botao-primario botao-pequeno' : 'botao-secundario botao-pequeno'}
                aria-pressed={filtro === empresa.id}
                onClick={() => onFiltrar(filtro === empresa.id ? 'todas' : empresa.id)}
              >
                {filtro === empresa.id ? 'Mostrando só esta empresa' : 'Ver só esta empresa'}
              </button>
            </li>
          ))}
        </ul>
      )}

      {editando && (
        <EditorEmpresa
          inicial={editando}
          existentes={empresas}
          onFechar={() => setEditando(null)}
          onSalvar={(e) => {
            const existe = empresas.some((x) => x.id === e.id);
            onSalvar(
              existe ? empresas.map((x) => (x.id === e.id ? e : x)) : [...empresas, e],
              `${existe ? 'editou' : 'criou'} a empresa “${e.nome}”`,
            );
            setEditando(null);
          }}
        />
      )}
      {excluindo && (
        <ConfirmarModal
          titulo="Excluir empresa?"
          mensagem={
            <p>
              A empresa <strong>{excluindo.nome}</strong> sai do cadastro. Os chamados dela continuam
              existindo e voltam a aparecer em “Todas as empresas”.
            </p>
          }
          rotuloConfirmar="Excluir empresa"
          onCancelar={() => setExcluindo(null)}
          onConfirmar={() => {
            onSalvar(empresas.filter((x) => x.id !== excluindo.id), `excluiu a empresa “${excluindo.nome}”`);
            if (filtro === excluindo.id) onFiltrar('todas');
            setExcluindo(null);
          }}
        />
      )}
    </>
  );
}
