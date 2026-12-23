import { expect, test } from '@playwright/test';
import { abrirConta, irPara } from './apoio-nav';

// Regressões da rodada 2: impressão (PDF em branco), foco do Ctrl+K e
// confirmação destrutiva sem foco inicial no botão de confirmar.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: /Alex Ribeiro/ }).click();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
});

test('impressão: relatórios personalizados visíveis no modo print (não sai em branco)', async ({ page }) => {
  await irPara(page, 'Relatórios personalizados');
  await expect(page.getByRole('heading', { name: 'Relatórios personalizados' })).toBeVisible();
  const folha = page.getByTestId('previa-relatorio');
  await expect(folha).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  const visibilidade = await folha.evaluate((el) => getComputedStyle(el).visibility);
  expect(visibilidade).toBe('visible');
  const textoVisivel = await folha.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let total = 0;
    while (walker.nextNode()) {
      const pai = walker.currentNode.parentElement;
      if (pai && getComputedStyle(pai).visibility === 'visible') total += walker.currentNode.textContent?.trim().length ?? 0;
    }
    return total;
  });
  expect(textoVisivel).toBeGreaterThan(50);
  const pdf = await page.pdf({ format: 'A4' });
  expect(pdf.length).toBeGreaterThan(3000);
});

test('impressão: folha do dashboard visível no modo print', async ({ page }) => {
  // v8: gráficos, exportar e relatório moram na seção recolhida de Hoje.
  await page.getByRole('button', { name: 'Ver números e gráficos' }).click();
  await page.getByRole('button', { name: 'Relatório do período' }).click();
  const folha = page.locator('.relatorio-folha');
  await expect(folha).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  expect(await folha.evaluate((el) => getComputedStyle(el).visibility)).toBe('visible');
});

test('Ctrl+K abre a busca com foco no campo e digitar busca', async ({ page }) => {
  await page.keyboard.press('Control+k');
  const campo = page.getByLabel('Buscar chamados e artigos');
  await expect(campo).toBeFocused();
  await page.keyboard.type('outlook');
  await expect(page.getByRole('listbox').getByRole('option').first()).toBeVisible();
});

test('restaurar exemplos pede confirmação e o foco não cai no confirmar', async ({ page }) => {
  const menu = await abrirConta(page);
  await menu.getByRole('menuitem', { name: 'Restaurar dados de exemplo' }).click();
  await expect(page.getByRole('dialog', { name: /Restaurar dados de exemplo/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
});
