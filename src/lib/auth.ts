import type { Session } from '@supabase/supabase-js';
import type { CargoId, Usuario } from './domain';
import { dominioPermitido } from './sso';
import { comTimeout, supabase } from './supabase';
import type { RetornoImplicit, TipoLinkEmail } from './fluxo-auth';
import { consultarProvedoresSso, montarOpcoesOAuth, traduzirErroSso, type ProvedorSso } from './sso';
import { chaveSupabase, urlSupabase } from './supabaseConfig';
import { BUCKET_AVATARES, caminhoAvatar } from './perfil';
import { avisarTeto, emLotes, paginarAteOFim, textoTetoPessoas } from './integridade';

function cliente() {
  if (!supabase) throw new Error('Supabase não configurado.');
  return supabase;
}

function traduzirErroAuth(mensagem: string): string {
  const m = mensagem.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (m.includes('email not confirmed'))
    // Mesma mensagem de credencial inválida: distinguir era oráculo de
    // enumeração (conta não confirmada existe naquele e-mail). A orientação
    // de confirmação fica no fluxo de cadastro/recuperação.
    return 'E-mail ou senha incorretos.';
  if (m.includes('user already registered') || m.includes('already been registered'))
    // Sem enumerar: não confirma se o e-mail já tem conta.
    return 'Não foi possível criar a conta com este e-mail. Se você já tiver conta, entre normalmente ou recupere a senha.';
  if (m.includes('password should be at least'))
    return 'A senha deve ter pelo menos 8 caracteres.';
  if (m.includes('rate limit') || m.includes('too many requests'))
    return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos ou use a demonstração sem cadastro.';
  if (m.includes('reauthentication') || m.includes('reauth'))
    return 'Por segurança, entre novamente e tente trocar a senha logo em seguida.';
  if (m.includes('should be different from the old') || m.includes('same as the old'))
    return 'A senha nova precisa ser diferente da atual.';
  // Fallback genérico: mensagem crua do servidor (inglês, detalhe interno)
  // não vai para a tela.
  return 'Não foi possível concluir. Confira a conexão e tente de novo.';
}

/** Destino pós-auth sem query/hash herdados (code velho não recicla). */
function destinoAuth(): string {
  return window.location.origin + window.location.pathname;
}

/** Monta o Usuario a partir da sessão, preferindo a linha de `perfis`. */

/** Domínios corporativos permitidos (VITE_DOMINIOS_PERMITIDOS, separados por vírgula). Vazio = qualquer um. */
export function dominiosPermitidos(): string[] {
  const bruto = (import.meta.env.VITE_DOMINIOS_PERMITIDOS as string | undefined) ?? '';
  return bruto.split(',').map((d) => d.trim()).filter(Boolean);
}

function conferirDominio(email: string): void {
  // Orientação no navegador; a imposição de verdade é no servidor (hook/RLS).
  if (!dominioPermitido(email, dominiosPermitidos()))
    throw new Error('Este e-mail não é do domínio corporativo permitido. Use o e-mail da empresa.');
}

