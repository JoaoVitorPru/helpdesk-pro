import { expect, test } from '@playwright/test';
import { entrarDemo, nav } from './apoio-nav';

// Desempenho medido no navegador (Onda 6, v8.29): 2.000 chamados na
// demonstração local, tempo de abrir a fila e de buscar. É máquina
// local, sem rede e sem Supabase — não mede latência do banco nem
// muitos usuários reais. Tetos largos: pegar regressão de ordem de
// grandeza, não brigar com máquina lenta. Os tempos vão para o
// relatório (docs/qualidade.md cita a rodada da onda).
test('fila com 2.000 chamados abre e busca sem travar', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await entrarDemo(page, 'Alex Ribeiro');
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();

  await page.evaluate(() => {
    const chave = 'helpdesk-pro-chamados-v1';
    const atuais = JSON.parse(localStorage.getItem(chave) ?? '[]') as Record<string, unknown>[];
    const modelo = atuais[0];
    const massa = Array.from({ length: 2000 }, (_, i) => ({
      ...modelo,
      id: `carga-${i}`,
      codigo: `CH-${5000 + i}`,
      titulo: i % 100 === 0 ? 'Impressora fiscal sem papel' : `Problema numero ${i}`,
      comentarios: [],
      historico: [],
    }));
    localStorage.setItem(chave, JSON.stringify(massa));
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();

  const inicioFila = Date.now();
  await nav(page).getByRole('button', { name: /^Chamados/ }).click();
  await expect(page.getByText('Mostrando 100 de 2000 chamados.')).toBeVisible();
  const msFila = Date.now() - inicioFila;
  process.stdout.write(`[desempenho] abrir fila 2000: ${msFila} ms\n`);
  expect(msFila).toBeLessThan(5_000);
  await expect(page.locator('tbody tr')).toHaveCount(100);

  const inicioBusca = Date.now();
  await page.getByLabel('Buscar chamados').fill('impressora fiscal');
  await expect(page.locator('tbody tr')).toHaveCount(20);
  const msBusca = Date.now() - inicioBusca;
  process.stdout.write(`[desempenho] buscar em 2000: ${msBusca} ms\n`);
  expect(msBusca).toBeLessThan(5_000);
});
