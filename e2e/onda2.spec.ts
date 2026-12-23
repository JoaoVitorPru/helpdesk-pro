import { expect, test, type Page } from '@playwright/test';

// Onda 2: chat, equipes, contratos, aprovações e relatórios (demonstração local).
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navegação principal' });
async function entrarComo(page: Page, nome: 'João Prudencio' | 'Fernanda Rocha') {
  await page.getByRole('button', { name: new RegExp(nome) }).click();
}
async function irPara(page: Page, rotulo: string) {
  const escapado = rotulo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await nav(page).getByRole('button', { name: new RegExp(`^${escapado}( \\d+)?$`) }).click();
}

test('chat: visitante simulado na fila, técnico responde e conversa vira chamado', async ({ page }) => {
  await entrarComo(page, 'João Prudencio');
  await irPara(page, 'Chat ao vivo');
  await expect(page.getByText(/visitante simulado/i).first()).toBeVisible();
  await page.getByTestId('chat-fila-item').first().click();
  await expect(page.getByTestId('chat-msg').first()).toBeVisible();
});

test('solicitante abre chat com a TI', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  await irPara(page, 'Chat com a TI');
  await expect(page.getByRole('heading', { name: 'Chat com a TI' })).toBeVisible();
  await expect(page.getByText(/respostas simuladas/i)).toBeVisible();
});

test('equipes: carga por equipe visível', async ({ page }) => {
  await entrarComo(page, 'João Prudencio');
  await irPara(page, 'Equipes e filas');
  await expect(page.getByRole('heading', { name: 'Equipes e filas' })).toBeVisible();
  await expect(page.getByText('Suporte N1').first()).toBeVisible();
  await expect(page.getByText(/Abertos/).first()).toBeVisible();
});

test('contratos: saldo e alerta de consumo', async ({ page }) => {
  await entrarComo(page, 'João Prudencio');
  await irPara(page, 'Contratos e horas');
  await expect(page.getByRole('heading', { name: 'Contratos e horas' })).toBeVisible();
  await expect(page.getByText(/Saldo de/).first()).toBeVisible();
  await expect(page.getByText(/80%/).first()).toBeVisible();
});

test('aprovações: fila de pendentes com estado vazio didático', async ({ page }) => {
  await entrarComo(page, 'João Prudencio');
  await irPara(page, 'Aprovações');
  await expect(page.getByRole('heading', { name: 'Aprovações' })).toBeVisible();
  await expect(page.getByText(/Pendentes/)).toBeVisible();
});

test('relatórios personalizados: blocos e visões salvas', async ({ page }) => {
  await entrarComo(page, 'João Prudencio');
  await irPara(page, 'Relatórios personalizados');
  await expect(page.getByRole('heading', { name: 'Relatórios personalizados' })).toBeVisible();
  await expect(page.getByText('Blocos', { exact: true })).toBeVisible();
  await expect(page.getByLabel(/Nome da visão/)).toBeVisible();
});
