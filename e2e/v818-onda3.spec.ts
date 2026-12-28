import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, irPara, nav, nomeDoItem } from './apoio-nav';

// v8.18 — Onda 3 da maratona: busca global completa, detalhe do técnico
// (resolver e próximo, Ctrl+Enter, título da aba), avaliação sem atravessar
// três questionários, duplicado/impacto na abertura e filtro por equipe.
// Tudo na demonstração local, sem rede.

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
});

async function abrirBusca(page: Page) {
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Busca rápida' })).toBeVisible();
  return page.getByLabel(/Buscar chamados, artigos e configurações/);
}

test('busca global acha por descrição/comentário/código sem hífen e lembra recentes', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  const campo = await abrirBusca(page);
  // Palavra que só existe no comentário do CH-1048.
  await campo.fill('cofre de credenciais');
  await expect(page.getByRole('option', { name: /CH-1048/ })).toBeVisible();
  // Código sem hífen.
  await campo.fill('ch1047');
  await expect(page.getByRole('option', { name: /CH-1047/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /Impressora do 2º andar/ })).toBeVisible();
  // Título da aba identifica o chamado.
  await expect(page).toHaveTitle(/CH-1047 · Impressora do 2º andar/);
  // Recentes: reabrir a busca mostra o que foi aberto há pouco.
  const campo2 = await abrirBusca(page);
  await expect(page.getByText('Abertos há pouco por você')).toBeVisible();
  await expect(page.getByRole('option', { name: /CH-1047/ })).toBeVisible();
  await campo2.press('Escape');
});

test('busca global: "ver todos" leva à fila com o termo aplicado', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  const campo = await abrirBusca(page);
  await campo.fill('nao');
  const verTodos = page.getByRole('button', { name: /Ver os \d+ chamados na fila/ });
  await expect(verTodos).toBeVisible();
  await verTodos.click();
  await expect(page.getByRole('heading', { name: 'Chamados' })).toBeVisible();
  await expect(page.getByLabel('Buscar chamados')).toHaveValue('nao');
});

test('detalhe: Ctrl+Enter envia comentário; resolver de Aberto e abrir o próximo', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  const campo = await abrirBusca(page);
  await campo.fill('ch1047');
  await expect(page.getByRole('option', { name: /CH-1047/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /Impressora do 2º andar/ })).toBeVisible();

  const resposta = page.getByLabel('Escrever comentário');
  await resposta.fill('Vou trocar o kit de roletes hoje à tarde.');
  await resposta.press('Control+Enter');
  await expect(page.getByText('Vou trocar o kit de roletes hoje à tarde.')).toBeVisible();

  // Resolver direto de "Aberto" (sem Iniciar antes) e já abrir o próximo.
  await page.getByRole('button', { name: 'Resolver', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Resolver chamado' });
  await modal.getByLabel(/Solução aplicada/).fill('Troquei o kit de roletes e imprimi 20 folhas sem atolar.');
  await modal.getByRole('button', { name: /Resolver e abrir o próximo/ }).click();
  // Saiu do CH-1047 para outro chamado ativo da fila.
  await expect(page.getByRole('heading', { name: /Impressora do 2º andar/ })).toBeHidden();
  await expect(page).not.toHaveTitle(/CH-1047/);
});

test('solicitante: "não resolveu" visível sem questionários; reabrir pede o motivo', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  // CH-1029 é dela e está resolvido.
  await page.getByRole('button', { name: /Ramal telefônico/ }).first().click();
  await expect(page.getByRole('heading', { name: 'O problema foi resolvido?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Não resolveu' })).toBeVisible();
  // NPS/CES não aparecem antes da nota principal.
  await expect(page.getByText('Mais duas perguntas rápidas')).toBeHidden();
  await page.getByRole('button', { name: 'Não resolveu' }).click();
  await page.getByLabel(/O que continua acontecendo/).fill('O ramal voltou a ficar sem tom hoje.');
  await page.getByRole('button', { name: 'Reabrir o chamado' }).click();
  await expect(page.getByText(/Reabrindo: O ramal voltou/)).toBeVisible();
});

test('solicitante: confirmar resolução em 1 toque fecha com registro', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  await page.getByRole('button', { name: /Ramal telefônico/ }).first().click();
  await page.getByRole('button', { name: 'Resolveu, obrigado' }).click();
  await page.getByRole('button', { name: 'Sim, concluir' }).click();
  await expect(page.getByText(/Obrigado por confirmar/)).toBeVisible();
});

test('novo chamado: aviso de duplicado parecido e impacto em linguagem simples', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  await nav(page).getByRole('button', { name: nomeDoItem('Novo chamado') }).click();
  await page.getByLabel(/Título do problema/).fill('Outlook não sincroniza e pede senha');
  await page.getByLabel(/Descrição/).fill('O Outlook fica pedindo a senha e não baixa e-mails novos desde cedo.');
  await expect(page.getByText(/Você já tem um chamado aberto parecido/)).toBeVisible();
  await expect(page.getByText(/CH-1048 · Outlook/)).toBeVisible();
  await page.getByRole('button', { name: 'É outro problema, continuar' }).click();
  await page.getByRole('radio', { name: 'Está parando sua equipe' }).click();
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('heading', { name: 'Outlook não sincroniza e pede senha' })).toBeVisible();
  await expect(page.getByText(/Impacto informado por quem abriu: está parando sua equipe/)).toBeVisible();
});

test('fila: filtro por equipe na lista principal', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  await irPara(page, 'Chamados');
  await page.getByRole('button', { name: /Filtrar/ }).click();
  await page.getByLabel('Filtrar por equipe').selectOption({ label: 'Infraestrutura' });
  // CH-1047 é Impressora (Suporte N1): some; sobra só a fila de Infra.
  await expect(page.getByText('CH-1047')).toBeHidden();
  await page.getByRole('button', { name: /Ver \d+ chamados?/ }).click();
});
