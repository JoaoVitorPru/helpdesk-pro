import { useState, type ReactNode } from 'react';
import { CheckCircle2, ChevronRight, Eye, EyeOff, MailCheck } from 'lucide-react';
import { criarConta, entrar as entrarSupabase, entrarComProvedor, recuperarSenha, reenviarConfirmacao } from '../lib/auth';
import { lerRetornoAuth } from '../lib/fluxo-auth';
import { PROVEDORES_SSO, type ProvedorSso } from '../lib/sso';
import type { Usuario } from '../lib/domain';
import { PERFIS_DEMO, DEPARTAMENTOS } from '../lib/constantes';
import { Avatar, MarcaIcone } from '../componentes';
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

function FormularioContaReal() {
  const retorno = lerRetornoAuth(window.location.hash);
  const [modo, setModo] = useState<'entrar' | 'criar' | 'recuperar' | 'confirmar'>(
    retorno?.acao === 'recuperar-senha' ? 'recuperar' : 'entrar',
  );
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [nome, setNome] = useState('');
  const [departamento, setDepartamento] = useState('Administrativo');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setAviso('');
    if (!email.includes('@')) return setErro('Informe um e-mail válido.');
    if (modo === 'criar' && senha.length < 8) return setErro('A senha deve ter pelo menos 8 caracteres.');
    if (modo === 'criar' && nome.trim().length < 3) return setErro('Informe seu nome completo.');
    setCarregando(true);
    try {
      if (modo === 'recuperar') {
        await recuperarSenha(email.trim());
        // Sem enumerar: mesma resposta exista ou não a conta.
        setAviso('Se este e-mail tiver conta, enviamos um link para redefinir a senha. Ele vale por 1 hora — confira a caixa de entrada e o spam.');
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
          setModo('confirmar');
          setSenha('');
        }
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível concluir.');
    } finally {
      setCarregando(false);
    }
  }

  async function reenviar() {
    if (!email.includes('@')) return setErro('Informe o e-mail da conta para reenviar a confirmação.');
    setErro('');
    setCarregando(true);
    try {
      await reenviarConfirmacao(email.trim());
      setAviso('Novo link enviado. Confira a caixa de entrada e o spam — o link anterior deixou de valer.');
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível reenviar.');
    } finally {
      setCarregando(false);
    }
  }

  if (modo === 'confirmar') {
    return (
      <div className="fluxo-email" role="status">
        <MailCheck size={36} className="fluxo-email-icone" aria-hidden="true" />
        <h3>Confirme seu e-mail para entrar</h3>
        <ol className="fluxo-email-passos">
          <li>Abra a caixa de entrada de <strong>{email}</strong> (confira também o spam).</li>
          <li>Toque em <strong>“Confirmar minha conta”</strong> no e-mail do HelpDesk Pro.</li>
          <li>Volte aqui e entre com seu e-mail e senha.</li>
        </ol>
        <p className="texto-suave">O link vale por 24 horas. Enquanto isso, a demonstração sem cadastro já funciona.</p>
        {erro && <p className="erro" role="alert">{erro}</p>}
        {aviso && <p className="aviso-ok" role="status">{aviso}</p>}
        <div className="fluxo-email-acoes">
          <button type="button" className="botao-secundario" disabled={carregando} onClick={() => void reenviar()}>
            {carregando ? 'Reenviando…' : 'Não recebi — reenviar e-mail'}
          </button>
          <button type="button" className="botao-primario" onClick={() => { setModo('entrar'); setAviso(''); }}>
            Já confirmei — entrar
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {retorno && (
        <div className="fluxo-email fluxo-email-alerta" role="alert">
          <h3>{retorno.titulo}</h3>
          <p className="texto-suave">{retorno.texto}</p>
          {retorno.acao === 'reenviar-confirmacao' && (
            <button type="button" className="botao-secundario" disabled={carregando} onClick={() => void reenviar()}>
              {carregando ? 'Reenviando…' : 'Reenviar e-mail de confirmação'}
            </button>
          )}
        </div>
      )}
      <div className="abas-login" role="group" aria-label="Entrar ou criar conta real">
        <button
          aria-pressed={modo === 'entrar'}
          className={modo === 'entrar' ? 'ativo' : ''}
          onClick={() => setModo('entrar')}
          type="button"
        >
          Entrar
        </button>
        <button
          aria-pressed={modo === 'criar'}
          className={modo === 'criar' ? 'ativo' : ''}
          onClick={() => setModo('criar')}
          type="button"
        >
          Criar conta
        </button>
      </div>
      <form onSubmit={enviar} className="login-form">
        {modo === 'criar' && (
          <label>
            Nome completo
            <input maxLength={200} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" />
          </label>
        )}
        <label>
          E-mail
          <input maxLength={254}
            type="email"
            placeholder="voce@empresa.com.br"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </label>
        {modo !== 'recuperar' && (
          <label>
            Senha
            <span className="campo-senha">
              <input maxLength={128}
                type={mostrarSenha ? 'text' : 'password'}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
              />
              <button type="button" className="campo-senha-olho" aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setMostrarSenha((v) => !v)}>
                {mostrarSenha ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
            {modo === 'criar' && <small className="texto-suave">Mínimo de 8 caracteres. Depois do cadastro, é preciso confirmar o e-mail antes do primeiro acesso.</small>}
          </label>
        )}
        {modo === 'entrar' && (
          <button type="button" className="link-sair" onClick={() => { setModo('recuperar'); setErro(''); setAviso(''); }}>
            Esqueci minha senha
          </button>
        )}
        {modo === 'recuperar' && (
          <p className="texto-suave">Informe o e-mail da conta e enviamos um link para criar uma nova senha.</p>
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
        {aviso && (
          <p className="aviso-ok aviso-com-icone" role="status">
            <CheckCircle2 size={18} aria-hidden="true" /> {aviso}
          </p>
        )}
        <button type="submit" className="botao-primario" disabled={carregando}>
          {carregando ? 'Aguarde…' : modo === 'entrar' ? 'Entrar com conta real' : modo === 'criar' ? 'Criar conta real' : 'Enviar link de recuperação'}
        </button>
      </form>
    </>
  );
}

/**
 * Login da publicação pública: demonstração local sem cadastro e, quando o
 * Supabase está configurado, conta real. Ninguém precisa confirmar e-mail
 * para conhecer o sistema.
 */
export function TelaLogin({
  onEntrarDemo,
  supabaseDisponivel,
}: {
  onEntrarDemo: (u: Usuario) => void;
  supabaseDisponivel: boolean;
}) {
  const [emailDemo, setEmailDemo] = useState('');
  const [avisoSso, setAvisoSso] = useState('');
  const [erroSso, setErroSso] = useState('');

  async function entrarSso(provedor: ProvedorSso, simulado: boolean) {
    setErroSso('');
    if (simulado) {
      const nome = provedor === 'google' ? 'Google Workspace' : 'Microsoft 365';
      setAvisoSso(
        `Login com ${nome} simulado: na demonstração nenhum provedor é chamado. ` +
          'Na conta real, este botão redireciona para o provedor via Supabase Auth ' +
          '(precisa habilitar o provedor no painel — passo a passo no README). ' +
          'Para testar agora, entre com um perfil acima.',
      );
      return;
    }
    try {
      await entrarComProvedor(provedor);
    } catch (err) {
      setErroSso(err instanceof Error ? err.message : 'Não foi possível iniciar o login corporativo.');
    }
  }

  function botoesSso(simulado: boolean) {
    return (
      <div className="login-sso">
        <div className="login-sso-botoes">
          {PROVEDORES_SSO.map((p) => (
            <button
              key={p.id}
              type="button"
              className="botao-secundario botao-sso"
              onClick={() => void entrarSso(p.id, simulado)}
              aria-label={`Entrar com ${p.nome}${simulado ? ' (simulação)' : ''}`}
            >
              {p.nome}
              {simulado && <span className="selo-simulado">simulado</span>}
            </button>
          ))}
        </div>
        {simulado && avisoSso && (
          <p className="aviso-ok sso-aviso" role="status">
            {avisoSso}
          </p>
        )}
        {!simulado && erroSso && (
          <p className="erro" role="alert">
            {erroSso}
          </p>
        )}
      </div>
    );
  }
  const [erroDemo, setErroDemo] = useState('');

  function enviarDemo(e: React.FormEvent) {
    e.preventDefault();
    if (!emailDemo.includes('@')) {
      setErroDemo('Informe um e-mail válido para continuar na demonstração.');
      return;
    }
    const nome = emailDemo
      .split('@')[0]
      .split(/[._-]/)
      .filter(Boolean)
      .map((parte) => parte[0].toUpperCase() + parte.slice(1))
      .join(' ');
    onEntrarDemo({ nome: nome || 'Usuário', papel: 'solicitante', empresaId: 'emp-vetor' });
  }

  return (
    <LayoutLogin>
      <h1 className="acesso-titulo">Entrar</h1>
      <div className={`acesso-caminhos${supabaseDisponivel ? '' : ' acesso-caminhos-um'}`}>
        <section className="acesso-caminho" aria-labelledby="login-demo-titulo">
          <div className="acesso-caminho-topo">
            <h2 id="login-demo-titulo">Testar sem cadastro</h2>
            <span className="selo-simulado">Demo</span>
          </div>
          <p className="acesso-apoio">Escolha um perfil. Os dados ficam só neste navegador.</p>
          <PerfisDemo onEntrar={onEntrarDemo} />
          <details className="acesso-mais">
            <summary>Usar meu e-mail na demonstração</summary>
            <form onSubmit={enviarDemo} className="acesso-form-demo">
              <label>
                E-mail (entra como solicitante)
                <input maxLength={254}
                  type="email"
                  placeholder="voce@empresa.com.br"
                  value={emailDemo}
                  onChange={(e) => setEmailDemo(e.target.value)}
                />
              </label>
              {erroDemo && <p className="erro">{erroDemo}</p>}
              <button type="submit" className="botao-secundario">
                Entrar na demonstração
              </button>
            </form>
          </details>
          <div className="acesso-sso">
            <p className="acesso-apoio">Login corporativo (na demonstração é simulado):</p>
            {botoesSso(true)}
          </div>
        </section>

        {supabaseDisponivel && (
          <section className="acesso-caminho acesso-caminho-real" aria-labelledby="login-real-titulo">
            <div className="acesso-caminho-topo">
              <h2 id="login-real-titulo">Conta real</h2>
            </div>
            <p className="acesso-apoio">Chamados salvos no banco, com atualização em tempo real.</p>
            <FormularioContaReal />
            <div className="acesso-sso">
              <p className="acesso-apoio">Ou com a conta corporativa (SSO):</p>
              {botoesSso(false)}
            </div>
            <p className="selo-modo-login">Backend conectado · dados reais ficam no Supabase</p>
          </section>
        )}
      </div>

      <a className="acesso-ajuda" href={ROTA_AJUDA}>
        Resolver sozinho na central de ajuda, sem login
        <ChevronRight size={16} className="icone" aria-hidden="true" />
      </a>
    </LayoutLogin>
  );
}
