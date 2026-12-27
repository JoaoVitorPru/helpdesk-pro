import { useState } from 'react';
import { Download, FileJson2, ShieldCheck, Trash } from 'lucide-react';
import type { Chamado, Usuario } from '../lib/domain';
import { FRASE_CONFIRMACAO, montarPacoteDados, type PacoteDados, type ResiduosOperacao } from '../lib/lgpd';
import type { Ativo } from '../lib/ativos';
import type { RegistroAuditoria } from '../lib/auditoria';
import { chavesDaDemo, type Escopo } from '../lib/operacao';
import { Modal } from '../componentes';
import type { AcaoRetencao, ConfigRetencao } from '../lib/onda5';
import { PainelRetencao } from './Onda5';

/** Direitos do titular (LGPD): portabilidade e eliminação, com confirmação. */
export function Privacidade({
  usuario,
  modo,
  chamados,
  ativos,
  auditoria,
  residuos,
  onExportar,
  onApagar,
  onPedirExclusao,
  retencao,
}: {
  usuario: Usuario;
  modo: Escopo;
  chamados: Chamado[];
  ativos: Ativo[];
  auditoria: RegistroAuditoria[];
  residuos?: ResiduosOperacao;
  onExportar: (pacote: PacoteDados) => void;
  onApagar: () => Promise<void>;
  onPedirExclusao: () => Promise<void>;
  /** Onda 5: retenção LGPD (só quem tem a permissão recebe). */
  retencao?: {
    config: ConfigRetencao;
    chamados: Chamado[];
    agora: Date;
    onSalvarConfig: (config: ConfigRetencao) => void;
    onAplicar: (alvos: Chamado[], acao: AcaoRetencao) => Promise<void>;
  };
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [frase, setFrase] = useState('');
  const [apagando, setApagando] = useState(false);
  const [erro, setErro] = useState('');
  const pacote = () =>
    montarPacoteDados(usuario, {
      chamados,
      ativos,
      auditoria,
      residuos,
      modo: modo === 'demo' ? 'demo' : 'supabase',
      preferencias: Object.fromEntries(
        chavesDaDemo()
          // Allowlist exata: substring do nome vazaria cadastros de terceiros
          // (nome "conta" casaria com todas as chaves da conta real).
          .filter(
            (k) =>
              k === 'helpdesk-pro-tema' ||
              k === 'helpdesk-pro-visao-chamados' ||
              (usuario.id !== undefined && k === `helpdesk-pro-notificacoes-lidas:${usuario.id}`),
          )
          .map((k) => [k, localStorage.getItem(k)]),
      ),
    });
  const previa = pacote();

  return (
    <div className="privacidade">
      <header className="cabecalho">
        <div>
          <h1>Meus dados</h1>
          <p className="texto-suave">Seus direitos de titular pela LGPD (Lei 13.709/2018): saber o que temos, levar com você e pedir para apagar.</p>
        </div>
      </header>

      <section className="painel">
        <h2>O que o HelpDesk Pro guarda sobre você</h2>
        <dl className="faixa-sla-numeros">
          <div>
            <dt>Chamados que você abriu</dt>
            <dd>{previa.chamadosAbertos.length}</dd>
          </div>
          <div>
            <dt>Comentários em outros chamados</dt>
            <dd>{previa.comentariosEmOutrosChamados.length}</dd>
          </div>
          {usuario.papel === 'tecnico' && (
            <div>
              <dt>Chamados que você atende</dt>
              <dd>{previa.chamadosAtendidos.length}</dd>
            </div>
          )}
          <div>
            <dt>Equipamentos no seu nome</dt>
            <dd>{previa.equipamentos.length}</dd>
          </div>
          <div>
            <dt>Registros de auditoria</dt>
            <dd>{previa.auditoria.length}</dd>
          </div>
        </dl>
        <p className="texto-suave">
          Para quê: atender seus pedidos, medir prazos e manter histórico de quem fez cada alteração. Nada é vendido nem
          compartilhado fora da empresa.
        </p>
      </section>

      <div className="grade-2">
        <section className="painel">
          <h2>
            <FileJson2 size={16} className="icone" aria-hidden="true" /> Exportar meus dados
          </h2>
          <p>Um arquivo com tudo o que aparece acima, para você guardar ou levar para outro lugar. Cópias que você já baixou continuam com você: apague-as se quiser eliminar também essas cópias.</p>
          <details>
            <summary>Detalhes técnicos do arquivo</summary>
            <p className="texto-suave">Formato JSON legível, incluindo os cadastros guardados neste navegador (caixa de e-mail, aprovações, apontamentos, plantão, equipes e cargo) — portabilidade (LGPD, art. 18, V).</p>
          </details>
          <button type="button" className="botao-primario" onClick={() => onExportar(pacote())}>
            <Download size={16} className="icone" /> Baixar JSON
          </button>
        </section>

        <section className="painel painel-perigo">
          <h2>
            <Trash size={16} className="icone" aria-hidden="true" /> Apagar meus dados
          </h2>
          {modo === 'demo' ? (
            <>
              <p>
                Apaga os chamados que você abriu, tira seu nome dos comentários e do histórico de alterações, devolve
                seus equipamentos ao estoque e limpa suas preferências e os cadastros guardados neste navegador.
                Arquivos que você já baixou não são alcançados. <strong>Não dá para desfazer</strong> (só
                restaurando os dados de exemplo).
              </p>
              <button type="button" className="botao-perigo" onClick={() => setConfirmando(true)}>
                Apagar meus dados da demonstração
              </button>
            </>
          ) : (
            <>
              <p>
                Na conta real, a eliminação é feita no banco pela equipe responsável (alguns registros podem ter de ser
                mantidos por obrigação legal). O botão abaixo abre um chamado formal com o pedido.
              </p>
              <button
                type="button"
                className="botao-secundario"
                onClick={() => {
                  setErro('');
                  void onPedirExclusao().catch(() => setErro('Não consegui registrar o pedido agora. Tente de novo em instantes.'));
                }}
              >
                <ShieldCheck size={16} className="icone" /> Solicitar eliminação
              </button>
              {erro && (
                <p className="erro" role="alert">
                  {erro}
                </p>
              )}
            </>
          )}
        </section>
      </div>

      {retencao && (
        <PainelRetencao
          config={retencao.config}
          chamados={retencao.chamados}
          modo={modo}
          agora={retencao.agora}
          onSalvarConfig={retencao.onSalvarConfig}
          onAplicar={retencao.onAplicar}
        />
      )}

      {confirmando && (
        <Modal titulo="Apagar seus dados?" onFechar={() => setConfirmando(false)}>
          <form
            className="form-config"
            onSubmit={(e) => {
              e.preventDefault();
              if (frase.trim().toUpperCase() !== FRASE_CONFIRMACAO || apagando) return;
              setApagando(true);
              void onApagar()
                .catch(() => setErro('Não consegui apagar agora. Nada foi removido; tente de novo.'))
                .finally(() => setApagando(false));
            }}
          >
            <p>
              Isso apaga <strong>{previa.chamadosAbertos.length} chamados</strong> e anonimiza{' '}
              <strong>{previa.comentariosEmOutrosChamados.length} comentários</strong> de {usuario.nome} nesta demonstração.
              Depois você sai da conta.
            </p>
            <label>
              Digite <strong>{FRASE_CONFIRMACAO}</strong> para confirmar
              <input maxLength={200} value={frase} onChange={(e) => setFrase(e.target.value)} autoComplete="off" />
            </label>
            <div className="acoes-form">
              <button type="button" className="botao-secundario" onClick={() => setConfirmando(false)}>
                Cancelar
              </button>
              <button type="submit" className="botao-perigo" disabled={frase.trim().toUpperCase() !== FRASE_CONFIRMACAO || apagando}>
                {apagando ? 'Apagando…' : 'Apagar definitivamente'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
