import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Eye, EyeOff, MailCheck } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import {
  confirmarTokenEmail,
  criarConta,
  entrar as entrarSupabase,
  entrarComProvedor,
  recuperarSenha,
  preCarregarContaReal,
  reenviarConfirmacao,
} from '../lib/contaReal';
import {
  VALIDADE_LINK_EMAIL,
  avaliarSenha,
  rotuloConfirmacao,
  textoConfirmacao,
  tituloConfirmacao,
  type RetornoAuth,
  type RotaConfirmar,
  type TipoLinkEmail,
} from '../lib/fluxo-auth';
import { PROVEDORES_SSO, detectarProvedoresSso, type ProvedorSso } from '../lib/sso';
import { chaveSupabase, urlSupabase } from '../lib/supabaseConfig';
import type { Usuario } from '../lib/domain';
import { PERFIS_DEMO, DEPARTAMENTOS } from '../lib/constantes';
import { Avatar, MarcaIcone } from '../componentes';
import { ErroCampo, ResumoErros } from '../formErros';
import { itensDoResumo, propsDeErro, useErrosFormulario } from '../formErrosEstado';
import { ROTA_AJUDA } from '../lib/helpcenter';

/** Uma frase para cada perfil: o suficiente para escolher o lado que quer testar. */
const RESUMO_PERFIL: Record<string, string> = {
  admin: 'Administrador · acesso total',
  atendente: 'Atendente · primeiro atendimento e chat',
  auditor: 'Auditora · somente leitura',
  solicitante: 'Solicitante · vê só os próprios chamados',
};

/** Marca + uma frase e o conteúdo. Sem vitrine: quem volta todo dia vai direto ao login. */
function LayoutLogin({ children }: { children: ReactNode }) {
  return (
    <main className="acesso" id="conteudo">
      <header className="acesso-marca">
        <MarcaIcone />
        <div>
          <strong>HelpDesk Pro</strong>
          <span>Chamados de TI com prazo e histórico num lugar só.</span>
        </div>
      </header>
      {children}
    </main>
  );
}

