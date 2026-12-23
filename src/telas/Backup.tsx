import { useRef, useState } from 'react';
import { DatabaseBackup, Download, History, Upload } from 'lucide-react';
import {
  analisarTextoBackup,
  idadeBackupDias,
  resumirBackup,
  type PacoteBackup,
  type RegistroBackup, LIMITE_BACKUP_BYTES } from '../lib/backup';
import type { Escopo } from '../lib/operacao';
import { EstadoVazio, Modal } from '../componentes';

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function TelaBackup({
  modo,
  chamadosAtuais,
  historico,
  onExportar,
  onRestaurar,
}: {
  modo: Escopo;
  chamadosAtuais: number;
  historico: RegistroBackup[];
  onExportar: () => void;
  /** Retorna mensagem de erro, ou null se restaurou. */
  onRestaurar: (pacote: PacoteBackup, arquivo: string, tamanhoBytes: number) => Promise<string | null>;
}) {
  const entradaArquivo = useRef<HTMLInputElement>(null);
  const [pendente, setPendente] = useState<{ pacote: PacoteBackup; arquivo: string; tamanho: number } | null>(null);
  const [confirmacao, setConfirmacao] = useState('');
  const [erro, setErro] = useState('');
  const [restaurando, setRestaurando] = useState(false);

  async function escolherArquivo(arquivo: File | undefined) {
    setErro('');
    if (!arquivo) return;
    if (arquivo.size > LIMITE_BACKUP_BYTES) {
      setErro('Arquivo de backup grande demais (máx. 10 MB). Nada foi alterado.');
      return;
    }
    let texto: string;
    try {
      texto = await arquivo.text();
    } catch {
      setErro('Não consegui ler o arquivo escolhido. Nada foi alterado.');
      return;
    }
    const resultado = analisarTextoBackup(texto);
    if (!resultado.ok) {
      setErro(resultado.erro);
      return;
    }
    setConfirmacao('');
    setPendente({ pacote: resultado.pacote, arquivo: arquivo.name, tamanho: arquivo.size });
  }

  async function restaurar() {
    if (!pendente) return;
    setRestaurando(true);
    let problema: string | null;
    try {
      problema = await onRestaurar(pendente.pacote, pendente.arquivo, pendente.tamanho);
    } catch {
      problema = 'A restauração falhou no meio do caminho. Confira os dados antes de tentar de novo.';
    } finally {
      setRestaurando(false);
    }
    if (problema) {
      setErro(problema);
      return;
    }
    setPendente(null);
  }

  const resumo = pendente ? resumirBackup(pendente.pacote) : null;

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Backup e restauração</h1>
          <p className="texto-suave">
            Um arquivo JSON versionado com chamados e todos os cadastros (problemas, mudanças,
            plantão, cargos, empresas, ativos…). Guarde onde quiser; restaurar valida o arquivo e
            pede confirmação antes de substituir qualquer coisa.
          </p>
        </div>
      </header>

      <div className="grade-backup">
        <section className="painel" aria-labelledby="titulo-exportar-backup">
          <h2 id="titulo-exportar-backup">
            <Download size={16} className="icone" aria-hidden="true" /> Exportar backup
          </h2>
          <p className="texto-suave">
            {modo === 'demo'
              ? `Baixa tudo o que está nesta demonstração (${chamadosAtuais} chamados e os cadastros) num arquivo só. Nada sai do navegador além do download.`
              : 'Na conta real, este arquivo guarda os cadastros deste navegador e uma cópia dos chamados. O backup de verdade do banco é o do Supabase (abaixo).'}
          </p>
          <button className="botao-primario" onClick={onExportar}>
            <DatabaseBackup size={16} className="icone" aria-hidden="true" /> Baixar backup agora
          </button>
        </section>

        <section className="painel" aria-labelledby="titulo-restaurar-backup">
          <h2 id="titulo-restaurar-backup">
            <Upload size={16} className="icone" aria-hidden="true" /> Restaurar de um arquivo
          </h2>
          <p className="texto-suave">
            Escolha um backup gerado aqui. Você vê o resumo do conteúdo e confirma antes de
            substituir os dados atuais ({chamadosAtuais} chamados). Arquivo errado é recusado sem
            tocar em nada.
          </p>
          <input
            ref={entradaArquivo}
            type="file"
            accept="application/json,.json"
            aria-label="Arquivo de backup"
            style={{ display: 'none' }}
            onChange={(e) => {
              void escolherArquivo(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button className="botao-secundario" onClick={() => entradaArquivo.current?.click()}>
            <Upload size={16} className="icone" aria-hidden="true" /> Escolher arquivo de backup
          </button>
          {erro && (
            <p className="erro" role="alert">
              {erro}
            </p>
          )}
        </section>
      </div>

      <section className="painel" aria-labelledby="titulo-backup-real" style={{ marginBottom: 16 }}>
        <h2 id="titulo-backup-real">E na conta real (Supabase)?</h2>
        <p className="texto-suave">
          O banco de verdade tem backup próprio: o Supabase faz backups automáticos conforme o plano
          do projeto (painel do projeto → Database → Backups) e dá para gerar um dump completo com{' '}
          <code>pg_dump</code> usando a connection string do projeto. Este arquivo daqui cobre a
          demonstração e os cadastros deste navegador — ele <strong>não</strong> substitui o backup
          do banco, e restaurar aqui não escreve no Supabase.
        </p>
      </section>

      <section className="painel" aria-labelledby="titulo-historico-backup">
        <h2 id="titulo-historico-backup">
          <History size={16} className="icone" aria-hidden="true" /> Histórico de backups
        </h2>
        {historico.length === 0 ? (
          <EstadoVazio icone={History} titulo="Nenhum backup ainda" texto="Exporte o primeiro e ele aparece aqui, com data, quem fez e tamanho." />
        ) : (
          <ul className="lista-backups">
            {historico.map((r) => (
              <li key={r.id}>
                <span className={`badge ${r.tipo === 'exportado' ? 'badge-problema-resolvido' : 'badge-mudanca-aguardando_aprovacao'}`}>
                  {r.tipo === 'exportado' ? 'Exportado' : 'Restaurado'}
                </span>
                <span className="arquivo">{r.arquivo}</span>
                <span className="texto-suave">
                  {dataHora(r.em)} · por {r.por} · {r.chamados} chamados · ~{r.tamanhoKb} KB
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {pendente && resumo && (
        <Modal titulo="Restaurar este backup?" onFechar={() => setPendente(null)}>
          <p>
            Arquivo <strong>{pendente.arquivo}</strong>, gerado em {dataHora(resumo.geradoEm)} por{' '}
            {resumo.geradoPor} (app {resumo.app}, {resumo.escopo}).
          </p>
          {(() => { const dias = idadeBackupDias(resumo.geradoEm); return dias !== null && dias > 90 ? (
            <p className="aviso-simulacao" role="alert">Este backup tem {dias} dias. Restaurar volta os dados para aquela data — confira se é isso mesmo.</p>
          ) : null; })()}
          <dl className="resumo-backup">
            <div>
              <dt>Chamados</dt>
              <dd>{resumo.chamados}</dd>
            </div>
            <div>
              <dt>Ativos</dt>
              <dd>{resumo.chamadosAtivos}</dd>
            </div>
            <div>
              <dt>Problemas</dt>
              <dd>{resumo.problemas}</dd>
            </div>
            <div>
              <dt>Mudanças</dt>
              <dd>{resumo.mudancas}</dd>
            </div>
            <div>
              <dt>Empresas</dt>
              <dd>{resumo.empresas}</dd>
            </div>
            <div>
              <dt>Equipamentos</dt>
              <dd>{resumo.ativos}</dd>
            </div>
            <div>
              <dt>Macros</dt>
              <dd>{resumo.macros}</dd>
            </div>
            <div>
              <dt>Serviços</dt>
              <dd>{resumo.servicos}</dd>
            </div>
            <div>
              <dt>Turnos de plantão</dt>
              <dd>{resumo.turnosPlantao}</dd>
            </div>
            <div>
              <dt>Cargos</dt>
              <dd>{resumo.cargos}</dd>
            </div>
            <div>
              <dt>Atribuições de cargo</dt>
              <dd>{resumo.atribuicoesCargo}</dd>
            </div>
            <div>
              <dt>Regras de automação</dt>
              <dd>{resumo.regras}</dd>
            </div>
            <div>
              <dt>Caixa de e-mail</dt>
              <dd>{resumo.caixa}</dd>
            </div>
            <div>
              <dt>Conversas de chat</dt>
              <dd>{resumo.conversas}</dd>
            </div>
            <div>
              <dt>Aprovações</dt>
              <dd>{resumo.aprovacoes}</dd>
            </div>
            <div>
              <dt>Contratos</dt>
              <dd>{resumo.contratos}</dd>
            </div>
          </dl>
          <p className="erro" role="alert">
            Restaurar substitui os dados atuais desta {modo === 'demo' ? 'demonstração' : 'conta neste navegador'} (
            {chamadosAtuais} chamados). Se quiser guardar o estado atual, exporte um backup antes.
          </p>
          <form
            className="form-config"
            onSubmit={(e) => {
              e.preventDefault();
              if (confirmacao.trim().toUpperCase() === 'RESTAURAR') void restaurar();
            }}
          >
            <label>
              Digite RESTAURAR para confirmar
              <input maxLength={200} value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} autoComplete="off" />
            </label>
            <div className="acoes-form">
              <button type="button" className="botao-secundario" onClick={() => setPendente(null)}>
                Cancelar
              </button>
              <button
                type="submit"
                className="botao-primario"
                disabled={confirmacao.trim().toUpperCase() !== 'RESTAURAR' || restaurando}
              >
                {restaurando ? 'Restaurando…' : 'Restaurar backup'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
