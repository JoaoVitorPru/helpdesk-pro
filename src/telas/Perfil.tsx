import { useRef, useState } from 'react';
import { Camera, Moon, Sun, Trash2 } from 'lucide-react';
import type { Usuario } from '../lib/domain';
import type { Tema } from '../lib/armazenamento';
import { prepararFotoPerfil, validarNomePerfil, validarTrocaSenha } from '../lib/perfil';
import { Avatar, ConfirmarModal } from '../componentes';

// Perfil e configurações da própria conta (v8.14, pedido do dono):
// foto, nome, e-mail (leitura), senha e tema. Conta real salva de verdade
// (perfis + Storage + Auth); na demonstração, foto/nome ficam só neste
// navegador e senha não existe — rotulado, sem fingir conta.

export interface PerfilProps {
  usuario: Usuario;
  contaReal: boolean;
  tema: Tema;
  onTema: (tema: Tema) => void;
  onSalvarNome: (nome: string) => Promise<void>;
  /** Recebe o JPEG quadrado já preparado (dataURL). */
  onSalvarFoto: (dataUrl: string) => Promise<void>;
  onRemoverFoto: () => Promise<void>;
  onTrocarSenha: (novaSenha: string) => Promise<void>;
  onAviso: (mensagem: string, tipo?: 'info' | 'erro') => void;
  onAbrirSeguranca?: () => void;
}

