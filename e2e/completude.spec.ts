import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('PWA: manifest, ícones e service worker publicados', async ({ page, request }) => {
  const manifest = await request.get('/manifest.webmanifest');
  expect(manifest.ok()).toBeTruthy();
  const dados = await manifest.json();
  expect(dados.short_name).toBe('HelpDesk Pro');
  expect(dados.display).toBe('standalone');
  expect(dados.icons.length).toBeGreaterThanOrEqual(3);

  for (const caminho of ['/sw.js', '/icones/icone-192.png', '/icones/icone-512.png', '/icones/apple-touch-icon.png']) {
    const resposta = await request.get(caminho);
    expect(resposta.ok(), caminho).toBeTruthy();
  }

  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
});

test('relatório do período abre a folha imprimível com indicadores', async ({ page }) => {
  await page.getByRole('button', { name: /Alex Ribeiro/ }).click();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  // v8: gráficos, exportar e relatório moram na seção recolhida de Hoje.
  await page.getByRole('button', { name: 'Ver números e gráficos' }).click();
  await page.getByRole('button', { name: 'Relatório do período' }).click();

  await expect(page.getByRole('dialog', { name: /Relatório/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Indicadores' })).toBeVisible();
  await expect(page.getByText('Tempo médio de resolução').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Imprimir \/ salvar em PDF/ })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /Relatório/ })).toHaveCount(0);
});

test('escalonamento automático sobe chamado alta parado e registra no histórico', async ({ page }) => {
  await page.getByRole('button', { name: /Alex Ribeiro/ }).click();
  await expect(page.getByText(/Escalonamento automático: .*CH-1039/)).toBeVisible();

  await page.getByRole('button', { name: /^Chamados/ }).first().click();
  await page.getByText(/Tela azul ao conectar o segundo monitor/).first().click();
  await expect(page.getByRole('heading', { name: 'Tela azul ao conectar o segundo monitor' })).toBeVisible();
  await page.getByRole('button', { name: /^Histórico/ }).click();
  await expect(page.getByText(/Escalonamento automático: prioridade alterada de Alta para Crítica/)).toBeVisible();
});

test('sugestão de resposta preenche o comentário a partir da base', async ({ page }) => {
  await page.getByRole('button', { name: /Alex Ribeiro/ }).click();
  await page.getByRole('button', { name: /^Chamados/ }).first().click();
  await page.getByText(/Outlook não sincroniza/).first().click();
  await expect(page.getByRole('heading', { name: /Outlook não sincroniza/ })).toBeVisible();

  const sugerir = page.getByRole('button', { name: 'Sugerir resposta' });
  await expect(sugerir).toBeVisible();
  await sugerir.click();

  const campo = page.getByPlaceholder(/Responder como/);
  await expect(campo).toHaveValue(/Olá, Fernanda/);
  await expect(campo).toHaveValue(/1\./);
  await expect(campo).toHaveValue(/Alex Ribeiro/);
});