export async function usuarioDaSessao(sessao: Session): Promise<Usuario> {
  // avatar_caminho existe a partir da v19; cargo/empresa_id, da v6/v7.
  // Sem as colunas, cai em degraus até o básico — banco antigo não trava o login.
  type LinhaPerfil = {
    nome: string;
    papel: string;
    departamento: string | null;
    cargo: string | null;
    empresa_id: string | null;
    avatar_caminho: string | null;
  };
  const ler = (colunas: string) =>
    comTimeout(
      (signal) =>
        cliente().from('perfis').select(colunas).eq('id', sessao.user.id).abortSignal(signal).maybeSingle(),
      15_000,
      'Não foi possível carregar seu perfil',
    );
  let data: LinhaPerfil | null = null;
  const completo = await ler('nome, papel, departamento, cargo, empresa_id, avatar_caminho');
  if (!completo.error) data = completo.data as LinhaPerfil | null;
  if (!data) {
    const semFoto = await ler('nome, papel, departamento, cargo, empresa_id');
    if (!semFoto.error && semFoto.data)
      data = { ...(semFoto.data as unknown as Omit<LinhaPerfil, 'avatar_caminho'>), avatar_caminho: null };
  }
  if (!data) {
    const basico = await ler('nome, papel, departamento');
    if (basico.data)
      data = {
        ...(basico.data as unknown as Pick<LinhaPerfil, 'nome' | 'papel' | 'departamento'>),
        cargo: null,
        empresa_id: null,
        avatar_caminho: null,
      };
  }
  const fotoUrl = data?.avatar_caminho ? await assinarFoto(data.avatar_caminho) : undefined;
  // Conta desativada: a coluna perfis.ativo não é legível pelo cliente;
  // quem responde é a RPC conta_ativa() (security definer, só a própria).
  // Sem a RPC (banco antigo), assume ativa — o RLS continua mandando.
  let ativo = true;
  try {
    const { data: ativa, error: erroAtiva } = await comTimeout(
      (signal) => cliente().rpc('conta_ativa').abortSignal(signal),
      10_000,
      'Não foi possível verificar a conta',
    );
    if (!erroAtiva && ativa === false) ativo = false;
  } catch { /* mantém ativa; RLS é a barreira de verdade */ }
  const meta = (sessao.user.user_metadata ?? {}) as Record<string, string | undefined>;
  const cargo = data?.cargo ? (data.cargo as CargoId) : undefined; // inválido é preservado p/ falhar fechado (auditor)
  return {
    id: sessao.user.id,
    nome: data?.nome ?? meta.nome ?? sessao.user.email?.split('@')[0] ?? 'Usuário',
    // Papel e cargo vêm SÓ da tabela perfis (controlada pelo servidor).
    // Metadado do cadastro é editável pelo usuário e nunca promove ninguém.
    papel: data?.papel === 'tecnico' ? 'tecnico' : 'solicitante',
    cargo,
    departamento: data?.departamento ?? meta.departamento,
    empresaId: (data?.empresa_id as string | null | undefined) ?? null,
    ativo,
    email: sessao.user.email ?? undefined,
    fotoUrl,
  };
}

export async function obterSessao(): Promise<Session | null> {
  const { data } = await comTimeout(cliente().auth.getSession(), 15_000, 'Não foi possível verificar a sessão');
  return data.session;
}

export function aoMudarSessao(cb: (sessao: Session | null, evento?: string) => void): () => void {
  const { data } = cliente().auth.onAuthStateChange((evento, sessao) => cb(sessao, evento));
  return () => data.subscription.unsubscribe();
}

export async function entrar(email: string, senha: string): Promise<void> {
  conferirDominio(email);
  const { error } = await comTimeout(cliente().auth.signInWithPassword({ email, password: senha }), 20_000, 'O login demorou demais');
  if (error) throw new Error(traduzirErroAuth(error.message));
}

/** Cria a conta. Retorna `true` se já há sessão ativa, `false` se falta confirmar o e-mail. */
export async function criarConta(dados: {
  email: string;
  senha: string;
  nome: string;
  departamento: string;
}): Promise<boolean> {
  conferirDominio(dados.email);
  // Conta nova nasce solicitante (trigger no banco ignora qualquer papel
  // vindo do cliente). Técnico só por promoção manual do administrador.
  const { data, error } = await comTimeout(cliente().auth.signUp({
    email: dados.email,
    password: dados.senha,
    options: {
      data: { nome: dados.nome, departamento: dados.departamento },
      emailRedirectTo: destinoAuth(),
    },
  }), 20_000, 'O cadastro demorou demais');
  if (error) throw new Error(traduzirErroAuth(error.message));
  return data.session !== null;
}

/** Reenvia o e-mail de confirmação de conta (link expirado ou não recebido). */
export async function reenviarConfirmacao(email: string): Promise<void> {
  conferirDominio(email);
  const { error } = await comTimeout(cliente().auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: destinoAuth() },
  }), 20_000, 'O reenvio do e-mail de confirmação demorou demais');
  if (error) throw new Error(traduzirErroAuth(error.message));
}

export async function sair(): Promise<void> {
  await cliente().auth.signOut();
}