export function Perfil({
  usuario,
  contaReal,
  tema,
  onTema,
  onSalvarNome,
  onSalvarFoto,
  onRemoverFoto,
  onTrocarSenha,
  onAviso,
  onAbrirSeguranca,
}: PerfilProps) {
  const [nome, setNome] = useState(usuario.nome);
  const [salvandoNome, setSalvandoNome] = useState(false);
  const [erroNome, setErroNome] = useState('');
  const [mexendoFoto, setMexendoFoto] = useState(false);
  const [erroFoto, setErroFoto] = useState('');
  const [confirmarRemover, setConfirmarRemover] = useState(false);
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [trocandoSenha, setTrocandoSenha] = useState(false);
  const [erroSenha, setErroSenha] = useState('');
  const entradaFoto = useRef<HTMLInputElement>(null);

  const nomeMudou = nome.trim() !== usuario.nome;

  async function salvarNome(e: React.FormEvent) {
    e.preventDefault();
    setErroNome('');
    let valido: string;
    try {
      valido = validarNomePerfil(nome);
    } catch (err) {
      setErroNome(err instanceof Error ? err.message : 'Confira o nome.');
      return;
    }
    setSalvandoNome(true);
    try {
      await onSalvarNome(valido);
      setNome(valido);
      onAviso('Nome atualizado.');
    } catch (err) {
      setErroNome(err instanceof Error ? err.message : 'Não foi possível salvar o nome.');
    } finally {
      setSalvandoNome(false);
    }
  }

  async function escolherFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    setErroFoto('');
    setMexendoFoto(true);
    try {
      const dataUrl = await prepararFotoPerfil(arquivo);
      await onSalvarFoto(dataUrl);
      onAviso('Foto de perfil atualizada.');
    } catch (err) {
      setErroFoto(err instanceof Error ? err.message : 'Não foi possível usar essa foto.');
    } finally {
      setMexendoFoto(false);
      if (entradaFoto.current) entradaFoto.current.value = '';
    }
  }

  async function removerFoto() {
    setConfirmarRemover(false);
    setErroFoto('');
    setMexendoFoto(true);
    try {
      await onRemoverFoto();
      onAviso('Foto removida. Suas iniciais voltam a aparecer.');
    } catch (err) {
      setErroFoto(err instanceof Error ? err.message : 'Não foi possível remover a foto.');
    } finally {
      setMexendoFoto(false);
    }
  }

  async function trocarSenha(e: React.FormEvent) {
    e.preventDefault();
    setErroSenha('');
    try {
      validarTrocaSenha(novaSenha, confirmacao);
    } catch (err) {
      setErroSenha(err instanceof Error ? err.message : 'Confira a senha nova.');
      return;
    }
    setTrocandoSenha(true);
    try {
      await onTrocarSenha(novaSenha);
      setNovaSenha('');
      setConfirmacao('');
      onAviso('Senha trocada. Use a senha nova na próxima vez que entrar.');
    } catch (err) {
      setErroSenha(err instanceof Error ? err.message : 'Não foi possível trocar a senha.');
    } finally {
      setTrocandoSenha(false);
    }
  }

  return (
    <div className="perfil">
      <header className="cabecalho">
        <div>
          <h1>Meu perfil</h1>
          <p className="texto-suave">
            {usuario.nome}
            {usuario.departamento ? ` · ${usuario.departamento}` : ''} ·{' '}
            {contaReal ? 'conta real' : 'demonstração'}
          </p>
        </div>
      </header>

      {!contaReal && (
        <p className="aviso-simulacao">
          Demonstração: foto e nome ficam salvos só neste navegador, sem conta de verdade. Na conta real, eles
          salvam no servidor e aparecem para a equipe.
        </p>
      )}

      <section className="painel perfil-foto" aria-labelledby="perfil-foto-titulo">
        <h2 id="perfil-foto-titulo" className="visualmente-oculto">
          Foto de perfil
        </h2>
        <Avatar nome={usuario.nome} tamanho="xg" fotoUrl={usuario.fotoUrl} rotulo />
        <div className="perfil-foto-acoes">
          <div className="perfil-foto-botoes">
            <button
              type="button"
              className="botao-secundario"
              disabled={mexendoFoto}
              onClick={() => entradaFoto.current?.click()}
            >
              <Camera size={16} className="icone" aria-hidden="true" />
              {mexendoFoto ? 'Enviando…' : usuario.fotoUrl ? 'Trocar foto' : 'Adicionar foto'}
            </button>
            {usuario.fotoUrl && (
              <button
                type="button"
                className="botao-secundario"
                disabled={mexendoFoto}
                onClick={() => setConfirmarRemover(true)}
              >
                <Trash2 size={16} className="icone" aria-hidden="true" />
                Remover
              </button>
            )}
          </div>
          <p className="texto-suave perfil-foto-ajuda">
            Escolha uma foto de até 8 MB. Ela é recortada em quadrado antes de salvar.
          </p>
          {erroFoto && (
            <p className="erro" role="alert">
              {erroFoto}
            </p>
          )}
          <input
            ref={entradaFoto}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="visualmente-oculto"
            aria-label="Escolher foto de perfil"
            onChange={(e) => void escolherFoto(e.target.files?.[0])}
          />
        </div>
      </section>

      <section className="painel" aria-labelledby="perfil-dados-titulo">
        <h2 id="perfil-dados-titulo">Seus dados</h2>
        <form className="perfil-form" onSubmit={salvarNome}>
          <label>
            Seu nome
            <input
              value={nome}
              maxLength={120}
              autoComplete="name"
              onChange={(e) => setNome(e.target.value)}
              aria-describedby={erroNome ? 'perfil-erro-nome' : undefined}
              aria-invalid={erroNome ? true : undefined}
            />
          </label>
          <p className="texto-suave perfil-ajuda">
            É o nome que aparece na saudação, nos seus chamados e nas suas respostas.
          </p>
          {erroNome && (
            <p className="erro" id="perfil-erro-nome" role="alert">
              {erroNome}
            </p>
          )}
          <div className="acoes-form">
            <button type="submit" className="botao-primario" disabled={!nomeMudou || salvandoNome}>
              {salvandoNome ? 'Salvando…' : 'Salvar nome'}
            </button>
          </div>
        </form>

        <div className="perfil-email">
          <span className="perfil-rotulo">E-mail</span>
          {contaReal ? (
            <>
              <span className="perfil-email-valor">{usuario.email ?? '—'}</span>
              <p className="texto-suave perfil-ajuda">
                Este e-mail é o que você usa para entrar e não muda por aqui. Para trocar, fale com a equipe de suporte.
              </p>
            </>
          ) : (
            <span className="texto-suave">Sem e-mail na demonstração.</span>
          )}
        </div>
      </section>

      <section className="painel" aria-labelledby="perfil-senha-titulo">
        <h2 id="perfil-senha-titulo">Senha</h2>
        {contaReal ? (
          <form className="perfil-form" onSubmit={trocarSenha}>
            <label>
              Senha nova
              <input
                type="password"
                value={novaSenha}
                autoComplete="new-password"
                onChange={(e) => setNovaSenha(e.target.value)}
              />
            </label>
            <label>
              Repita a senha nova
              <input
                type="password"
                value={confirmacao}
                autoComplete="new-password"
                onChange={(e) => setConfirmacao(e.target.value)}
                aria-describedby={erroSenha ? 'perfil-erro-senha' : undefined}
                aria-invalid={erroSenha ? true : undefined}
              />
            </label>
            <p className="texto-suave perfil-ajuda">Use pelo menos 8 letras ou números. A senha nova vale na próxima vez que você entrar.</p>
            {erroSenha && (
              <p className="erro" id="perfil-erro-senha" role="alert">
                {erroSenha}
              </p>
            )}
            <div className="acoes-form">
              <button
                type="submit"
                className="botao-secundario"
                disabled={trocandoSenha || !novaSenha || !confirmacao}
              >
                {trocandoSenha ? 'Trocando…' : 'Trocar senha'}
              </button>
            </div>
          </form>
        ) : (
          <p className="texto-suave">
            Na demonstração não existe senha. Na sua conta, a troca é feita aqui.
          </p>
        )}
      </section>

      {onAbrirSeguranca && (
        <p className="texto-suave">
          Quer uma proteção a mais ao entrar?{' '}
          <button type="button" className="link-acao" onClick={onAbrirSeguranca}>Verificação em duas etapas → Segurança da conta</button>
        </p>
      )}

      <section className="painel" aria-labelledby="perfil-tema-titulo">
        <h2 id="perfil-tema-titulo">Aparência</h2>
        <div className="perfil-tema" role="group" aria-label="Tema">
          <button
            type="button"
            className={tema === 'claro' ? 'ativo' : ''}
            aria-pressed={tema === 'claro'}
            onClick={() => onTema('claro')}
          >
            <Sun size={16} className="icone" aria-hidden="true" />
            Claro
          </button>
          <button
            type="button"
            className={tema === 'escuro' ? 'ativo' : ''}
            aria-pressed={tema === 'escuro'}
            onClick={() => onTema('escuro')}
          >
            <Moon size={16} className="icone" aria-hidden="true" />
            Escuro
          </button>
        </div>
        <p className="texto-suave perfil-ajuda">O tema fica guardado neste aparelho.</p>
      </section>

      {confirmarRemover && (
        <ConfirmarModal
          titulo="Remover a foto de perfil?"
          mensagem="Suas iniciais voltam a aparecer no lugar da foto. Você pode adicionar outra quando quiser."
          rotuloConfirmar="Remover foto"
          onConfirmar={() => void removerFoto()}
          onCancelar={() => setConfirmarRemover(false)}
        />
      )}
    </div>
  );
}

export default Perfil;
