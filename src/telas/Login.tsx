import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, BookOpen, ChevronRight, Kanban, LogIn, Timer } from 'lucide-react';
import { criarConta, entrar as entrarSupabase } from '../lib/auth';
import type { Usuario } from '../lib/domain';
import { PERFIS_DEMO, DEPARTAMENTOS } from '../lib/constantes';
import { repositorio } from '../lib/repositorio';
import { numerosVitrine, type NumerosVitrine } from '../lib/vitrine';
import { chamadosSeed } from '../lib/seed';
import { Avatar, MarcaIcone } from '../componentes';
import { useContagem } from '../hooks';

function Numero({ valor, formatar }: { valor: number; formatar: (n: number) => string }) {
  return <>{formatar(useContagem(valor, 900))}</>;
}

const RECURSOS = [
  { icone: Timer, titulo: 'SLA ao vivo', texto: 'Prazos por prioridade, alertas de risco e vencimento.' },
  { icone: Kanban, titulo: 'Fila e quadro', texto: 'Assuma, avance e arraste chamados entre status.' },
  { icone: BookOpen, titulo: 'Base de conhecimento', texto: 'Sugestões de solução antes de abrir o chamado.' },
];

/** Layout em duas colunas: proposta de valor + números à esquerda, formulário à direita. */
function LayoutLogin({ numeros, children }: { numeros: NumerosVitrine | null; children: ReactNode }) {
  return (
    <div className="login-fundo">
      <aside className="login-vitrine">
        <div className="marca marca-vitrine">
          <MarcaIcone />
          <div>
            <strong>HelpDesk Pro</strong>
            <span>Central de suporte de TI</span>
          </div>
        </div>
        <div className="vitrine-texto">
          <h2>Suporte de TI com prazo, contexto e histórico em um só lugar.</h2>
          <p>
            Abra, acompanhe e resolva chamados com SLA visível para todo mundo — do pedido ao fechamento,
            sem planilha paralela.
          </p>
        </div>
        <ul className="vitrine-recursos">
          {RECURSOS.map(({ icone: Ic, titulo, texto }) => (
            <li key={titulo}>
              <span className="vitrine-recurso-icone">
                <Ic size={18} />
              </span>
              <span>
                <strong>{titulo}</strong>
                <small>{texto}</small>
              </span>
            </li>
          ))}
        </ul>
        {numeros && (
          <dl className="vitrine-numeros" aria-label="Números da demonstração">
            <div>
              <dt>Chamados resolvidos</dt>
              <dd>
                <Numero valor={numeros.resolvidos} formatar={(n) => String(Math.round(n))} />
              </dd>
            </div>
            <div>
              <dt>SLA cumprido</dt>
              <dd>
                {numeros.slaCumprido === null ? '—' : <Numero valor={numeros.slaCumprido} formatar={(n) => `${Math.round(n)}%`} />}
              </dd>
            </div>
            <div>
              <dt>Satisfação média</dt>
              <dd>
                {numeros.satisfacao === null ? (
                  '—'
                ) : (
                  <Numero valor={numeros.satisfacao} formatar={(n) => `${n.toFixed(1).replace('.', ',')}/5`} />
                )}
              </dd>
            </div>
          </dl>
        )}
      </aside>
      <main className="login-lado-form">
        <div className="login-caixa">{children}</div>
      </main>
    </div>
  );
}