function PerfisDemo({ onEntrar }: { onEntrar: (u: Usuario) => void }) {
  return (
    <ul className="acesso-perfis">
      {PERFIS_DEMO.map((p) => (
        <li key={p.nome}>
          <button type="button" className="acesso-perfil" onClick={() => onEntrar(p)}>
            <Avatar nome={p.nome} />
            <span className="acesso-perfil-texto">
              <strong>{p.nome}</strong>
              <small>{RESUMO_PERFIL[p.cargo ?? 'solicitante'] ?? RESUMO_PERFIL.solicitante}</small>
            </span>
            <ChevronRight size={16} className="icone acesso-perfil-seta" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export type ModoLogin = 'entrar' | 'criar' | 'recuperar';

const TITULO_MODO: Record<ModoLogin, string> = {
  entrar: 'Entrar',
  criar: 'Criar conta',
  recuperar: 'Esqueci minha senha',
};

/**
 * Conta real, sozinha no topo: e-mail, senha, Entrar. Criar conta e
 * recuperar senha são links discretos que trocam o formulário — sem abas
 * competindo com a ação principal.
 */
function FormularioContaReal({
  retorno,
  emailInicial,
  modoInicial,
}: {
  retorno: RetornoAuth;
  emailInicial: string;
  modoInicial: ModoLogin;
}) {
  const [modo, setModo] = useState<ModoLogin>(modoInicial);
  const [aguardandoConfirmacao, setAguardandoConfirmacao] = useState(false);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [email, setEmail] = useState(emailInicial);
  const [senha, setSenha] = useState('');
  const [nome, setNome] = useState('');
  const [departamento, setDepartamento] = useState('Administrativo');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erroLogin, setErroLogin] = useState(false);
  const campoEmail = useRef<HTMLInputElement>(null);
  // Padrão único de erro (formErros.tsx): erro ligado ao campo + resumo focável.
  // Senha e nome só valem no "criar conta"; no entrar, a senha só precisa existir.
  const regras = useMemo(
    () => ({
      email: (v: string) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? null : 'Informe o e-mail no formato nome@empresa.com.br.'),
      senha: (v: string) =>
        modo === 'criar' ? (v.length < 8 ? 'A senha deve ter pelo menos 8 caracteres.' : null)
        : modo === 'entrar' ? (v ? null : 'Informe a senha.')
        : null,
      nome: (v: string) => (modo === 'criar' && v.trim().length < 3 ? 'Informe seu nome completo.' : null),
    }),
    [modo],
  );
  const { erros, validarTodos, aoMudar, aoSair, limpar: limparErros } = useErrosFormulario(regras);
  const [sinalResumo, setSinalResumo] = useState(0);
  // SSO só com provedor habilitado de verdade no Supabase (8.18.1): o app
  // pergunta ao Auth quais estão ligados e falha fechado — sem resposta,
  // nenhum botão corporativo aparece (antes o clique caía no JSON cru
  // "provider is not enabled" do Supabase). Não bloqueia a tela: o bloco
  // surge abaixo dos links quando a resposta confirma um provedor.
  const [provedoresSso, setProvedoresSso] = useState<ProvedorSso[]>([]);
  useEffect(() => {
    let ativo = true;
    void detectarProvedoresSso({ urlSupabase, chaveSupabase }).then((habilitados) => {
      if (ativo) setProvedoresSso(habilitados);
    });
    return () => {
      ativo = false;
    };
  }, []);

  function trocarModo(novo: ModoLogin) {
    setModo(novo);
    setErro('');
    setAviso('');
    setErroLogin(false);
    limparErros();
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setAviso('');
    setErroLogin(false);
    const problemas = validarTodos({ email, senha, nome });
    if (problemas.email || problemas.senha || problemas.nome) {
      setSinalResumo((n) => n + 1);
      return;
    }
    setCarregando(true);
    try {
      if (modo === 'recuperar') {
        await recuperarSenha(email.trim());
        // Sem enumerar: mesma resposta exista ou não a conta.
        setAviso(
          `Se este e-mail tiver conta, enviamos um link para criar uma nova senha. ` +
            `Ele vale por ${VALIDADE_LINK_EMAIL} e só o link mais novo funciona — confira a caixa de entrada e o spam.`,
        );
      } else if (modo === 'entrar') {
        await entrarSupabase(email.trim(), senha);
      } else {
        const logado = await criarConta({
          email: email.trim(),
          senha,
          nome: nome.trim(),
          departamento,
        });
        if (!logado) {
          setAguardandoConfirmacao(true);
          setSenha('');
        }
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível concluir.');
      // Conta não confirmada não é distinguida de senha errada (não vira
      // oráculo de enumeração) — mas a saída de reenvio fica visível.
      if (modo === 'entrar') setErroLogin(true);
    } finally {
      setCarregando(false);
    }
  }

  async function reenviar() {
    if (!email.includes('@')) {
      setErro('Informe o e-mail da conta no campo acima para reenviar a confirmação.');
      campoEmail.current?.focus();
      return;
    }
    setErro('');
    setCarregando(true);
    try {
      await reenviarConfirmacao(email.trim());
      setAviso(
        aguardandoConfirmacao
          ? `Novo link enviado para ${email.trim()}. Ele vale por ${VALIDADE_LINK_EMAIL} e só o mais novo funciona — confira a caixa de entrada e o spam.`
          : `Se este e-mail tiver uma conta aguardando confirmação, enviamos um novo link. ` +
              `Ele vale por ${VALIDADE_LINK_EMAIL} e só o link mais novo funciona — confira a caixa de entrada e o spam.`,
      );
      setErroLogin(false);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível reenviar.');
    } finally {
      setCarregando(false);
    }
  }

  const [ssoCarregando, setSsoCarregando] = useState<ProvedorSso | null>(null);

  async function entrarSso(provedor: ProvedorSso) {
    if (ssoCarregando) return;
    setErro('');
    setSsoCarregando(provedor);
    try {
      await entrarComProvedor(provedor);
      // Deu certo: o navegador está redirecionando para o provedor.
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível iniciar o login corporativo.');
      setSsoCarregando(null);
      // Se o provedor desligou entre abrir a tela e o clique, o botão sai
      // da tela em vez de continuar convidando para o mesmo erro.
      const habilitados = await detectarProvedoresSso({ urlSupabase, chaveSupabase, forcar: true });
      setProvedoresSso(habilitados);
    }
  }

  if (aguardandoConfirmacao) {
    return (
      <div className="fluxo-email" role="status">
        <MailCheck size={36} className="fluxo-email-icone" aria-hidden="true" />
        <h2>Confirme seu e-mail para entrar</h2>
        <ol className="fluxo-email-passos">
          <li>Abra a caixa de entrada de <strong>{email}</strong> (confira também o spam).</li>
          <li>Toque em <strong>“Confirmar minha conta”</strong> no e-mail do HelpDesk Pro.</li>
          <li>Você entra direto, sem precisar digitar a senha de novo.</li>
        </ol>
        <p className="texto-suave">
          O link vale por {VALIDADE_LINK_EMAIL} e só o mais novo funciona: se pedir outro e-mail,
          use o último que chegar.
        </p>
        {erro && <p className="erro" role="alert">{erro}</p>}
        {aviso && <p className="aviso-ok" role="status">{aviso}</p>}
        <div className="fluxo-email-acoes">
          <button type="button" className="botao-primario" onClick={() => { setAguardandoConfirmacao(false); trocarModo('entrar'); }}>
            Já confirmei — entrar
          </button>
          <button type="button" className="botao-secundario" disabled={carregando} onClick={() => void reenviar()}>
            {carregando ? 'Reenviando…' : 'Não recebi — reenviar e-mail'}
          </button>
        </div>
      </div>
    );
  }

  const forca = avaliarSenha(senha);

  return (
    <>
      <h1 className="acesso-titulo">{TITULO_MODO[modo]}</h1>
      {retorno && modo === 'entrar' && (
        <div className="fluxo-email fluxo-email-alerta" role="alert">
          <h2>{retorno.titulo}</h2>
          <p className="texto-suave">{retorno.texto}</p>
          <div className="fluxo-email-acoes">
            <button type="button" className="botao-secundario" disabled={carregando} onClick={() => void reenviar()}>
              {carregando ? 'Reenviando…' : 'Reenviar e-mail de confirmação'}
            </button>
            <button type="button" className="link-discreto" onClick={() => trocarModo('recuperar')}>
              Criar ou recuperar a senha
            </button>
          </div>
          <p className="texto-suave">Já confirmou o e-mail? É só entrar com e-mail e senha abaixo.</p>
        </div>
      )}
      {/* Pré-carrega o cliente da conta real quando a pessoa começa a usar
          este formulário (tocar/digitar) — não no autofoco: quem só abre
          a página ou vai para a demo não baixa o Supabase. Quem clica em
          Entrar antes do download terminar vê "Aguarde…" até concluir. */}
      <form onSubmit={enviar} className="login-form" noValidate onPointerDownCapture={preCarregarContaReal} onInputCapture={preCarregarContaReal}>
        <ResumoErros
          itens={itensDoResumo(erros, [
            { campo: 'nome', idCampo: 'login-nome' },
            { campo: 'email', idCampo: 'login-email' },
            { campo: 'senha', idCampo: 'login-senha' },
          ])}
          focarSinal={sinalResumo}
        />
        {modo === 'criar' && (
          <label>
            Nome completo
            <input
              maxLength={200}
              value={nome}
              {...propsDeErro('login-nome', erros.nome)}
              onChange={(e) => { setNome(e.target.value); aoMudar('nome', e.target.value); }}
              onBlur={(e) => aoSair('nome', e.target.value)}
              autoComplete="name"
              autoFocus
            />
            <ErroCampo idCampo="login-nome" erro={erros.nome} />
          </label>
        )}
        <label>
          E-mail
          <input
            ref={campoEmail}
            maxLength={254}
            type="email"
            placeholder="voce@empresa.com.br"
            value={email}
            {...propsDeErro('login-email', erros.email)}
            onChange={(e) => { setEmail(e.target.value); aoMudar('email', e.target.value); }}
            onBlur={(e) => aoSair('email', e.target.value)}
            autoComplete="email"
            autoFocus={modo !== 'criar'}
          />
          <ErroCampo idCampo="login-email" erro={erros.email} />
        </label>
        {modo !== 'recuperar' && (
          <label>
            Senha
            <span className="campo-senha">
              <input
                maxLength={128}
                type={mostrarSenha ? 'text' : 'password'}
                value={senha}
                {...propsDeErro('login-senha', erros.senha)}
                onChange={(e) => { setSenha(e.target.value); aoMudar('senha', e.target.value); }}
                onBlur={(e) => aoSair('senha', e.target.value)}
                autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
              />
              <button type="button" className="campo-senha-olho" aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setMostrarSenha((v) => !v)}>
                {mostrarSenha ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
            {modo === 'criar' && (
              <span className="forca-senha" aria-live="polite">
                <span className="forca-senha-trilha"><span className={`forca-senha-barra nivel-${forca.nivel}`} /></span>
                <small className="texto-suave">
                  {senha ? forca.rotulo : 'Mínimo de 8 caracteres.'} Depois do cadastro, confirme o e-mail para entrar.
                </small>
              </span>
            )}
            <ErroCampo idCampo="login-senha" erro={erros.senha} />
          </label>
        )}
        {modo === 'recuperar' && (
          <p className="texto-suave">
            Informe o e-mail da conta e enviamos um link para criar uma nova senha.
            O link vale por {VALIDADE_LINK_EMAIL}.
          </p>
        )}
        {modo === 'criar' && (
          <>
            <label>
              Departamento
              <select value={departamento} onChange={(e) => setDepartamento(e.target.value)}>
                {DEPARTAMENTOS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <p className="texto-suave">
              Conta nova entra como solicitante. Acesso de técnico é liberado pelo
              administrador depois do cadastro — ninguém se promove sozinho.
            </p>
          </>
        )}
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        {erroLogin && (
          <p className="acesso-reenvio">
            Não confirmou o e-mail ainda?{' '}
            <button type="button" className="link-discreto" disabled={carregando} onClick={() => void reenviar()}>
              Reenviar confirmação
            </button>
          </p>
        )}
        {aviso && (
          <p className="aviso-ok aviso-com-icone" role="status">
            <CheckCircle2 size={18} aria-hidden="true" /> {aviso}
          </p>
        )}
        <button type="submit" className="botao-primario" disabled={carregando}>
          {carregando
            ? 'Aguarde…'
            : modo === 'entrar'
              ? 'Entrar'
              : modo === 'criar'
                ? 'Criar conta'
                : 'Enviar link de recuperação'}
        </button>
      </form>

      {modo === 'entrar' ? (
        <>
          <p className="acesso-links">
            <button type="button" className="link-discreto" onClick={() => trocarModo('recuperar')}>
              Esqueci minha senha
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" className="link-discreto" onClick={() => trocarModo('criar')}>
              Criar conta
            </button>
          </p>
          {provedoresSso.length > 0 && (
            <div className="acesso-sso">
              <p className="acesso-apoio">Ou entre com a conta corporativa:</p>
              <div className="login-sso-botoes">
                {PROVEDORES_SSO.filter((p) => provedoresSso.includes(p.id)).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="botao-secundario botao-sso"
                    onClick={() => void entrarSso(p.id)}
                    disabled={ssoCarregando !== null}
                    aria-busy={ssoCarregando === p.id}
                    aria-label={`Entrar com ${p.nome}`}
                  >
                    {ssoCarregando === p.id ? 'Aguarde…' : p.nome}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="acesso-links">
          <button type="button" className="link-discreto" onClick={() => trocarModo('entrar')}>
            Voltar para entrar
          </button>
        </p>
      )}
    </>
  );
}

/**
 * Login: conta real primeiro e sozinha; demonstração recolhida abaixo,
 * atrás de um botão. Ninguém precisa confirmar e-mail para conhecer o
 * sistema, e quem tem conta não disputa atenção com a demo.
 */
export function TelaLogin({
  onEntrarDemo,
  supabaseDisponivel,
  retornoErro = null,
  emailInicial = '',
  modoInicial = 'entrar',
  demoAbertaInicial = false,
}: {
  onEntrarDemo: (u: Usuario) => void;
  supabaseDisponivel: boolean;
  retornoErro?: RetornoAuth;
  emailInicial?: string;
  modoInicial?: ModoLogin;
  /** Vindo da apresentação pelo "só quero conhecer": demo já expandida. */
  demoAbertaInicial?: boolean;
}) {
  const [demoAberta, setDemoAberta] = useState(!supabaseDisponivel || demoAbertaInicial);

  return (
    <LayoutLogin>
      {supabaseDisponivel ? (
        <section className="acesso-cartao" aria-label="Entrar na sua conta">
          <FormularioContaReal retorno={retornoErro} emailInicial={emailInicial} modoInicial={modoInicial} />
        </section>
      ) : (
        <h1 className="acesso-titulo">Entrar</h1>
      )}

      <section className="acesso-demo" aria-label="Demonstração sem cadastro">
        <div className="acesso-divisor" aria-hidden="true">
          <span>{supabaseDisponivel ? 'só quer conhecer?' : 'demonstração'}</span>
        </div>
        <button
          type="button"
          className="botao-secundario acesso-demo-botao"
          aria-expanded={demoAberta}
          onClick={() => setDemoAberta((v) => !v)}
        >
          Só quero conhecer — demonstração sem cadastro
          <ChevronDown size={18} className={`icone acesso-demo-seta${demoAberta ? ' aberta' : ''}`} aria-hidden="true" />
        </button>
        {demoAberta && (
          <div className="acesso-demo-corpo">
            <p className="acesso-apoio">
              Escolha um perfil para testar. É uma demonstração: os dados ficam só neste
              navegador e nada é enviado para o servidor.
            </p>
            <PerfisDemo onEntrar={onEntrarDemo} />
          </div>
        )}
      </section>

      <a className="acesso-ajuda" href={ROTA_AJUDA}>
        Resolver sozinho na central de ajuda, sem login
        <ChevronRight size={16} className="icone" aria-hidden="true" />
      </a>
    </LayoutLogin>
  );
}

/**
 * Tela do link novo dos e-mails (#/confirmar?token_hash=...&type=...).
 * Nada é verificado ao abrir: só o clique no botão conclui, então scanner
 * de e-mail que pré-abre o link não consome a confirmação.
 */
export function TelaConfirmarEmail({
  rota,
  onConfirmado,
  onVoltar,
}: {
  rota: RotaConfirmar | null;
  onConfirmado: (sessao: Session, tipoLink: TipoLinkEmail) => void;
  onVoltar: (modo: ModoLogin, motivo: 'expirado' | 'normal') => void;
}) {
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');

  async function confirmar() {
    if (!rota) return;
    setErro('');
    setCarregando(true);
    try {
      const sessao = await confirmarTokenEmail(rota.tokenHash, rota.tipoLink);
      onConfirmado(sessao, rota.tipoLink);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível concluir pelo link.');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <LayoutLogin>
      <section className="acesso-cartao" aria-label="Confirmar pelo link do e-mail">
        <div className="fluxo-email">
          <MailCheck size={36} className="fluxo-email-icone" aria-hidden="true" />
          <h1 className="acesso-titulo">{rota ? tituloConfirmacao(rota.tipoLink) : 'Este link está incompleto'}</h1>
          {rota ? (
            <>
              <p className="texto-suave">{textoConfirmacao(rota.tipoLink)}</p>
              <p className="texto-suave">
                O link vale por {VALIDADE_LINK_EMAIL}, só funciona uma vez e só o mais novo vale.
              </p>
            </>
          ) : (
            <p className="texto-suave">
              O endereço chegou cortado — provavelmente o e-mail quebrou o link em duas linhas.
              Abra o e-mail de novo e toque no botão, ou peça um link novo na tela de entrada.
            </p>
          )}
          {erro && (
            <div className="fluxo-email fluxo-email-alerta" role="alert">
              <h2>Este link expirou</h2>
              <p className="texto-suave">{erro}</p>
            </div>
          )}
          <div className="fluxo-email-acoes fluxo-email-acoes-coluna">
            {rota && !erro && (
              <button type="button" className="botao-primario" disabled={carregando} onClick={() => void confirmar()}>
                {carregando ? 'Confirmando…' : rotuloConfirmacao(rota.tipoLink)}
              </button>
            )}
            {erro && (
              <>
                <button type="button" className="botao-primario" onClick={() => onVoltar('entrar', 'expirado')}>
                  Reenviar e-mail de confirmação
                </button>
                <button type="button" className="botao-secundario" onClick={() => onVoltar('recuperar', 'expirado')}>
                  Criar ou recuperar a senha
                </button>
              </>
            )}
            <button type="button" className="link-discreto" onClick={() => onVoltar('entrar', 'normal')}>
              Já confirmei — entrar normalmente
            </button>
          </div>
        </div>
      </section>
    </LayoutLogin>
  );
}

/**
 * O link do e-mail é de outra conta que não a sessão aberta neste
 * navegador: nunca troca em silêncio — a pessoa escolhe.
 */
export function TelaTrocaConta({
  emailAtual,
  emailLink,
  carregando,
  erro,
  onContinuarLink,
  onManterAtual,
}: {
  emailAtual: string;
  emailLink: string | null;
  carregando: boolean;
  erro: string;
  onContinuarLink: () => void;
  onManterAtual: () => void;
}) {
  return (
    <LayoutLogin>
      <section className="acesso-cartao" aria-label="Confirmar troca de conta">
        <div className="fluxo-email">
          <MailCheck size={36} className="fluxo-email-icone" aria-hidden="true" />
          <h1 className="acesso-titulo">Continuar com qual conta?</h1>
          <p className="texto-suave">
            Você abriu um link de e-mail{emailLink ? <> da conta <strong>{emailLink}</strong></> : ''},
            mas este navegador já está conectado como <strong>{emailAtual}</strong>.
          </p>
          {erro && <p className="erro" role="alert">{erro}</p>}
          <div className="fluxo-email-acoes fluxo-email-acoes-coluna">
            <button type="button" className="botao-primario" disabled={carregando} onClick={onContinuarLink}>
              {carregando ? 'Aguarde…' : emailLink ? `Continuar como ${emailLink}` : 'Continuar pelo link do e-mail'}
            </button>
            <button type="button" className="botao-secundario" disabled={carregando} onClick={onManterAtual}>
              Manter a conta atual ({emailAtual})
            </button>
          </div>
        </div>
      </section>
    </LayoutLogin>
  );
}
