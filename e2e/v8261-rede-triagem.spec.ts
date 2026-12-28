import { expect, test } from '@playwright/test';
import { entrarDemo, nav } from './apoio-nav';

// v8.26.1 — print do dono (28/12/2026): campo Prioridade em "Crítica"
// (escolhida à mão) e o explicador dizendo "Por que Rede e prioridade
// média?". O resumo da triagem só cita o que ainda é sugestão, com o
// valor que está no campo.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await entrarDemo(page, 'Fernanda Rocha');
  await nav(page).getByRole('button', { name: /^Novo/ }).tap();
  await expect(page.getByLabel(/Título do problema/)).toBeVisible();
});

test('resumo da triagem acompanha os campos, sem prioridade velha', async ({ page }) => {
  await page.getByLabel(/Título do problema/).fill('Internet caindo toda hora');
  await page
    .getByLabel(/Descrição/)
    .fill('O wi-fi do setor cai toda hora e a internet fica instável desde cedo.');

  await page.getByRole('button', { name: /Detalhes \(opcional\)/ }).tap();
  const resumo = page.locator('.triagem-aviso summary');
  await expect(resumo).toHaveText(/Por que Rede e prioridade média\?/);

  // Escolheu Crítica à mão: o resumo para de falar da prioridade sugerida.
  await page.getByLabel(/Prioridade/).selectOption('critica');
  await expect(page.getByLabel(/Prioridade/)).toHaveValue('critica');
  await expect(resumo).toHaveText(/^Por que Rede\?$/);
});
