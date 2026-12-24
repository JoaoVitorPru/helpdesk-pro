import { expect, test, type Page } from '@playwright/test';
import { irPara, nav, sair } from './apoio-nav';

// Onda 1: roteamento, presença, nota interna/@menção/seguidores, merge/split/pai-filho.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

async function entrarComo(page: Page, nome: string) {
  await page.getByRole('button', { name: new RegExp(nome) }).click();
}

async function abrirChamado(page: Page, titulo: string) {
  await nav(page).getByRole('button', { name: /^Chamados/ }).click();
  await page.getByText(titulo).first().click();
  await expect(page.getByRole('heading', { name: titulo })).toBeVisible();
}

test('nota interna com @menção não vaza para a solicitante', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await abrirChamado(page, 'Outlook não sincroniza e pede senha toda hora');
  await page.getByRole('button', { name: 'Nota interna', exact: true }).click();
  await expect(page.getByText('Só a equipe vê. Use @Nome para chamar um colega.')).toBeVisible();
  await page.getByLabel('Escrever nota interna').fill('@Beatriz Santos já vi isso: é o token expirado, não conta para a Fernanda ainda.');
  await page.getByRole('button', { name: 'Salvar nota interna' }).click();
  await expect(page.getByText(/token expirado/)).toBeVisible();
  await expect(page.getByText(/nota interna \(só a equipe vê\)/)).toBeVisible();

  await sair(page);
  await entrarComo(page, 'Fernanda Rocha');
  await page.getByText(/Outlook não sincroniza/).first().click();
  await expect(page.getByRole('heading', { name: /Outlook não sincroniza/ })).toBeVisible();
  await expect(page.getByText(/token expirado/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Nota interna', exact: true })).toHaveCount(0);
});

test('seguidores/CC e organizar: dividir cria filho vinculado', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await abrirChamado(page, 'Outlook não sincroniza e pede senha toda hora');
  await page.getByRole('button', { name: /Seguidores \(CC\)/ }).click();
  await page.getByLabel('Adicionar seguidor').selectOption('Beatriz Santos');
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remover Beatriz Santos dos seguidores' })).toBeVisible();

  await page.getByRole('button', { name: /Organizar chamado/ }).click();
  await page.getByLabel('Título do chamado novo (dividir)').fill('Revisar a caixa compartilhada do financeiro');
  await page.getByRole('button', { name: 'Dividir', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Revisar a caixa compartilhada do financeiro' })).toBeVisible();
  const organizar = page.getByRole('button', { name: /Organizar chamado/ });
  if ((await organizar.getAttribute('aria-expanded')) !== 'true') await organizar.click();
  await expect(page.getByText(/Filho de/)).toBeVisible();
  await expect(page.getByRole('button', { name: /CH-1048 — Outlook/ })).toBeVisible();
});

test('distribuição automática ligada atribui chamado novo e explica', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Equipes e filas');
  await expect(page.getByRole('heading', { name: 'Distribuição automática' })).toBeVisible();
  await page.getByLabel('Distribuir automaticamente').check();
  await page.getByRole('button', { name: 'Salvar distribuição' }).click();

  await nav(page).getByRole('button', { name: /^Chamados/ }).click();
  await page.getByRole('button', { name: 'Novo chamado', exact: true }).first().click();
  await page.getByLabel(/Título do problema/).fill('Teclado sem fio não conecta mais');
  await page.getByLabel(/Descrição/).fill('Troquei a pilha e mesmo assim o teclado não conecta no computador da recepção.');
  await page.getByRole('button', { name: 'Abrir chamado' }).click();
  await expect(page.getByRole('heading', { name: 'Teclado sem fio não conecta mais' })).toBeVisible();
  await expect(page.getByText(/distribuído para/)).toBeVisible();
});

test('presença: outra aba no mesmo chamado gera aviso de colisão', async ({ page, context }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await abrirChamado(page, 'Outlook não sincroniza e pede senha toda hora');

  const outra = await context.newPage();
  await outra.goto('/');
  // A aba nova herda a sessão do Alex (mesmo navegador): sai e entra como Beatriz.
  await sair(outra);
  await entrarComo(outra, 'Beatriz Santos');
  await abrirChamado(outra, 'Outlook não sincroniza e pede senha toda hora');

  await expect(page.getByText(/Beatriz Santos está vendo este chamado agora/)).toBeVisible({ timeout: 10_000 });
  await outra.close();
});
