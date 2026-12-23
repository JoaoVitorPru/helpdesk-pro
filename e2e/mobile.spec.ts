import { expect, test } from '@playwright/test';
import { nav } from './apoio-nav';

// Fluxo principal no celular (390px, toque): navegação inferior,
// gaveta de filtros, quadro por chips e novo chamado pelo botão central.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('mobile: login, dashboard e navegação inferior com Novo central', async ({ page }) => {
  await page.getByRole('button', { name: /Alex Ribeiro/ }).tap();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText(/chamados com SLA vencido/)).toBeVisible();

  // sem rolagem horizontal da página
  const rolagemLateral = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(rolagemLateral).toBeLessThanOrEqual(0);

  // O "Novo" central da barra inferior (Hoje também tem o botão no topo).
  await nav(page).getByRole('button', { name: /^Novo/ }).tap();
  await expect(page.getByLabel(/Título do problema/)).toBeVisible();
});

test('mobile: fila com gaveta de filtros e ações rápidas', async ({ page }) => {
  await page.getByRole('button', { name: /Alex Ribeiro/ }).tap();
  await page.getByRole('button', { name: /Chamados/ }).last().tap();
  await expect(page.getByRole('heading', { name: 'Chamados' })).toBeVisible();

  // primeiro chamado visível sem rolar pelos filtros
  await expect(page.getByText(/CH-\d+/).first()).toBeVisible();

  await page.getByRole('button', { name: /Filtrar/ }).tap();
  await expect(page.getByRole('heading', { name: 'Filtros' })).toBeVisible();
  await page.getByRole('button', { name: /Ver \d+ chamados/ }).tap();
  await expect(page.getByRole('heading', { name: 'Filtros' })).toBeHidden();
});

test('mobile: quadro com chips de status', async ({ page }) => {
  await page.getByRole('button', { name: /Alex Ribeiro/ }).tap();
  await page.getByRole('button', { name: /Chamados/ }).last().tap();
  await page.getByRole('button', { name: /Quadro/ }).tap();
  const chip = page.getByRole('button', { name: /Em atendimento \d+/ }).first();
  await expect(chip).toBeVisible();
  await chip.tap();
  await expect(page.getByText(/CH-\d+/).first()).toBeVisible();
});

test('mobile: base de conhecimento com busca e chips roláveis', async ({ page }) => {
  await page.getByRole('button', { name: /Fernanda Rocha/ }).tap();
  await page.getByRole('button', { name: /^Ajuda/ }).tap();
  await expect(page.getByRole('heading', { name: 'Base de conhecimento' })).toBeVisible();
  await page.getByPlaceholder(/Buscar/).fill('impressora');
  await expect(page.getByText('Impressora aparece como offline')).toBeVisible();
});
