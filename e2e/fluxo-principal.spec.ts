import { expect, test } from '@playwright/test';
import { abrirConta, nav } from './apoio-nav';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('login demo abre o dashboard com métricas e satisfação', async ({ page }) => {
  await page.getByRole('button', { name: /Alex Ribeiro/ }).click();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  // v8: até 3 números em faixa de texto; o resto atrás de "Ver números e gráficos".
  const numeros = page.getByRole('region', { name: 'Números do período' });
  await expect(numeros).toContainText(/\d+\s*ativos?/);
  await expect(numeros).toContainText(/SLA cumprido/);
  await expect(numeros.locator('dd')).toHaveCount(3);
  await page.getByRole('button', { name: 'Ver números e gráficos' }).click();
  await expect(page.getByTestId('cartao-satisfacao')).toContainText('Satisfação média');
  // Selo de modo discreto e único.
  await expect(page.getByTitle(/Modo demonstração/)).toHaveText('Demo');
  await expect(page.getByTitle(/Modo demonstração/)).toBeVisible();
});

test('login oferece demonstração sem cadastro e conta real no Supabase', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Testar agora, sem cadastro' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Conta real no Supabase' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar com conta real' })).toBeVisible();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText(/confirmar o e-mail antes do primeiro acesso/)).toBeVisible();
  await page.getByRole('button', { name: /Fernanda Rocha/ }).click();
  // Solicitante cai na tela dela, não no dashboard de gestão.
  await expect(page.getByRole('heading', { name: 'Meus chamados' })).toBeVisible();
  await expect(page.getByTitle(/Modo demonstração/)).toHaveText('Demo');
  await expect(page.getByTitle(/Modo demonstração/)).toBeVisible();
});

test('fluxo completo: abrir chamado, comentar, atender e resolver', async ({ page }) => {
  await page.getByRole('button', { name: /Alex Ribeiro/ }).click();
  await page.getByRole('button', { name: 'Novo chamado', exact: true }).first().click();
  await page.getByLabel(/Título do problema/).fill('Monitor do financeiro sem imagem');
  await page
    .getByLabel(/Descrição/)
    .fill('O monitor apagou de repente, o cabo de energia está ligado e já troquei a tomada.');
  await page.getByRole('button', { name: 'Abrir chamado' }).click();

  await expect(page.getByRole('heading', { name: 'Monitor do financeiro sem imagem' })).toBeVisible();
  await page.getByPlaceholder(/Responder como/).fill('Vou verificar o cabo HDMI agora.');
  await page.getByRole('button', { name: 'Enviar comentário' }).click();
  await expect(page.getByText('Vou verificar o cabo HDMI agora.').first()).toBeVisible();

  await page.getByRole('button', { name: 'Iniciar atendimento' }).click();
  await expect(page.getByText('Em atendimento').first()).toBeVisible();
  await page.getByRole('button', { name: 'Marcar como resolvido' }).click();
  await expect(page.getByText('Resolvido').first()).toBeVisible();
});

test('base de conhecimento é pesquisável e sugere artigo no novo chamado', async ({ page }) => {
  await page.getByRole('button', { name: /Fernanda Rocha/ }).click();
  await nav(page).getByRole('button', { name: /^Ajuda/ }).click();
  await expect(page.getByRole('heading', { name: 'Base de conhecimento' })).toBeVisible();
  await page.getByPlaceholder(/Buscar/).fill('impressora');
  await expect(page.getByText('Impressora aparece como offline')).toBeVisible();

  await page.getByRole('heading', { name: 'Base de conhecimento' }).click();
  await page.keyboard.press('n');
  await page.getByLabel(/Título do problema/).fill('Impressora offline não imprime nada');
  await expect(page.getByText('Estes artigos podem resolver agora')).toBeVisible();
});

test('modo escuro alterna e persiste', async ({ page }) => {
  await page.getByRole('button', { name: /Alex Ribeiro/ }).click();
  const temaAntes = await page.evaluate(() => document.documentElement.dataset.tema ?? '');
  const menu = await abrirConta(page);
  await menu.getByRole('menuitem', { name: /tema (claro|escuro)/i }).click();
  const temaDepois = await page.evaluate(() => document.documentElement.dataset.tema ?? '');
  expect(temaDepois).not.toBe(temaAntes);
  await page.reload();
  const temaAposReload = await page.evaluate(() => document.documentElement.dataset.tema ?? '');
  expect(temaAposReload).toBe(temaDepois);
});

test('busca global com Ctrl+K encontra chamado', async ({ page }) => {
  await page.getByRole('button', { name: /Alex Ribeiro/ }).click();
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder(/Código, título/).fill('Outlook');
  await expect(page.getByText(/Outlook/).first()).toBeVisible();
});
