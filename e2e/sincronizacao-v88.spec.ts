import { expect, test } from '@playwright/test';
import { entrarDemo, irPara  } from './apoio-nav';

// Onda 1 (v8.8): a demonstração continua 100% local — navegar/editar nos
// cadastros v16 na demo não cria outbox, não grava base de sincronização
// e não chama o Supabase. A sincronização só existe na conta real.
// Única leitura permitida: na tela de login (antes da demo), o app lê a
// config pública do Auth (/auth/v1/settings) para saber se algum provedor
// SSO está habilitado (8.18.1) — nenhum dado da demo sai do navegador.
test.beforeEach(async ({ page }) => {
  // Config pública do Auth mockada (provedores SSO desligados): sem isso o
  // teste dependeria da rede real para a leitura do /auth/v1/settings.
  await page.route('**/auth/v1/settings', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ external: { google: false, azure: false, email: true } }),
    });
  });
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('demo: cadastros v16 não enfileiram sincronização nem chamam o banco', async ({ page }) => {
  const chamadasBanco: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('supabase.co')) chamadasBanco.push(req.url());
  });

  await entrarDemo(page, 'Alex Ribeiro');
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
  expect(chamadasBanco.filter((u) => !u.includes('/auth/v1/settings'))).toEqual([]);
});

test('demo: telas dos cadastros v16 abrem sem erro de console', async ({ page }) => {
  const erros: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') erros.push(msg.text());
  });
  page.on('pageerror', (erro) => erros.push(String(erro)));

  await entrarDemo(page, 'Alex Ribeiro');
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();

  for (const tela of ['Equipes e filas', 'Ativos', 'Catálogo de serviços', 'Contratos e horas', 'Macros']) {
    await irPara(page, tela);
    await expect(page.getByRole('heading', { name: new RegExp(tela.split(' ')[0]) }).first()).toBeVisible();
  }
  expect(erros).toEqual([]);
});
