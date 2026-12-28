import { expect, test } from '@playwright/test';
import { abrirConta, entrarDemo, irPara, nav } from './apoio-nav';

// Onda 2 do sprint (v8.24): uma casa para cada configuração e linguagem
// simples restante para quem pede ajuda.

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('busca rápida acha configuração pelo nome e pelo sinônimo', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();

  await page.keyboard.press('Control+k');
  await page.getByLabel(/Buscar chamados, artigos e configurações/).fill('retenção');
  const opcao = page.getByRole('option').filter({ hasText: 'Retenção de dados' });
  await expect(opcao).toBeVisible();
  await opcao.click();
  await expect(page.getByRole('heading', { name: 'Retenção de dados' })).toBeVisible();
  await expect(page).toHaveURL(/#\/retencao$/);

  await page.keyboard.press('Control+k');
  await page.getByLabel(/Buscar chamados, artigos e configurações/).fill('mfa');
  await page.getByRole('option').filter({ hasText: 'Segurança da conta' }).click();
  await expect(page.getByRole('heading', { name: 'Segurança da conta' })).toBeVisible();
});

test('página de status interna tem link próprio e sobrevive ao recarregar', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  await irPara(page, 'Página de status');
  await expect(page).toHaveURL(/#\/pagina-status$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Página de status|Status/ }).first()).toBeVisible();
  await expect(page).toHaveURL(/#\/pagina-status$/);
});

test('menu da conta sem tema/instalar duplicados; casas são Perfil e Aplicativo', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  const menu = await abrirConta(page);
  await expect(menu.getByRole('menuitem', { name: /^Usar tema/ })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: /Instalar o app/ })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: 'Meu perfil' }).click();
  await expect(page.getByRole('heading', { name: 'Aparência' })).toBeVisible();
  await irPara(page, 'Aplicativo');
  await expect(page.getByRole('heading', { name: 'Aplicativo', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Instalar neste aparelho' })).toBeVisible();
});

test('solicitante: detalhe em linguagem simples, sem jargão no histórico', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  await page.getByText(/Outlook não sincroniza/).first().click();
  await expect(page.getByRole('heading', { name: /Outlook não sincroniza/ })).toBeVisible();
  await expect(page.getByText(/SLA|status alterado|comentário/i)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Enviar mensagem' })).toBeVisible();
  const menu = await abrirConta(page);
  await expect(menu.getByRole('menuitem', { name: 'Chat com a TI' })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: 'Meus equipamentos' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(nav(page).getByRole('button', { name: 'Ajuda' })).toBeVisible();
});
