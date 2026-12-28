import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, irPara, nav, sair  } from './apoio-nav';

// v8.2 — Onda 2: aguardando solicitante (pausa SLA), SLA por empresa/OLA,
// fuso fixo, timeline 360º, ações em lote, tags e campos personalizados.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

async function entrarComo(page: Page, nome: string) {
  await entrarDemo(page, nome);
}

async function abrirChamado(page: Page, titulo: string) {
  await nav(page).getByRole('button', { name: /^Chamados/ }).click();
  await page.getByText(titulo).first().click();
  await expect(page.getByRole('heading', { name: titulo })).toBeVisible();
}

test('aguardando solicitante pausa o SLA e a resposta retoma', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await abrirChamado(page, 'Outlook não sincroniza e pede senha toda hora');
  await page.getByRole('button', { name: 'Aguardar solicitante' }).click();
  await expect(page.getByText(/Aguardando o solicitante\. O relógio do SLA está pausado/)).toBeVisible();
  await expect(page.getByText(/relógio pausado aguardando o solicitante/)).toBeVisible();

  await sair(page);
  await entrarComo(page, 'Fernanda Rocha');
  await page.getByText(/Outlook não sincroniza/).first().click();
  await expect(page.getByText(/Precisamos da sua resposta/)).toBeVisible();
  await expect(page.getByText(/prazo fica pausado/)).toBeVisible();
  await page.getByLabel(/Escrever mensagem/).fill('Testei aqui: continua pedindo senha a cada abertura.');
  await page.getByRole('button', { name: 'Enviar mensagem' }).click();
  await expect(page.getByText(/Sendo atendido/)).toBeVisible();
});

test('timeline 360º, tags e campo personalizado no detalhe', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await abrirChamado(page, 'Outlook não sincroniza e pede senha toda hora');

  await page.getByRole('button', { name: /Quem pediu: Fernanda Rocha/ }).click();
  await expect(page.getByText(/Vetor Contabilidade/).first()).toBeVisible();
  await expect(page.getByText('Contrato', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /Tags e campos/ }).click();
  await expect(page.locator('.tag-chip', { hasText: '#vip' })).toBeVisible();
  await page.getByLabel('Nova tag').fill('Fechamento');
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(page.getByText('#fechamento', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Impacto no trabalho')).toHaveValue('Minha equipe');
  await page.getByLabel('Local / sala').fill('Sala 204');
  await page.getByLabel('Local / sala').blur();
  await expect(page.getByText(/Local \/ sala atualizado/)).toBeVisible();
});

test('ações em lote na fila e filtro por tag', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await nav(page).getByRole('button', { name: /^Chamados/ }).click();
  await expect(page.getByText(/· #vip/)).toBeVisible();

  // Duas linhas que ainda não são "Baixa" (não depende da ordem da fila).
  const naoBaixa = page.locator('.tabela-fila tbody tr').filter({ has: page.locator('[data-label="Prioridade"]', { hasNotText: 'Baixa' }) });
  await naoBaixa.nth(0).getByLabel(/^Selecionar chamado CH-/).check();
  await naoBaixa.nth(1).getByLabel(/^Selecionar chamado CH-/).check();
  await expect(page.getByText(/2 selecionados/)).toBeVisible();
  await page.getByLabel('Prioridade em lote').selectOption('baixa');
  await page.getByRole('button', { name: 'Aplicar nos 2' }).click();
  await expect(page.getByText(/2 chamados alterados em lote/)).toBeVisible();

  await page.getByRole('button', { name: /Filtrar/ }).click();
  await page.getByLabel('Filtrar por tag').selectOption('vip');
  await page.getByRole('button', { name: /Ver 1 chamado/ }).click();
  await expect(page.getByText(/Outlook não sincroniza/)).toBeVisible();
});

test('configuração: SLA por empresa, aguardando e OLA num Salvar só; campos em casa própria', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Expediente e SLA');
  await expect(page.getByText(/fuso fixo de São Paulo/)).toBeVisible();

  await page.getByRole('button', { name: /SLA por empresa/ }).click();
  await page.getByLabel(/SLA de Clínica Vitta Saúde para prioridade Alta/).fill('2');
  await expect(page.getByRole('button', { name: 'Salvar SLA por empresa' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText(/Expediente e prazos salvos/)).toBeVisible();

  await page.getByRole('button', { name: /Aguardando solicitante/ }).click();
  await expect(page.getByLabel(/Lembrar após/)).toHaveValue('2');
  await expect(page.getByLabel(/Fechar sozinho após/)).toHaveValue('7');

  await page.getByRole('button', { name: /Meta interna entre equipes/ }).click();
  await expect(page.getByLabel(/Suporte N1 \(horas\)/)).toHaveValue('8');

  await irPara(page, 'Campos do chamado');
  await expect(page.getByRole('heading', { name: 'Campos do chamado' })).toBeVisible();
  await page.getByRole('button', { name: /Campos personalizados/ }).click();
  await expect(page.getByText('Impacto no trabalho')).toBeVisible();
});
