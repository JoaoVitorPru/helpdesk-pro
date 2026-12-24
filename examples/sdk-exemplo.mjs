// Exemplo de SDK do HelpDesk Pro (v8.5) — Node 20+, sem dependências.
//
// O "SDK" é um cliente fino sobre a API REST que o Supabase gera (PostgREST),
// com as mesmas regras de acesso (RLS) do app: o token do usuário define o
// que ele vê e altera. Não é um pacote publicado no npm; copie este arquivo
// para o seu projeto e ajuste.
//
// Uso real:
//   SUPABASE_URL=https://SEU-PROJETO.supabase.co \
//   SUPABASE_ANON_KEY=... \
//   HELPDESK_EMAIL=voce@empresa.com HELPDESK_SENHA=... \
//   node examples/sdk-exemplo.mjs
//
// Sem as variáveis, ele só mostra como seria chamado (nada é enviado).

export class HelpDeskPro {
  constructor({ url, anonKey, token }) {
    this.url = url.replace(/\/$/, '');
    this.anonKey = anonKey;
    this.token = token;
  }

  /** Login e-mail/senha -> cliente autenticado (token do usuário, nunca service_role). */
  static async entrar({ url, anonKey, email, senha }) {
    const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: senha }),
    });
    if (!r.ok) throw new Error(`login falhou (${r.status}): ${await r.text()}`);
    const sessao = await r.json();
    return new HelpDeskPro({ url, anonKey, token: sessao.access_token });
  }

  async #chamar(caminho, opcoes = {}) {
    const r = await fetch(`${this.url}/rest/v1/${caminho}`, {
      ...opcoes,
      headers: {
        apikey: this.anonKey,
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
        ...(opcoes.headers ?? {}),
      },
    });
    if (!r.ok) throw new Error(`${caminho} falhou (${r.status}): ${await r.text()}`);
    return r.status === 204 ? null : r.json();
  }

  /** Chamados ativos visíveis para o usuário do token (RLS decide). */
  listarAtivos(limite = 20) {
    return this.#chamar(
      `chamados?select=codigo,titulo,status,prioridade,criado_em` +
        `&status=in.(aberto,em_atendimento,aguardando_solicitante)` +
        `&order=criado_em.desc&limit=${limite}`,
    );
  }

  /** Um chamado pelo código (CH-1049), com comentários e histórico. */
  buscarPorCodigo(codigo) {
    return this.#chamar(
      `chamados?codigo=eq.${encodeURIComponent(codigo)}` +
        `&select=*,comentarios(texto,criado_em,interna),historico(descricao,criado_em)`,
    );
  }

  /** Abre chamado em nome do usuário do token (solicitante_id = auth.uid()). */
  async abrirChamado({ titulo, descricao, categoria, prioridade = 'media', departamento, solicitanteId }) {
    const [criado] = await this.#chamar('chamados', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        titulo, descricao, categoria, prioridade, departamento,
        solicitante_id: solicitanteId,
      }),
    });
    return criado;
  }

  /** Comenta num chamado (técnico ou quem abriu). */
  comentar(chamadoId, autorId, texto) {
    return this.#chamar('comentarios', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ chamado_id: chamadoId, autor_id: autorId, texto }),
    });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { SUPABASE_URL, SUPABASE_ANON_KEY, HELPDESK_EMAIL, HELPDESK_SENHA } = process.env;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !HELPDESK_EMAIL || !HELPDESK_SENHA) {
    console.log(
      'Exemplo de SDK (nada foi enviado). Para rodar de verdade, defina ' +
        'SUPABASE_URL, SUPABASE_ANON_KEY, HELPDESK_EMAIL e HELPDESK_SENHA ' +
        'e rode de novo. Veja docs/sdk-mcp.md.',
    );
  } else {
    const hd = await HelpDeskPro.entrar({
      url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY,
      email: HELPDESK_EMAIL, senha: HELPDESK_SENHA,
    });
    const ativos = await hd.listarAtivos();
    console.log(`${ativos.length} chamado(s) ativo(s) visíveis para ${HELPDESK_EMAIL}:`);
    for (const c of ativos) console.log(`- ${c.codigo} · ${c.titulo} (${c.status}/${c.prioridade})`);
  }
}