/**
 * Login corporativo (SSO) na conta real: redireciona para Google/Microsoft
 * via Supabase Auth. A tela só mostra o botão de provedor habilitado
 * (consultarProvedoresSso), e aqui a conferência se repete antes de
 * redirecionar: provedor desligado no painel entre a abertura da tela e
 * o clique vira explicação dentro do app — nunca a página crua de JSON
 * do Supabase ("provider is not enabled", defeito de 27/12/2026).
 */
export async function entrarComProvedor(provedor: ProvedorSso): Promise<void> {
  const consulta = await consultarProvedoresSso({ urlSupabase, chaveSupabase, forcar: true });
  if (consulta.estado === 'indisponivel')
    // Rede instável não é provedor desligado: não afirma o que não sabe,
    // e também não redireciona para o erro cru.
    throw new Error('Não foi possível confirmar o login corporativo agora. Confira a conexão e tente de novo, ou entre com e-mail e senha.');
  if (!consulta.habilitados.includes(provedor))
    throw new Error(traduzirErroSso('Unsupported provider: provider is not enabled', provedor));
  const redirectTo = destinoAuth();
  const { error } = await comTimeout(cliente().auth.signInWithOAuth(montarOpcoesOAuth(provedor, redirectTo)), 20_000, 'O login corporativo demorou demais');
  if (error) throw new Error(traduzirErroSso(error.message, provedor));
}

/** Envia o e-mail de recuperação de senha (link volta para este app). */
export async function recuperarSenha(email: string): Promise<void> {
  conferirDominio(email);
  const { error } = await comTimeout(cliente().auth.resetPasswordForEmail(email, {
    redirectTo: destinoAuth(),
  }), 20_000, 'O envio do e-mail de recuperação demorou demais');
  if (error) throw new Error(traduzirErroAuth(error.message));
}

/** Link de e-mail que não concluiu: `codigo` permite a tela oferecer a saída certa. */
export class ErroLinkEmail extends Error {
  codigo: string;
  constructor(codigo: string, mensagem: string) {
    super(mensagem);
    this.codigo = codigo;
  }
}

