import { expect, test, type Page, type Route } from '@playwright/test';
import { abrirConta, entrarDemo, irPara, nav } from './apoio-nav';

// Perfil e configurações (v8.14): foto, nome, e-mail (leitura), senha e
// tema. Demo é 100% local (nenhuma chamada ao Supabase); conta real é
// mockada na rede, como em fluxo-email.spec.ts.

const PNG_8X8 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAIAQMAAAD+wSzIAAAABlBMVEX///+/v7+jQ3Y5AAAADklEQVQI12P4AIX8EAgALgAD/aNpbtEAAAAASUVORK5CYII=',
  'base64',
);

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('solicitante: Início convida, ajuda em cartões e estado vazio acolhedor', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  await expect(page.getByRole('heading', { name: 'Precisa de ajuda?' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: 'Novo chamado', exact: true })).toBeVisible();
  // Ajuda como cartão tocável só com o título (categoria saiu do cartão:
  // menos poluição), dentro de "Guias rápidos" — não link azul cru.
  await expect(page.getByRole('region', { name: 'Guias rápidos' })).toBeVisible();
  const cartao = page.getByRole('button', { name: 'Outlook pedindo senha toda hora', exact: true });
  await expect(cartao).toBeVisible();
  await expect(cartao).not.toContainText('Microsoft 365');
  await cartao.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  // Convite leva ao formulário.
  await page.getByRole('main').getByRole('button', { name: 'Novo chamado', exact: true }).click();
  await expect(page.getByLabel(/Título do problema/)).toBeVisible();
});

test('demo: editar nome e foto no perfil, sem chamar o Supabase', async ({ page }) => {
  let chamadasSupabase = 0;
  await page.route(/supabase\.co/, async (route: Route) => {
    chamadasSupabase++;
    await route.abort();
  });
  await page.routeWebSocket(/supabase\.co/, () => undefined);

  await entrarDemo(page, 'Fernanda Rocha');
  await irPara(page, 'Meu perfil');
  await expect(page.getByRole('heading', { name: 'Meu perfil' })).toBeVisible();
  await expect(page.getByText(/Demonstração: foto e nome ficam salvos só neste navegador/)).toBeVisible();
  await expect(page.getByText('Sem e-mail na demonstração.')).toBeVisible();
  await expect(page.getByText(/Na demonstração não existe senha/)).toBeVisible();

  chamadasSupabase = 0;

  // Nome novo reflete na tela e os chamados dela continuam visíveis.
  await page.getByLabel('Nome de exibição').fill('Fernanda R. Souza');
  await page.getByRole('button', { name: 'Salvar nome' }).click();
  await expect(page.getByText('Nome atualizado.')).toBeVisible();

  // Foto: sobe local, aparece no perfil; remover volta às iniciais.
  await page.getByLabel('Escolher foto de perfil').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: PNG_8X8,
  });
  await expect(page.getByText('Foto de perfil atualizada.')).toBeVisible();
  await expect(page.locator('.perfil-foto .avatar-foto img')).toBeVisible();
  await page.getByRole('button', { name: 'Remover', exact: true }).click();
  await page.getByRole('button', { name: 'Remover foto' }).click();
  await expect(page.getByText(/Foto removida/)).toBeVisible();
  await expect(page.locator('.perfil-foto .avatar-foto')).toHaveCount(0);

  // Arquivo que não é imagem é recusado com mensagem humana.
  await page.getByLabel('Escolher foto de perfil').setInputFiles({
    name: 'documento.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 falso'),
  });
  await expect(page.getByRole('alert').filter({ hasText: 'Use uma foto em' })).toContainText('PNG, JPG, WebP ou GIF');

  // Tema escuro pelo perfil.
  await page.getByRole('button', { name: 'Escuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');
  await page.getByRole('button', { name: 'Claro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro');

  expect(chamadasSupabase).toBe(0);

  // Saudação e chamados acompanham o nome novo.
  await nav(page).getByRole('button', { name: /^Início/ }).click();
  await expect(page.getByRole('heading', { name: /Fernanda/ })).toBeVisible();
  await expect(page.getByTestId('sol-cartao')).toHaveCount(2);
});

// ---- Conta real (mock na rede) ---------------------------------------------

const EMAIL = 'pessoa@empresa.com.br';
const ID = '11111111-1111-4111-8111-111111111111';

