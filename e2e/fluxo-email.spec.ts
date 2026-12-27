import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Route } from '@playwright/test';
import { pularApresentacao } from './apoio-nav';

// Fluxo de conta/e-mail (v8.13): retorno implícito do painel (convite e
// confirmação voltam com #access_token=...&type=... e o cliente PKCE
// descartava em silêncio — causa do "link expirado toda hora"), rota
// própria #/confirmar com token_hash (templates novos, scanner não
// consome), convite → criar senha, link expirado com saídas e troca de
// conta sem silêncio. Supabase é mockado na rede: nenhum dado real.

const EMAIL = 'pessoa@empresa.com.br';
const ID = '11111111-1111-4111-8111-111111111111';
const EMAIL_OUTRA = 'outra@empresa.com.br';
const ID_OUTRA = '22222222-2222-4222-8222-222222222222';

function jwt(id: string, email: string): string {
  const b64 = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    sub: id,
    email,
    aud: 'authenticated',
    role: 'authenticated',
    aal: 'aal1',
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.assinatura`;
}

function usuario(id: string, email: string) {
  return {
    id,
    aud: 'authenticated',
    role: 'authenticated',
    email,
    email_confirmed_at: new Date().toISOString(),
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { nome: 'Pessoa Teste' },
    identities: [],
    factors: [],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function sessao(id: string, email: string) {
  return {
    access_token: jwt(id, email),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: `refresh-${id}`,
    user: usuario(id, email),
  };
}

interface Registro {
  verify: number;
  resend: number;
  recover: number;
  senhaDefinida: number;
}

/** Mocka Auth + REST do Supabase; devolve contadores para asserções. */
async function mockSupabase(page: Page): Promise<Registro> {
  const registro: Registro = { verify: 0, resend: 0, recover: 0, senhaDefinida: 0 };
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const caminho = url.pathname;
    const json = (corpo: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) });

    if (caminho.endsWith('/auth/v1/verify')) {
      registro.verify++;
      const corpo = req.postDataJSON() as { token_hash?: string };
      if (corpo.token_hash === 'expirado')
        return json({ code: 'otp_expired', msg: 'Email link is invalid or has expired' }, 403);
      return json(sessao(ID, EMAIL));
    }
    if (caminho.endsWith('/auth/v1/user')) {
      if (req.method() === 'PUT') {
        registro.senhaDefinida++;
        return json(usuario(ID, EMAIL));
      }
      const auth = req.headers()['authorization'] ?? '';
      const outra = auth.includes(jwt(ID_OUTRA, EMAIL_OUTRA).split('.')[1]);
      return json(outra ? usuario(ID_OUTRA, EMAIL_OUTRA) : usuario(ID, EMAIL));
    }
    if (caminho.endsWith('/auth/v1/token')) {
      if (url.searchParams.get('grant_type') === 'password')
        return json({ code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      return json(sessao(ID, EMAIL));
    }
    if (caminho.endsWith('/auth/v1/resend')) {
      registro.resend++;
      return json({});
    }
    if (caminho.endsWith('/auth/v1/recover')) {
      registro.recover++;
      return json({});
    }
    if (caminho.endsWith('/auth/v1/signup')) return json(usuario(ID, EMAIL));
    if (caminho.endsWith('/auth/v1/logout')) return route.fulfill({ status: 204, body: '' });
    if (caminho.includes('/rest/v1/perfis')) {
      const perfil = { nome: 'Pessoa Teste', papel: 'tecnico', departamento: 'TI', cargo: 'admin', empresa_id: null };
      return json((req.headers()['accept'] ?? '').includes('vnd.pgrst.object') ? perfil : [perfil]);
    }
    if (caminho.includes('/rest/v1/rpc/conta_ativa')) return json(true);
    if (caminho.includes('/rest/v1/')) return json([]);
    return json({});
  });
  return registro;
}

async function limpar(page: Page) {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
}

const hashImplicit = (tipo: string, id = ID, email = EMAIL) =>
  `/#access_token=${jwt(id, email)}&refresh_token=refresh-${id}&type=${tipo}&expires_in=3600`;

test.beforeEach(async ({ page }) => {
  await mockSupabase(page);
  await limpar(page);
});

test('link expirado: explicação no topo, três saídas e reenvio com e-mail preenchido', async ({ page }) => {
  await page.goto('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Este link expirou' })).toBeVisible();
  await expect(page.getByText(/só o link mais novo vale/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reenviar e-mail de confirmação' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Criar ou recuperar a senha' })).toBeVisible();
  await expect(page.getByText(/Já confirmou o e-mail\? É só entrar/)).toBeVisible();
  await page.getByLabel('E-mail', { exact: true }).fill(EMAIL);
  await page.getByRole('button', { name: 'Reenviar e-mail de confirmação' }).click();
  await expect(page.getByText(/enviamos um novo link/)).toBeVisible();
  await expect(page.getByText(/vale por 24 horas/)).toBeVisible();
});

