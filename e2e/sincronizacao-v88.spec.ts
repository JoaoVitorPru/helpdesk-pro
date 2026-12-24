import { expect, test } from '@playwright/test';
import { irPara } from './apoio-nav';

// Onda 1 (v8.8): a demonstração continua 100% local — navegar/editar nos
// cadastros v16 na demo não cria outbox, não grava base de sincronização
// e não chama o Supabase. A sincronização só existe na conta real.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('demo: cadastros v16 não enfileiram sincronização nem chamam o banco', async ({ page }) => {
  const chamadasBanco: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('supabase.co')) chamadasBanco.push(req.url());
  });

  await page.getByRole('button', { name: /Alex Ribeiro/ }).click();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();

  await irPara(page, 'Macros');
  await expect(page.getByRole('heading', { name: /Macros/ }).first()).toBeVisible();
  await irPara(page, 'Ativos');
  await expect(page.getByRole('heading', { name: /Ativos/ }).first()).toBeVisible();

  const chavesSync = await page.evaluate(() =>
    Object.keys(localStorage).filter(
      (k) => k.startsWith('helpdesk-pro-outbox') || k.startsWith('helpdesk-pro-base-sync'),
    ),
  );
  expect(chavesSync).toEqual([]);
  expect(chamadasBanco).toEqual([]);
});

test('demo: telas dos cadastros v16 abrem sem erro de console', async ({ page }) => {
  const erros: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') erros.push(msg.text());
  });
  page.on('pageerror', (erro) => erros.push(String(erro)));

  await page.getByRole('button', { name: /Alex Ribeiro/ }).click();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();

  for (const tela of ['Equipes e filas', 'Ativos', 'Catálogo de serviços', 'Contratos e horas', 'Macros']) {
    await irPara(page, tela);
    await expect(page.getByRole('heading', { name: new RegExp(tela.split(' ')[0]) }).first()).toBeVisible();
  }
  expect(erros).toEqual([]);
});