function jwt(): string {
  const b64 = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    sub: ID, email: EMAIL, aud: 'authenticated', role: 'authenticated', aal: 'aal1',
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.assinatura`;
}

function usuarioAuth() {
  return {
    id: ID, aud: 'authenticated', role: 'authenticated', email: EMAIL,
    email_confirmed_at: new Date().toISOString(),
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { nome: 'Pessoa Teste' }, identities: [], factors: [],
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  };
}

interface RegistroReal {
  senhaTrocada: number;
  nomeSalvo: string | null;
  fotoEnviada: string | null;
  fotoRemovida: boolean;
}

async function mockContaReal(page: Page, registro: RegistroReal) {
  await page.routeWebSocket(/supabase\.co/, () => undefined);
  await page.route(/supabase\.co/, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const caminho = url.pathname;
    const json = (corpo: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) });

    if (caminho.endsWith('/auth/v1/user')) {
      if (req.method() === 'PUT') {
        registro.senhaTrocada++;
        return json(usuarioAuth());
      }
      return json(usuarioAuth());
    }
    if (caminho.endsWith('/auth/v1/token'))
      return json({
        access_token: jwt(), token_type: 'bearer', expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: 'refresh-teste', user: usuarioAuth(),
      });
    if (caminho.includes('/storage/v1/object/sign/avatares'))
      return json({ signedURL: '/object/sign/avatares/foto-assinada?token=teste' });
    if (caminho.includes('/storage/v1/object/avatares/')) {
      if (req.method() === 'DELETE') registro.fotoRemovida = true;
      else registro.fotoEnviada = caminho;
      return json({ Key: caminho });
    }
    if (caminho.includes('/rest/v1/perfis')) {
      if (req.method() === 'PATCH') {
        const corpo = req.postDataJSON() as { nome?: string; avatar_caminho?: string | null };
        if (corpo.nome) registro.nomeSalvo = corpo.nome;
        return json([{ nome: corpo.nome ?? 'Pessoa Teste', avatar_caminho: corpo.avatar_caminho ?? null }]);
      }
      const perfil = {
        nome: 'Pessoa Teste', papel: 'tecnico', departamento: 'TI',
        cargo: 'admin', empresa_id: null, avatar_caminho: null,
      };
      const querObjeto = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
      // Lista de fotos (nome,avatar_caminho) volta vazia; o perfil da sessão, não.
      const ehListaFotos = (url.searchParams.get('select') ?? '').startsWith('nome,avatar_caminho');
      return json(querObjeto ? perfil : ehListaFotos ? [] : [perfil]);
    }
    if (caminho.includes('/rest/v1/rpc/conta_ativa')) return json(true);
    if (caminho.includes('/rest/v1/')) return json([]);
    return json({});
  });
}

test('conta real: nome, foto e senha salvam de verdade (mock)', async ({ page }) => {
  const registro: RegistroReal = { senhaTrocada: 0, nomeSalvo: null, fotoEnviada: null, fotoRemovida: false };
  await mockContaReal(page, registro);
  await page.goto(
    `/#access_token=${jwt()}&refresh_token=refresh-teste&type=magiclink&expires_in=3600&token_type=bearer`,
  );
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();

  const menu = await abrirConta(page);
  await menu.getByRole('menuitem', { name: 'Meu perfil' }).click();
  await expect(page.getByRole('heading', { name: 'Meu perfil' })).toBeVisible();
  await expect(page.getByText(EMAIL)).toBeVisible();
  await expect(page.getByText(/O e-mail é o seu login e não muda por aqui/)).toBeVisible();

  // Nome
  await page.getByLabel('Nome de exibição').fill('Pessoa Renomeada');
  await page.getByRole('button', { name: 'Salvar nome' }).click();
  await expect(page.getByText('Nome atualizado.')).toBeVisible();
  expect(registro.nomeSalvo).toBe('Pessoa Renomeada');

  // Foto vai para a pasta do próprio usuário, nome fixo.
  await page.getByLabel('Escolher foto de perfil').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: PNG_8X8,
  });
  await expect(page.getByText('Foto de perfil atualizada.')).toBeVisible();
  expect(registro.fotoEnviada).toContain(`/storage/v1/object/avatares/${ID}/avatar.jpg`);

  // Senha: confirmação diferente é recusada antes de chamar o servidor.
  await page.getByLabel('Senha nova', { exact: true }).fill('Senha-Nova-2026!');
  await page.getByLabel('Repita a senha nova').fill('Outra-Senha-2026!');
  await page.getByRole('button', { name: 'Trocar senha' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'não é igual' })).toBeVisible();
  expect(registro.senhaTrocada).toBe(0);

  await page.getByLabel('Repita a senha nova').fill('Senha-Nova-2026!');
  await page.getByRole('button', { name: 'Trocar senha' }).click();
  await expect(page.getByText(/Senha trocada/)).toBeVisible();
  expect(registro.senhaTrocada).toBe(1);
});
