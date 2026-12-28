import { expect, test, type Page } from '@playwright/test';
import { entrarDemo } from './apoio-nav';

// 8.23 — anexos PDF e log na demonstração: cartão de arquivo (nunca <img>
// quebrado), persistência no navegador e recusas honestas (HTML disfarçado
// de log e teto menor da demo). A conta real usa o mesmo cliente contra o
// bucket privado (v22); aqui não há sessão real, então o Storage não é
// exercitado — limite declarado, não simulado.

const PDF_MINIMO = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  'utf8',
);

async function abrirNovoChamadoComAnexo(page: Page) {
  await entrarDemo(page, 'Alex Ribeiro');
  await page.getByRole('button', { name: 'Novo chamado', exact: true }).first().click();
  await page.getByLabel(/Título do problema/).fill('Erro ao gerar relatório mensal');
  await page
    .getByLabel(/Descrição/)
    .fill('O relatório fecha com erro no meio e não gera o arquivo final para o financeiro.');
  const detalhes = page.getByRole('button', { name: /Detalhes \(opcional\)/ });
  if ((await detalhes.getAttribute('aria-expanded')) !== 'true') await detalhes.click();
  await expect(page.getByText('Imagem, PDF ou log, até 5 MB cada')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('anexa PDF e log na demo, vê o cartão e o chamado guarda os dois', async ({ page }) => {
  await abrirNovoChamadoComAnexo(page);
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'relatorio-erro.pdf', mimeType: 'application/pdf', buffer: PDF_MINIMO },
    { name: 'app.log', mimeType: 'text/plain', buffer: Buffer.from('2026-12-27 ERRO conexão recusada\n') },
  ]);

  // Cartão de arquivo com nome, tipo/tamanho e ação — nada de imagem quebrada.
  await expect(page.getByText('relatorio-erro.pdf')).toBeVisible();
  await expect(page.getByText(/PDF · \d+ B/)).toBeVisible();
  await expect(page.getByText('app.log')).toBeVisible();
  await expect(page.getByText(/Texto · \d+ B/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Baixar relatorio-erro.pdf' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Baixar app.log' })).toBeVisible();

  await page.getByRole('button', { name: 'Abrir chamado' }).click();
  await expect(page.getByRole('heading', { name: 'Erro ao gerar relatório mensal' })).toBeVisible();
  await expect(page.getByText('relatorio-erro.pdf')).toBeVisible();
  await expect(page.getByText('app.log')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Baixar relatorio-erro.pdf' })).toBeVisible();

  // Persistiu neste navegador: recarregar mantém os cartões.
  await page.reload();
  await expect(page.getByText('relatorio-erro.pdf')).toBeVisible();
  await expect(page.getByText('app.log')).toBeVisible();
});

test('HTML disfarçado de log e PDF falso são recusados com mensagem clara', async ({ page }) => {
  await abrirNovoChamadoComAnexo(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: 'erro.log',
    mimeType: 'text/plain',
    buffer: Buffer.from('<!DOCTYPE html><html><script>alert(1)</script></html>'),
  });
  await expect(page.getByRole('alert').filter({ hasText: 'erro.log' })).toContainText('não é um log/texto de verdade');

  await page.locator('input[type="file"]').setInputFiles({
    name: 'relatorio.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('texto renomeado para pdf, sem assinatura nenhuma aqui'),
  });
  await expect(page.getByRole('alert').filter({ hasText: 'relatorio.pdf' })).toContainText('não é um PDF de verdade');
});

test('na demonstração, PDF/log acima de 1 MB é recusado dizendo o teto real', async ({ page }) => {
  await abrirNovoChamadoComAnexo(page);
  await page.locator('input[type="file"]').setInputFiles({
    name: 'grande.log',
    mimeType: 'text/plain',
    buffer: Buffer.alloc(1_100_000, 'a'),
  });
  const alerta = page.getByRole('alert').filter({ hasText: 'grande.log' });
  await expect(alerta).toContainText('Na demonstração, PDF e log vão até 1,0 MB');
  await expect(alerta).toContainText('Na conta real, até 5 MB');
});