for (const tipo of ['signup', 'email', 'email_change', 'magiclink'] as const) {
  test(`retorno implícito type=${tipo} entra direto com aviso (link atual do painel)`, async ({ page }) => {
    await page.goto(hashImplicit(tipo));
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
    await expect(page).not.toHaveURL(/access_token/);
    const aviso =
      tipo === 'magiclink' ? /entrou pelo link do e-mail/ : /E-mail confirmado/;
    await expect(page.getByText(aviso)).toBeVisible();
  });
}

test('convite implícito cai em "Criar sua senha" e entra depois de criar', async ({ page }) => {
  await page.goto(hashImplicit('invite'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Criar sua senha' })).toBeVisible();
  await expect(page).not.toHaveURL(/access_token/);
  await page.getByLabel(/^Nova senha/).fill('Senha-Forte-2026!');
  await page.getByLabel('Repita a nova senha').fill('Senha-Forte-2026!');
  await page.getByRole('button', { name: 'Criar senha e entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
});

test('recuperação implícita cai em "Definir nova senha"', async ({ page }) => {
  await page.goto(hashImplicit('recovery'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Definir nova senha' })).toBeVisible();
  await page.getByLabel(/^Nova senha/).fill('Outra-Senha-2026!');
  await page.getByLabel('Repita a nova senha').fill('Outra-Senha-2026!');
  await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
});

test('token_hash: nada verifica ao abrir; o botão conclui (convite → criar senha)', async ({ page }) => {
  const registro = await mockSupabase(page);
  await page.goto('/#/confirmar?token_hash=ok123&type=invite');
  await expect(page.getByRole('heading', { name: 'Aceitar o convite' })).toBeVisible();
  expect(registro.verify).toBe(0);
  await page.getByRole('button', { name: 'Aceitar convite e criar senha' }).click();
  await expect(page.getByRole('heading', { name: 'Criar sua senha' })).toBeVisible();
  expect(registro.verify).toBe(1);
  await page.getByLabel(/^Nova senha/).fill('Senha-Forte-2026!');
  await page.getByLabel('Repita a nova senha').fill('Senha-Forte-2026!');
  await page.getByRole('button', { name: 'Criar senha e entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
});

for (const [tipo, titulo, botao] of [
  ['signup', 'Confirmar seu e-mail', 'Confirmar meu e-mail'],
  ['recovery', 'Criar uma nova senha', 'Continuar para criar a senha'],
  ['magiclink', 'Entrar pelo link do e-mail', 'Entrar agora'],
  ['email_change', 'Confirmar a troca de e-mail', 'Confirmar troca de e-mail'],
] as const) {
  test(`token_hash type=${tipo}: tela própria e conclusão pelo botão`, async ({ page }) => {
    await page.goto(`/#/confirmar?token_hash=ok123&type=${tipo}`);
    await expect(page.getByRole('heading', { name: titulo })).toBeVisible();
    await page.getByRole('button', { name: botao }).click();
    if (tipo === 'recovery') {
      await expect(page.getByRole('heading', { name: 'Definir nova senha' })).toBeVisible();
    } else {
      await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
    }
  });
}

test('token_hash expirado: tela de expirado com reenvio e recuperação', async ({ page }) => {
  await page.goto('/#/confirmar?token_hash=expirado&type=signup');
  await page.getByRole('button', { name: 'Confirmar meu e-mail' }).click();
  await expect(page.getByRole('heading', { name: 'Este link expirou' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Criar ou recuperar a senha' })).toBeVisible();
  await page.getByRole('button', { name: 'Reenviar e-mail de confirmação' }).click();
  // Volta ao login já com o banner de expirado e o reenvio à mão.
  await expect(page.getByRole('heading', { name: 'Este link expirou' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reenviar e-mail de confirmação' })).toBeVisible();
});

test('link de outra conta não troca a sessão em silêncio', async ({ page }) => {
  // Sessão aberta da outra conta neste navegador.
  const env = readFileSync('.env.production', 'utf8');
  const ref = /VITE_SUPABASE_URL=https:\/\/([a-z0-9]+)\.supabase\.co/.exec(env)?.[1];
  test.skip(!ref, 'sem projeto Supabase no build');
  await page.evaluate(
    ([chave, valor]) => localStorage.setItem(chave, valor),
    [`sb-${ref}-auth-token`, JSON.stringify(sessao(ID_OUTRA, EMAIL_OUTRA))],
  );
  await page.goto(hashImplicit('invite'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Continuar com qual conta?' })).toBeVisible();
  await expect(page.getByRole('button', { name: `Continuar como ${EMAIL}` })).toBeVisible();
  await page.getByRole('button', { name: /Manter a conta atual/ }).click();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
});

test('erro de login mostra a saída de reenviar confirmação', async ({ page }) => {
  await page.goto('/');
  await pularApresentacao(page);
  await page.getByLabel('E-mail', { exact: true }).fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill('senha-errada');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible();
  await expect(page.getByText(/Não confirmou o e-mail ainda\?/)).toBeVisible();
  await page.getByRole('button', { name: 'Reenviar confirmação' }).click();
  await expect(page.getByText(/enviamos um novo link/)).toBeVisible();
});

test('criar conta cai na tela de aguardando confirmação com reenvio', async ({ page }) => {
  await page.goto('/');
  await pularApresentacao(page);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.getByLabel('Nome completo').fill('Pessoa Teste');
  await page.getByLabel('E-mail', { exact: true }).fill(EMAIL);
  await page.locator('input[autocomplete="new-password"]').fill('Senha-Forte-2026!');
  await page.getByRole('button', { name: 'Criar conta', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: 'Confirme seu e-mail para entrar' })).toBeVisible();
  await expect(page.getByText(/link vale por 24 horas/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Não recebi — reenviar e-mail' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Já confirmei — entrar' })).toBeVisible();
});

test('esqueci minha senha abre o pedido de link de recuperação', async ({ page }) => {
  await page.goto('/');
  await pularApresentacao(page);
  await page.getByRole('button', { name: 'Esqueci minha senha' }).click();
  await expect(page.getByRole('button', { name: 'Enviar link de recuperação' })).toBeVisible();
  await expect(page.getByText(/enviamos um link para criar uma nova senha/)).toBeVisible();
  await page.getByLabel('E-mail', { exact: true }).fill(EMAIL);
  await page.getByRole('button', { name: 'Enviar link de recuperação' }).click();
  await expect(page.getByText(/Se este e-mail tiver conta/)).toBeVisible();
});

test('senha pode ser mostrada e ocultada no login', async ({ page }) => {
  await page.goto('/');
  await pularApresentacao(page);
  await page.getByRole('button', { name: 'Mostrar senha' }).click();
  await expect(page.getByRole('button', { name: 'Ocultar senha' })).toBeVisible();
});
