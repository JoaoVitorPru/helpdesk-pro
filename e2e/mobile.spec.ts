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
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  // Primeira dobra = fila prioritária; o vencido aparece na lista (sem alerta duplicado).
  const fila = page.getByRole('region', { name: 'Precisa de você agora' });
  await expect(fila.getByRole('listitem').first()).toContainText(/Vencido há/);
  await expect(page.getByRole('alert').filter({ hasText: /SLA vencido/ })).toHaveCount(0);

  // sem rolagem horizontal da página
  const rolagemLateral = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(rolagemLateral).toBeLessThanOrEqual(0);

  // O "Novo" central da barra inferior (no celular, Hoje não repete o botão no topo).
  await expect(page.getByRole('main').getByRole('button', { name: 'Novo chamado' })).toBeHidden();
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
  await expect(page.getByRole('heading', { name: 'Filtros', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Ver \d+ chamados/ }).tap();
  await expect(page.getByRole('heading', { name: 'Filtros', exact: true })).toBeHidden();

  // Linha vira bloco legível: sem rolagem lateral e ação com alvo de toque ≥ 44px.
  const rolagemLateral = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(rolagemLateral).toBeLessThanOrEqual(0);
  const acao = page.locator('tbody tr').first().getByRole('button').first();
  expect((await acao.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
});

test('mobile: quadro com chips de status', async ({ page }) => {
  await page.getByRole('button', { name: /Alex Ribeiro/ }).tap();
  await page.getByRole('button', { name: /Chamados/ }).last().tap();
  await page.getByRole('button', { name: /Quadro/ }).tap();
  const chip = page.getByRole('button', { name: /Em atendimento \d+/ }).first();
  await expect(chip).toBeVisible();
  await chip.tap();
  // Cartão enxuto (título, solicitante, SLA): o código fica no nome acessível do cartão.
  const coluna = page.getByRole('region', { name: /^Em atendimento/ });
  await expect(coluna.getByRole('article', { name: /^CH-\d+/ }).first()).toBeInViewport();
});

test('mobile: base de conhecimento com busca e lista de títulos', async ({ page }) => {
  await page.getByRole('button', { name: /Fernanda Rocha/ }).tap();
  await page.getByRole('button', { name: /^Ajuda/ }).tap();
  await expect(page.getByRole('heading', { name: 'Base de conhecimento' })).toBeVisible();
  await page.getByLabel('Buscar artigos').fill('impressora');
  await expect(page.getByText('Impressora aparece como offline')).toBeVisible();
});
