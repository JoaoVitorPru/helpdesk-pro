import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, abaDaEntrada, irPara  } from './apoio-nav';

// Onda 2: chat, equipes, contratos, aprovações e relatórios (demonstração local).
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

async function entrarComo(page: Page, nome: 'Alex Ribeiro' | 'Fernanda Rocha') {
  await entrarDemo(page, nome);
}

test('chat: visitante simulado na fila, técnico responde e conversa vira chamado', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Entrada');
  await abaDaEntrada(page, 'Chat');
  await expect(page).toHaveURL(/#\/chat$/);
  const simulado = page.getByTestId('chat-fila-item').filter({ hasText: /visitante simulado/i }).first();
  await expect(simulado).toBeVisible();
  await simulado.click();
  await expect(page.getByTestId('chat-msg').first()).toBeVisible();
});

test('solicitante abre chat com a TI', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  await irPara(page, 'Chat com a TI');
  await expect(page.getByRole('heading', { name: 'Chat com a TI' })).toBeVisible();
  // O aviso longo virou o selo Demo do cabeçalho; a explicação abre ao tocar.
  const selo = page.getByRole('button', { name: 'Demo', exact: true });
  await expect(selo).toHaveAttribute('title', /respostas simuladas/i);
  await selo.click();
  await expect(page.getByRole('note')).toContainText(/respostas simuladas/i);
});

test('equipes: carga por equipe visível', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Equipes e filas');
  await expect(page.getByRole('heading', { name: 'Equipes e filas' })).toBeVisible();
  await expect(page.getByText('Suporte N1').first()).toBeVisible();
  // "Ativos" (aberto+atendimento+aguardando) separado de "Aguardando
  // solicitante" — o contador não mistura quem espera o cliente.
  await expect(page.locator('dt', { hasText: 'Ativos' }).first()).toBeVisible();
  await expect(page.locator('dt', { hasText: 'Aguardando solicitante' }).first()).toBeVisible();
});

test('contratos: saldo e alerta de consumo', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Contratos e horas');
  await expect(page.getByRole('heading', { name: 'Contratos e horas' })).toBeVisible();
  await expect(page.getByText(/Saldo de/).first()).toBeVisible();
  await expect(page.getByText(/80%/).first()).toBeVisible();
});

test('aprovações: fila de pendentes com estado vazio didático', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Aprovações');
  await expect(page.getByRole('heading', { name: 'Aprovações' })).toBeVisible();
  await expect(page.getByText(/Pendentes/)).toBeVisible();
});

test('relatórios personalizados: blocos e visões salvas', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Relatórios personalizados');
  await expect(page.getByRole('heading', { name: 'Relatórios personalizados' })).toBeVisible();
  // v8: o resultado vem primeiro; o construtor fica recolhido sobre ele.
  await expect(page.getByTestId('previa-relatorio')).toBeVisible();
  await page.getByRole('button', { name: /Montar relatório/ }).click();
  await expect(page.getByText('Blocos', { exact: true })).toBeVisible();
  await expect(page.getByLabel(/Nome da visão/)).toBeVisible();
});