export function TelaLoginDemo({ onEntrar }: { onEntrar: (u: Usuario) => void }) {
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');
  // Números do que está salvo neste navegador (ou do seed, na primeira visita).
  const [numeros, setNumeros] = useState<NumerosVitrine>(() => numerosVitrine(chamadosSeed()));
  useEffect(() => {
    let ativo = true;
    repositorio
      .listarChamados()
      .then((lista) => ativo && setNumeros(numerosVitrine(lista)))
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, []);

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!email.includes('@')) {
      setErro('Informe um e-mail válido para continuar.');
      return;
    }
    const nome = email
      .split('@')[0]
      .split(/[._-]/)
      .filter(Boolean)
      .map((p) => p[0].toUpperCase() + p.slice(1))
      .join(' ');
    onEntrar({ nome: nome || 'Usuário', papel: 'solicitante' });
  }

  return (
    <LayoutLogin numeros={numeros}>
        <h1>Acesse a central de chamados</h1>
        <p className="texto-suave">
          Ambiente de demonstração: entre com um perfil de exemplo ou qualquer e-mail para testar
          abertura, atendimento e SLA de chamados.
        </p>
        <div className="perfis-demo">
          {PERFIS_DEMO.map((p) => (
            <button key={p.nome} className="perfil-demo" onClick={() => onEntrar(p)}>
              <Avatar nome={p.nome} tamanho="g" />
              <span className="perfil-demo-texto">
                <strong>{p.nome}</strong>
                <small>{p.papel === 'tecnico' ? 'Técnico de suporte · vê a fila toda' : 'Solicitante · Financeiro'}</small>
              </span>
              <ChevronRight size={18} className="icone perfil-demo-seta" />
            </button>
          ))}
        </div>
        <form onSubmit={enviar} className="login-form">
          <label>
            Ou entre com seu e-mail
            <input
              type="email"
              placeholder="voce@empresa.com.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {erro && <p className="erro">{erro}</p>}
          <button type="submit" className="botao-primario">
            Entrar
            <ArrowRight size={16} className="icone" />
          </button>
        </form>
        <p className="selo-modo-login">Modo demonstração · dados salvos apenas neste navegador</p>
    </LayoutLogin>
  );
}

/** Login real (e-mail/senha) com criação de conta — usado só quando o Supabase está configurado. */
export function TelaLoginSupabase() {
  const [modo, setModo] = useState<'entrar' | 'criar'>('entrar');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [nome, setNome] = useState('');
  const [papel, setPapel] = useState<'solicitante' | 'tecnico'>('solicitante');
  const [departamento, setDepartamento] = useState('Administrativo');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setAviso('');
    if (!email.includes('@')) return setErro('Informe um e-mail válido.');
    if (senha.length < 6) return setErro('A senha deve ter pelo menos 6 caracteres.');
    if (modo === 'criar' && nome.trim().length < 3) return setErro('Informe seu nome completo.');
    setCarregando(true);
    try {
      if (modo === 'entrar') {
        await entrarSupabase(email.trim(), senha);
      } else {
        const logado = await criarConta({
          email: email.trim(),
          senha,
          nome: nome.trim(),
          papel,
          departamento,
        });
        if (!logado) {
          setAviso('Conta criada! Confirme seu e-mail pelo link que enviamos e depois faça login.');
          setModo('entrar');
        }
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível concluir.');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <LayoutLogin numeros={null}>
        <h1>{modo === 'entrar' ? 'Acesse a central de chamados' : 'Crie sua conta'}</h1>
        <div className="abas-login" role="tablist" aria-label="Entrar ou criar conta">
          <button role="tab" aria-selected={modo === 'entrar'} className={modo === 'entrar' ? 'ativo' : ''} onClick={() => setModo('entrar')}>
            Entrar
          </button>
          <button role="tab" aria-selected={modo === 'criar'} className={modo === 'criar' ? 'ativo' : ''} onClick={() => setModo('criar')}>
            Criar conta
          </button>
        </div>
        <form onSubmit={enviar} className="login-form">
          {modo === 'criar' && (
            <label>
              Nome completo
              <input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" />
            </label>
          )}
          <label>
            E-mail
            <input type="email" placeholder="voce@empresa.com.br" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </label>
          <label>
            Senha
            <input
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
            />
          </label>
          {modo === 'criar' && (
            <div className="grade-form grade-form-2">
              <label>
                Papel
                <select value={papel} onChange={(e) => setPapel(e.target.value as 'solicitante' | 'tecnico')}>
                  <option value="solicitante">Solicitante</option>
                  <option value="tecnico">Técnico de suporte</option>
                </select>
              </label>
              <label>
                Departamento
                <select value={departamento} onChange={(e) => setDepartamento(e.target.value)}>
                  {DEPARTAMENTOS.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {erro && (
            <p className="erro" role="alert">
              {erro}
            </p>
          )}
          {aviso && <p className="aviso-ok">{aviso}</p>}
          <button type="submit" className="botao-primario" disabled={carregando}>
            <LogIn size={16} className="icone" />
            {carregando ? 'Aguarde…' : modo === 'entrar' ? 'Entrar' : 'Criar conta'}
          </button>
        </form>
        <p className="selo-modo-login">Conectado ao Supabase</p>
    </LayoutLogin>
  );
}