function traduzirErroLink(error: { message: string; code?: string }): ErroLinkEmail {
  const codigo = error.code ?? '';
  const m = error.message.toLowerCase();
  if (codigo === 'otp_expired' || m.includes('expired') || m.includes('invalid') || codigo === 'otp_disabled')
    return new ErroLinkEmail(
      'otp_expired',
      'Este link expirou ou já foi usado. Só o link mais novo vale — peça um novo abaixo.',
    );
  if (m.includes('rate limit') || m.includes('too many'))
    return new ErroLinkEmail('rate_limit', 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.');
  return new ErroLinkEmail(codigo || 'desconhecido', traduzirErroAuth(error.message));
}

/**
 * Aplica a sessão do retorno implícito (link do painel: convite/confirmação).
 * O cliente PKCE descartava esse retorno em silêncio; aqui o setSession
 * valida os tokens no servidor e a sessão passa a valer.
 */
export async function aplicarRetornoImplicit(retorno: RetornoImplicit): Promise<Session> {
  const { data, error } = await comTimeout(
    cliente().auth.setSession({ access_token: retorno.accessToken, refresh_token: retorno.refreshToken }),
    20_000,
    'A confirmação do link demorou demais',
  );
  if (error) throw traduzirErroLink(error);
  if (!data.session) throw new ErroLinkEmail('sem_sessao', 'Não foi possível concluir pelo link. Peça um novo abaixo.');
  return data.session;
}

/**
 * Conclui o link dos templates novos (token_hash) no clique do botão da tela
 * #/confirmar — nunca no GET, para scanner de e-mail não consumir o link.
 */
export async function confirmarTokenEmail(tokenHash: string, tipoLink: TipoLinkEmail): Promise<Session> {
  const { data, error } = await comTimeout(
    cliente().auth.verifyOtp({ token_hash: tokenHash, type: tipoLink }),
    20_000,
    'A confirmação do link demorou demais',
  );
  if (error) throw traduzirErroLink(error);
  if (!data.session) throw new ErroLinkEmail('sem_sessao', 'Não foi possível concluir pelo link. Peça um novo abaixo.');
  return data.session;
}

/** Define a nova senha na sessão de recuperação (link do e-mail). */
export async function definirNovaSenha(novaSenha: string): Promise<void> {
  if (novaSenha.length < 8) throw new Error('A senha deve ter pelo menos 8 caracteres.');
  const { error } = await comTimeout(cliente().auth.updateUser({ password: novaSenha }), 20_000, 'A troca de senha demorou demais');
  if (error) throw new Error(traduzirErroAuth(error.message));
}

// ---------------------------------------------------------------------------
// Perfil da conta real (v8.14): nome e foto em public.perfis + Storage.
// Exige supabase/v19-perfil.sql executado (coluna avatar_caminho, bucket
// privado `avatares`, grants por coluna e policy de edição da própria
// linha). Sem a v19, as funções abaixo falham com mensagem honesta —
// nunca fingem que salvaram. E-mail e senha são do Supabase Auth.
// ---------------------------------------------------------------------------

const ERRO_V19_PENDENTE =
  'Nome e foto ainda não estão ativados no servidor. Quem administra o projeto precisa executar supabase/v19-perfil.sql no painel do Supabase; depois disso, salvar aqui funciona. E-mail, senha e tema já funcionam.';

function ehBancoSemV19(mensagem: string): boolean {
  const m = mensagem.toLowerCase();
  return (
    m.includes('avatar_caminho') ||
    m.includes('bucket not found') ||
    m.includes('schema cache') ||
    m.includes('permission denied') ||
    m.includes('row-level security')
  );
}

/** URL assinada temporária da foto (bucket privado). Falhou: sem foto. */
async function assinarFoto(caminho: string): Promise<string | undefined> {
  try {
    const { data, error } = await comTimeout(
      cliente().storage.from(BUCKET_AVATARES).createSignedUrl(caminho, 3600),
      15_000,
      'Não foi possível carregar a foto',
    );
    return error ? undefined : data.signedUrl;
  } catch {
    return undefined;
  }
}

async function uidDaSessao(): Promise<string> {
  const sessao = await obterSessao();
  if (!sessao) throw new Error('Sua sessão expirou. Entre novamente para editar o perfil.');
  return sessao.user.id;
}

/** Salva o nome de exibição na própria linha de perfis. */
export async function salvarNomePerfil(nome: string): Promise<void> {
  const uid = await uidDaSessao();
  const { data, error } = await comTimeout(
    (signal) =>
      cliente().from('perfis').update({ nome }).eq('id', uid).abortSignal(signal).select('nome'),
    20_000,
    'Salvar o nome demorou demais',
  );
  if (error) throw new Error(ehBancoSemV19(error.message) ? ERRO_V19_PENDENTE : 'Não foi possível salvar o nome. Confira a conexão e tente de novo.');
  // Sem policy/grant (v19 pendente), o update não alcança linha nenhuma.
  if (!data || data.length === 0) throw new Error(ERRO_V19_PENDENTE);
}

/**
 * Envia a foto já preparada (JPEG quadrado) para `<uid>/avatar.jpg`,
 * grava o caminho em perfis e devolve a URL assinada para exibir.
 * Se gravar o caminho falhar, apaga o arquivo recém-enviado (sem órfão
 * apontando para foto que o perfil não mostra).
 */
export async function enviarFotoPerfil(foto: Blob): Promise<string> {
  const uid = await uidDaSessao();
  const caminho = caminhoAvatar(uid);
  const { error: erroUpload } = await comTimeout(
    cliente().storage.from(BUCKET_AVATARES).upload(caminho, foto, { contentType: 'image/jpeg', upsert: true }),
    30_000,
    'Enviar a foto demorou demais',
  );
  if (erroUpload)
    throw new Error(ehBancoSemV19(erroUpload.message) ? ERRO_V19_PENDENTE : 'Não foi possível enviar a foto. Confira a conexão e tente de novo.');
  const { data, error } = await comTimeout(
    (signal) =>
      cliente().from('perfis').update({ avatar_caminho: caminho }).eq('id', uid).abortSignal(signal).select('avatar_caminho'),
    20_000,
    'Salvar a foto demorou demais',
  );
  if (error || !data || data.length === 0) {
    await cliente().storage.from(BUCKET_AVATARES).remove([caminho]).catch(() => undefined);
    throw new Error(ERRO_V19_PENDENTE);
  }
  const url = await assinarFoto(caminho);
  if (!url) throw new Error('A foto foi salva, mas não consegui mostrá-la agora. Recarregue a página.');
  // Cache-busting: o caminho é fixo, a URL assinada nova já difere; o
  // parâmetro garante que o navegador não reuse a foto anterior.
  return `${url}${url.includes('?') ? '&' : '?'}v=${Date.now()}`;
}

/** Remove a foto: limpa o caminho em perfis e apaga o arquivo do bucket. */
export async function removerFotoPerfil(): Promise<void> {
  const uid = await uidDaSessao();
  const { data, error } = await comTimeout(
    (signal) =>
      cliente().from('perfis').update({ avatar_caminho: null }).eq('id', uid).abortSignal(signal).select('id'),
    20_000,
    'Remover a foto demorou demais',
  );
  if (error || !data || data.length === 0) throw new Error(ERRO_V19_PENDENTE);
  await cliente().storage.from(BUCKET_AVATARES).remove([caminhoAvatar(uid)]).catch(() => undefined);
}

/**
 * Fotos de quem aparece na tela (nome → URL assinada), para comentários,
 * listas e chamados. O RLS de perfis já recorta quem cada papel enxerga
 * (solicitante: a si e aos técnicos; técnico: todos). Sem v19, {}.
 */
export async function listarFotosPerfis(): Promise<Record<string, string>> {
  try {
    // Paginado (antes: limit(500) e quem passasse disso ficava sem foto calado).
    const { linhas, cortado } = await paginarAteOFim(async (de, ate) => {
      const { data, error } = await comTimeout(
        (signal) =>
          cliente()
            .from('perfis')
            .select('nome, avatar_caminho')
            .not('avatar_caminho', 'is', null)
            .order('nome')
            .order('id')
            .range(de, ate)
            .abortSignal(signal),
        15_000,
        'Não foi possível carregar as fotos',
      );
      if (error) throw new Error('fotos');
      return (data ?? []) as Array<{ nome: string; avatar_caminho: string }>;
    });
    if (cortado) avisarTeto(textoTetoPessoas('fotos de perfil'));
    if (!linhas.length) return {};
    // Assina em lotes de 100 (como os anexos): um lote que falha não apaga as fotos dos outros.
    const porCaminho = new Map<string, string>();
    for (const lote of emLotes(linhas.map((l) => l.avatar_caminho))) {
      const { data: assinadas, error: erroAssinar } = await comTimeout(
        cliente().storage.from(BUCKET_AVATARES).createSignedUrls(lote, 3600),
        15_000,
        'Não foi possível carregar as fotos',
      );
      if (erroAssinar || !assinadas) continue;
      for (const a of assinadas) if (a.signedUrl && a.path) porCaminho.set(a.path, a.signedUrl);
    }
    const fotos: Record<string, string> = {};
    for (const l of linhas) {
      const url = porCaminho.get(l.avatar_caminho);
      if (url) fotos[l.nome] = url;
    }
    return fotos;
  } catch {
    return {};
  }
}

/** Troca a senha da sessão logada (Supabase Auth). Nunca registra a senha. */
export async function trocarSenha(novaSenha: string): Promise<void> {
  if (novaSenha.length < 8) throw new Error('A senha deve ter pelo menos 8 caracteres.');
  const { error } = await comTimeout(
    cliente().auth.updateUser({ password: novaSenha }),
    20_000,
    'A troca de senha demorou demais',
  );
  if (error) throw new Error(traduzirErroAuth(error.message));
}

// ---------------------------------------------------------------------------
// Cargo de pessoa na conta real (coerência rodada 2): o cargo efetivo é
// perfis.cargo e só o administrador troca o de outra pessoa, pela RPC de
// supabase/v20-cargo-admin.sql. Sem a v20 executada, a troca avisa que
// falta ativar no servidor — nunca grava atribuição local fingindo valer.
// ---------------------------------------------------------------------------

export interface PessoaCargo {
  id: string;
  nome: string;
  papel: 'tecnico' | 'solicitante';
  /** Cargo do servidor; null = valor desconhecido/ausente (não inventa). */
  cargo: CargoId | null;
}

const CARGOS_CONHECIDOS: CargoId[] = ['admin', 'tecnico_senior', 'tecnico', 'atendente', 'solicitante', 'auditor'];
const cargoConhecido = (v: unknown): CargoId | null =>
  CARGOS_CONHECIDOS.includes(v as CargoId) ? (v as CargoId) : null;

const ERRO_V20_PENDENTE =
  'Trocar cargo ainda não está ativado no servidor. Quem administra o projeto precisa executar supabase/v20-cargo-admin.sql no painel do Supabase; depois disso, a troca aqui vale de verdade. Nada foi alterado.';

/** Pessoas e cargos como o servidor conhece (técnico lê perfis pelo RLS). */
export async function listarPessoasCargo(): Promise<PessoaCargo[]> {
  // Paginado até o fim (antes: limit(500) — a pessoa 501 sumia da tela de cargos).
  const { linhas: data, cortado } = await paginarAteOFim(async (de, ate) => {
    const { data: pagina, error } = await comTimeout(
      (signal) =>
        cliente()
          .from('perfis')
          .select('id, nome, papel, cargo')
          .order('nome')
          .order('id')
          .range(de, ate)
          .abortSignal(signal),
      15_000,
      'Não foi possível carregar as pessoas',
    );
    if (error) throw new Error('Não foi possível carregar as pessoas e cargos do servidor agora.');
    return (pagina ?? []) as unknown[];
  });
  if (cortado) avisarTeto(textoTetoPessoas('pessoas'));
  return data.flatMap((linha) => {
    const l = linha as { id?: unknown; nome?: unknown; papel?: unknown; cargo?: unknown };
    if (typeof l.id !== 'string' || typeof l.nome !== 'string') return [];
    return [{
      id: l.id,
      nome: l.nome.slice(0, 120),
      papel: l.papel === 'tecnico' ? ('tecnico' as const) : ('solicitante' as const),
      cargo: cargoConhecido(l.cargo),
    }];
  });
}

/**
 * Troca o cargo de outra pessoa no servidor e devolve a linha confirmada.
 * Erro da RPC (não-admin, próprio cargo, cargo inválido) vem em português
 * da própria função e é mostrado como está; função ausente = v20 pendente.
 */
export async function definirCargoPessoa(pessoaId: string, cargo: CargoId): Promise<PessoaCargo> {
  const { data, error } = await comTimeout(
    (signal) =>
      cliente().rpc('definir_cargo_pessoa', { p_pessoa: pessoaId, p_cargo: cargo }).abortSignal(signal),
    20_000,
    'A troca de cargo demorou demais',
  );
  if (error) {
    const m = error.message ?? '';
    if (/definir_cargo_pessoa|schema cache|function .* does not exist/i.test(m))
      throw new Error(ERRO_V20_PENDENTE);
    if (/administrador|cargo inválido|próprio cargo|não encontrada/i.test(m))
      throw new Error(m);
    throw new Error('Não foi possível trocar o cargo agora. Confira a conexão e tente de novo.');
  }
  const linha = (Array.isArray(data) ? data[0] : data) as
    | { id?: unknown; nome?: unknown; papel?: unknown; cargo?: unknown }
    | undefined;
  const confirmado = cargoConhecido(linha?.cargo);
  if (!linha || typeof linha.id !== 'string' || !confirmado)
    throw new Error('O servidor não confirmou a troca de cargo. Recarregue a tela para conferir.');
  return {
    id: linha.id,
    nome: typeof linha.nome === 'string' ? linha.nome.slice(0, 120) : '',
    papel: linha.papel === 'tecnico' ? 'tecnico' : 'solicitante',
    cargo: confirmado,
  };
}
