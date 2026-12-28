// Telas e painéis da Onda 5 (v8.5): segurança da conta (MFA TOTP real na
// conta Supabase, demo rotulada), primeiros passos guiados sem modal,
// correlação explicável de chamados e retenção LGPD com prévia.

import { useEffect, useState } from 'react';
import { Check, ShieldCheck, X } from 'lucide-react';
import type { Chamado, Usuario } from '../lib/domain';
import type { Escopo } from '../lib/operacao';
import {
  confirmarCodigoTotp,
  desativarTotp,
  iniciarCadastroTotp,
  listarFatoresTotp,
  type EnrollTotp,
  type FatorTotp,
} from '../lib/mfa';
import {
  previaRetencao,
  type AcaoRetencao,
  type ConfigRetencao,
  type EstadoOnboarding,
  type GrupoCorrelacao,
  type PassoOnboarding,
} from '../lib/onda5';
import { ConfirmarModal, TituloComSelo } from '../componentes';

// ---- Segurança da conta: verificação em duas etapas (MFA TOTP) -------------

export function TelaSeguranca({
  usuario,
  modo,
  onAuditar,
  onAviso,
  onAbrirPerfil,
}: {
  usuario: Usuario;
  modo: Escopo;
  onAuditar: (detalhe: string) => void;
  onAviso: (mensagem: string, tipo?: 'info' | 'erro') => void;
  onAbrirPerfil?: () => void;
}) {
  const contaReal = modo !== 'demo';
  const [fatores, setFatores] = useState<FatorTotp[] | null>(null);
  const [erro, setErro] = useState('');
  const [cadastro, setCadastro] = useState<EnrollTotp | null>(null);
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [confirmarDesativar, setConfirmarDesativar] = useState<FatorTotp | null>(null);

  const carregar = () => {
    if (!contaReal) return;
    listarFatoresTotp()
      .then((f) => {
        setFatores(f);
        setErro('');
      })
      .catch((e: Error) => setErro(e.message));
  };
  useEffect(carregar, [contaReal]);

  const verificado = fatores?.find((f) => f.status === 'verified') ?? null;

  async function comecar() {
    setOcupado(true);
    setErro('');
    try {
      // Cadastro anterior não confirmado atrapalha o nome: remove antes.
      for (const f of fatores?.filter((x) => x.status === 'unverified') ?? []) {
        await desativarTotp(f.id).catch(() => undefined);
      }
      setCadastro(await iniciarCadastroTotp());
      setCodigo('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível começar o cadastro.');
    } finally {
      setOcupado(false);
    }
  }

  async function confirmar() {
    if (!cadastro) return;
    setOcupado(true);
    setErro('');
    try {
      await confirmarCodigoTotp(cadastro.factorId, codigo);
      setCadastro(null);
      setCodigo('');
      onAuditar('ativou a verificação em duas etapas (TOTP)');
      onAviso('Verificação em duas etapas ativada. No próximo login, o código do autenticador será pedido.');
      carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Código não confere.');
    } finally {
      setOcupado(false);
    }
  }

  async function cancelarCadastro() {
    if (cadastro) await desativarTotp(cadastro.factorId).catch(() => undefined);
    setCadastro(null);
    setCodigo('');
    carregar();
  }

  async function desativar(fator: FatorTotp) {
    setConfirmarDesativar(null);
    setOcupado(true);
    setErro('');
    try {
      await desativarTotp(fator.id);
      onAuditar('desativou a verificação em duas etapas (TOTP)');
      onAviso('Verificação em duas etapas desativada nesta conta.');
      carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível desativar.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <header className="cabecalho">
        <div>
          <TituloComSelo
            titulo="Segurança da conta"
            explicacao={
              contaReal
                ? undefined
                : 'Na demonstração não existe conta nem senha de verdade, então não há autenticador para cadastrar aqui. Na sua conta, o cadastro é feito aqui e o código passa a ser pedido ao entrar.'
            }
          />
          <p className="texto-suave">
            {usuario.nome} · {contaReal ? (usuario.papel === 'tecnico' ? 'conta real' : 'sua conta') : 'demonstração'}
          </p>
        </div>
      </header>

      {onAbrirPerfil && (
        <p className="texto-suave">
          A senha fica em outro lugar:{' '}
          <button type="button" className="link-acao" onClick={onAbrirPerfil}>Trocar senha → Meu perfil</button>
        </p>
      )}

      <section className="painel" aria-labelledby="titulo-mfa">
        <h2 id="titulo-mfa">Verificação em duas etapas</h2>
        <p>
          Além da senha, o login pede um código de 6 dígitos de um aplicativo autenticador no seu celular
          (Google Authenticator, Microsoft Authenticator, 1Password e outros). Se alguém descobrir sua senha,
          ainda não entra sem o seu celular.
        </p>

        {!contaReal ? (
          <>
            <p className="aviso-simulacao">
              Demonstração: aqui não há conta de verdade, então o cadastro fica desligado — nada de QR ou código
              de mentira. Entre com a conta real e volte a esta tela para ativar de verdade.
            </p>
            <ol className="passos-numerados">
              <li>Na conta real, toque em “Ativar com aplicativo autenticador”.</li>
              <li>Leia o QR com o autenticador (ou digite a chave mostrada).</li>
              <li>Digite o código de 6 dígitos para confirmar. Pronto: o próximo login pede o código.</li>
            </ol>
          </>
        ) : erro && fatores === null ? (
          <>
            <p className="erro" role="alert">{erro}</p>
            <button type="button" className="botao-secundario" onClick={carregar}>
              Tentar de novo
            </button>
          </>
        ) : fatores === null ? (
          <p className="texto-suave" role="status">Consultando o autenticador da conta…</p>
        ) : cadastro ? (
          <div className="mfa-cadastro">
            <ol className="passos-numerados">
              <li>Abra o aplicativo autenticador no celular e adicione uma conta nova.</li>
              <li>Leia este QR{!cadastro.qrCode ? ' (indisponível aqui — use a chave abaixo)' : ''}:</li>
            </ol>
            {cadastro.qrCode && (
              <img className="mfa-qr" src={cadastro.qrCode} alt="QR para cadastrar o autenticador" width={192} height={192} />
            )}
            <p>
              Sem câmera? Digite esta chave no autenticador:{' '}
              <code className="mfa-segredo">{cadastro.segredo}</code>
            </p>
            <form
              className="mfa-confirmar"
              onSubmit={(e) => {
                e.preventDefault();
                void confirmar();
              }}
            >
              <label>
                Código de 6 dígitos do autenticador
                <input
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  aria-describedby="mfa-ajuda"
                />
              </label>
              <p id="mfa-ajuda" className="texto-suave">
                O código muda a cada 30 segundos. Ao confirmar, as outras sessões desta conta são encerradas.
              </p>
              {erro && (
                <p className="erro" role="alert">{erro}</p>
              )}
              <div className="acoes-form">
                <button type="button" className="botao-secundario" onClick={() => void cancelarCadastro()} disabled={ocupado}>
                  Cancelar
                </button>
                <button type="submit" className="botao-primario" disabled={ocupado || codigo.length !== 6}>
                  {ocupado ? 'Confirmando…' : 'Confirmar e ativar'}
                </button>
              </div>
            </form>
          </div>
        ) : verificado ? (
          <>
            <p>
              <ShieldCheck size={16} className="icone" aria-hidden="true" /> Ativada —{' '}
              <strong>{verificado.nome}</strong>, desde{' '}
              {new Date(verificado.criadoEm).toLocaleDateString('pt-BR')}. O login pede o código depois da senha.
            </p>
            <p className="texto-suave">
              Trocou de celular? Desative aqui (com o código atual em mãos) e cadastre o novo aparelho. Sem o
              autenticador e sem acesso, só quem administra o projeto consegue liberar a conta.
            </p>
            {erro && (
              <p className="erro" role="alert">{erro}</p>
            )}
            <button type="button" className="botao-secundario" onClick={() => setConfirmarDesativar(verificado)} disabled={ocupado}>
              Desativar verificação em duas etapas
            </button>
          </>
        ) : (
          <>
            <p>Ainda não ativada nesta conta. Leva menos de um minuto e vale para o próximo login.</p>
            {erro && (
              <p className="erro" role="alert">{erro}</p>
            )}
            <button type="button" className="botao-primario" onClick={() => void comecar()} disabled={ocupado}>
              {ocupado ? 'Preparando…' : 'Ativar com aplicativo autenticador'}
            </button>
          </>
        )}
      </section>

      {confirmarDesativar && (
        <ConfirmarModal
          titulo="Desativar a verificação em duas etapas?"
          mensagem="O login volta a pedir só a senha. Você pode ativar de novo quando quiser, cadastrando o autenticador outra vez."
          rotuloConfirmar="Desativar"
          onConfirmar={() => void desativar(confirmarDesativar)}
          onCancelar={() => setConfirmarDesativar(null)}
        />
      )}
    </>
  );
}

// ---- Primeiros passos (onboarding guiado, sem modal) ------------------------

export function PrimeirosPassos({
  passos,
  estado,
  onMudar,
  onIrPara,
}: {
  /** Já filtrados pelo cargo (passosVisiveis): passo sem permissão não aparece. */
  passos: PassoOnboarding[];
  estado: EstadoOnboarding;
  onMudar: (mudanca: Partial<EstadoOnboarding>) => void;
  onIrPara: (tela: string) => void;
}) {
  const feitos = passos.filter((p) => estado.concluidos.includes(p.id)).length;
  if (passos.length === 0 || estado.dispensado || feitos === passos.length) return null;
  const atual = passos.find((p) => !estado.concluidos.includes(p.id))!;

  return (
    <section className="painel primeiros-passos" aria-labelledby="titulo-primeiros-passos">
      <div className="primeiros-passos-topo">
        <h2 id="titulo-primeiros-passos">Primeiros passos</h2>
        <span className="texto-suave">
          {feitos} de {passos.length}
        </span>
        <button
          type="button"
          className="link-acao primeiros-passos-dispensar"
          onClick={() => onMudar({ dispensado: true })}
        >
          <X size={14} className="icone" aria-hidden="true" /> Não mostrar de novo
        </button>
      </div>
      <ol className="primeiros-passos-lista">
        {passos.map((p) => {
          const feito = estado.concluidos.includes(p.id);
          const ehAtual = p.id === atual.id;
          return (
            <li key={p.id} className={feito ? 'feito' : ehAtual ? 'atual' : ''} aria-current={ehAtual ? 'step' : undefined}>
              <span className="primeiros-passos-marca" aria-hidden="true">
                {feito ? <Check size={14} /> : passos.indexOf(p) + 1}
              </span>
              <span className="primeiros-passos-texto">
                <strong>{p.titulo}</strong>
                {ehAtual && <span>{p.texto}</span>}
              </span>
              {ehAtual && (
                <span className="primeiros-passos-acoes">
                  <button
                    type="button"
                    className="botao-secundario botao-pequeno"
                    onClick={() => {
                      onMudar({ concluidos: [...estado.concluidos, p.id] });
                      onIrPara(p.tela);
                    }}
                  >
                    {p.rotuloAcao}
                  </button>
                  <button
                    type="button"
                    className="link-acao"
                    onClick={() => onMudar({ concluidos: [...estado.concluidos, p.id] })}
                  >
                    Já sei, próximo
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ---- Correlação de chamados parecidos ---------------------------------------

export function PainelCorrelacao({
  grupos,
  podeGerenciar,
  onAceitar,
  onRecusar,
  onAbrirChamado,
}: {
  grupos: GrupoCorrelacao[];
  podeGerenciar: boolean;
  onAceitar: (grupo: GrupoCorrelacao) => void;
  onRecusar: (grupo: GrupoCorrelacao) => void;
  onAbrirChamado: (codigo: string) => void;
}) {
  if (grupos.length === 0) return null;
  return (
    <section className="painel correlacao" aria-labelledby="titulo-correlacao">
      <h2 id="titulo-correlacao">Chamados parecidos recentes</h2>
      <p className="texto-suave">
        Agrupamento automático e explicável (palavras em comum, categoria, departamento, equipamento) — sem IA
        externa. Se for a mesma causa, aceite e vira um Problema ligado aos chamados. Se não for, recuse e não
        sugerimos este grupo de novo.
      </p>
      <ul className="correlacao-lista">
        {grupos.map((g) => (
          <li key={g.assinatura} className="correlacao-grupo">
            <p>
              <strong>
                {g.chamados.length} chamados
              </strong>{' '}
              · {g.motivos.join(' · ')}
            </p>
            <ul className="correlacao-chamados">
              {g.chamados.map((c) => (
                <li key={c.id}>
                  <button type="button" className="link-inline" onClick={() => onAbrirChamado(c.codigo)}>
                    {c.codigo} · {c.titulo}
                  </button>{' '}
                  <span className="texto-suave">
                    {c.departamento} ·{' '}
                    {new Date(c.criadoEm).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                  </span>
                </li>
              ))}
            </ul>
            {podeGerenciar && (
              <div className="acoes-form">
                <button type="button" className="botao-secundario botao-pequeno" onClick={() => onRecusar(g)}>
                  Não é a mesma causa
                </button>
                <button type="button" className="botao-primario botao-pequeno" onClick={() => onAceitar(g)}>
                  Criar problema com estes chamados
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---- Retenção LGPD -----------------------------------------------------------

export function PainelRetencao({
  config,
  chamados,
  modo,
  agora,
  onSalvarConfig,
  onAplicar,
}: {
  config: ConfigRetencao;
  chamados: Chamado[];
  modo: Escopo;
  agora: Date;
  onSalvarConfig: (config: ConfigRetencao) => void;
  onAplicar: (alvos: Chamado[], acao: AcaoRetencao) => Promise<void>;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const previa = previaRetencao(chamados, config, agora);
  const rotuloAcao = config.acao === 'arquivar' ? 'arquivar' : 'anonimizar';

  return (
    <section className="painel" aria-labelledby="titulo-retencao">
      <h2 id="titulo-retencao">Retenção de chamados fechados (LGPD)</h2>
      <p>
        Chamado fechado há muito tempo não precisa guardar nome, e-mail e telefone para sempre. Aqui você define o
        prazo e o que acontece — <strong>nada é apagado e nada roda sozinho</strong>: a prévia mostra a lista e só
        aplica com a sua confirmação, registrada na auditoria.
      </p>
      <div className="retencao-config">
        <label className="check">
          <input
            type="checkbox"
            checked={config.ativa}
            onChange={(e) => onSalvarConfig({ ...config, ativa: e.target.checked })}
          />
          Política de retenção ativa
        </label>
        <label>
          Fechado há mais de (meses)
          <input
            type="number"
            min={1}
            max={240}
            value={config.meses}
            disabled={!config.ativa}
            onChange={(e) => {
              const meses = Math.min(240, Math.max(1, Math.floor(Number(e.target.value) || 1)));
              onSalvarConfig({ ...config, meses });
            }}
          />
        </label>
        <label>
          O que fazer
          <select
            value={config.acao}
            disabled={!config.ativa}
            onChange={(e) => onSalvarConfig({ ...config, acao: e.target.value as AcaoRetencao })}
          >
            <option value="anonimizar">Anonimizar quem pediu e mascarar dados pessoais</option>
            <option value="arquivar">Arquivar (marcar e tirar da operação)</option>
          </select>
        </label>
      </div>
      {config.ativa &&
        (previa.length === 0 ? (
          <p className="texto-suave" role="status">
            Prévia: nenhum chamado fechado há mais de {config.meses} {config.meses === 1 ? 'mês' : 'meses'} para{' '}
            {rotuloAcao} agora.
          </p>
        ) : (
          <>
            <p role="status">
              Prévia: <strong>{previa.length}</strong> {previa.length === 1 ? 'chamado fechado' : 'chamados fechados'}{' '}
              há mais de {config.meses} {config.meses === 1 ? 'mês' : 'meses'} entraria{previa.length === 1 ? '' : 'm'}{' '}
              para {rotuloAcao}:
            </p>
            <ul className="retencao-previa">
              {previa.slice(0, 20).map((c) => (
                <li key={c.id}>
                  {c.codigo} · {c.categoria} · fechado em{' '}
                  {new Date(c.resolvidoEm ?? c.atualizadoEm).toLocaleDateString('pt-BR')}
                </li>
              ))}
              {previa.length > 20 && <li>… e mais {previa.length - 20}.</li>}
            </ul>
            <button type="button" className="botao-secundario" onClick={() => setConfirmando(true)} disabled={aplicando}>
              {aplicando ? 'Aplicando…' : `Aplicar em ${previa.length} ${previa.length === 1 ? 'chamado' : 'chamados'}`}
            </button>
          </>
        ))}
      {modo === 'demo' && config.ativa && (
        <p className="texto-suave">
          Na demonstração, os chamados de exemplo são recentes — diminua o prazo para 1 mês para ver a prévia
          funcionando com os fechados antigos.
        </p>
      )}
      {confirmando && (
        <ConfirmarModal
          titulo={`${config.acao === 'arquivar' ? 'Arquivar' : 'Anonimizar'} ${previa.length} ${previa.length === 1 ? 'chamado' : 'chamados'}?`}
          mensagem={
            config.acao === 'arquivar'
              ? 'Eles ganham a marca de arquivados pela retenção e saem da operação. Nada é apagado.'
              : 'Quem pediu vira “Solicitante anonimizado”, e CPF, e-mail e telefone do texto são mascarados. Código, datas e categoria ficam para estatística. Não dá para desfazer.'
          }
          rotuloConfirmar={config.acao === 'arquivar' ? 'Arquivar agora' : 'Anonimizar agora'}
          onConfirmar={() => {
            setConfirmando(false);
            setAplicando(true);
            void onAplicar(previa, config.acao).finally(() => setAplicando(false));
          }}
          onCancelar={() => setConfirmando(false)}
        />
      )}
    </section>
  );
}


/** Casa própria da retenção (Configurações), fora da tela pessoal Meus dados. */
export function TelaRetencao(props: Parameters<typeof PainelRetencao>[0]) {
  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Retenção de dados</h1>
          <p className="texto-suave">O que acontece com chamados fechados há muito tempo.</p>
        </div>
      </header>
      <PainelRetencao {...props} />
    </>
  );
}
