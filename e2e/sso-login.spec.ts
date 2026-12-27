import { expect, test, type Page, type Route } from '@playwright/test';
import { pularApresentacao } from './apoio-nav';

// Login corporativo (SSO) — defeito achado no iPhone em 27/12/2026: com o
// provedor desligado no Supabase, o botão Google/Microsoft jogava a pessoa
// numa página crua com o JSON "Unsupported provider: provider is not
// enabled". Correção (8.18.1): o botão só aparece se GET /auth/v1/settings
// confirmar o provedor habilitado; sem confirmação, nenhum botão.

async function mockConfigAuth(page: Page, external: Record<string, boolean>) {
  await page.route('**/auth/v1/settings', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ external, disable_signup: false }),
    });
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
});

test('provedores desligados no Supabase: nenhum botão corporativo, login normal intacto', async ({ page }) => {
  await mockConfigAuth(page, { google: false, azure: false, email: true });
  // Espera a resposta da config ANTES de afirmar a ausência: sem isso o
  // toHaveCount(0) passaria antes mesmo de o app perguntar ao Auth.
  const configRespondida = page.waitForResponse('**/auth/v1/settings');
  // 8.19: pula os slides; o login monta e pergunta ao Auth.
  await pularApresentacao(page);
  await configRespondida;

  await expect(page.getByRole('heading', { name: 'Entrar', level: 1 })).toBeVisible();
  await expect(page.getByLabel('E-mail', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
  // Nem botão, nem o convite "Ou entre com a conta corporativa:".
  await expect(page.getByRole('button', { name: /Entrar com Google Workspace$/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Entrar com Microsoft 365$/ })).toHaveCount(0);
  await expect(page.getByText(/conta corporativa/)).toHaveCount(0);
});

test('config do Auth inacessível: falha fechado, nenhum botão corporativo', async ({ page }) => {
  await page.route('**/auth/v1/settings', async (route: Route) => {
    await route.abort('internetdisconnected');
  });
  const configTentada = page.waitForRequest('**/auth/v1/settings');
  await pularApresentacao(page);
  await configTentada;
  // Dá tempo de a falha ser processada (botão apareceria aqui se vazasse).
  await page.waitForTimeout(300);

  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Entrar com Google Workspace$/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Entrar com Microsoft 365$/ })).toHaveCount(0);
});

test('só o Google habilitado: aparece só o botão do Google', async ({ page }) => {
  await mockConfigAuth(page, { google: true, azure: false, email: true });
  await pularApresentacao(page);

  await expect(page.getByRole('button', { name: /Entrar com Google Workspace$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Entrar com Microsoft 365$/ })).toHaveCount(0);
  await expect(page.getByText(/Ou entre com a conta corporativa:/)).toBeVisible();
});

test('provedor desliga entre abrir a tela e o clique: barra com explicação, sem sair do app', async ({ page }) => {
  let googleLigado = true;
  await page.route('**/auth/v1/settings', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ external: { google: googleLigado, azure: false, email: true } }),
    });
  });
  let foiParaAuthorize = false;
  page.on('request', (req) => {
    if (req.url().includes('/auth/v1/authorize')) foiParaAuthorize = true;
  });
  await pularApresentacao(page);
  const botao = page.getByRole('button', { name: /Entrar com Google Workspace$/ });
  await expect(botao).toBeVisible();

  googleLigado = false;
  await botao.click();

  // Explicação dentro do app, botão some e ninguém cai no JSON cru.
  await expect(page.getByRole('alert')).toContainText(/ainda não foi habilitado/);
  await expect(botao).toHaveCount(0);
  expect(foiParaAuthorize).toBe(false);
  await expect(page).toHaveURL(/localhost:4173/);
});
