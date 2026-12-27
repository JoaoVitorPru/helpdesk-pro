import { expect, test } from '@playwright/test';
import { entrarDemo, nav, sair  } from './apoio-nav';

// Experiências separadas por papel, inclusive na demonstração:
// técnico gerencia a operação; solicitante só acompanha os próprios chamados.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('solicitante entra na tela dela, sem gestão e só com os próprios chamados', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');

  await expect(page.getByRole('heading', { name: /Fernanda/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Meus chamados' })).toBeVisible();
  // v8.14: a Início convida para a ação principal (pedido do dono no
  // celular) — um "Novo chamado" primário na tela, além do da navegação.
  await expect(nav(page).getByRole('button', { name: 'Novo chamado' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: 'Novo chamado', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Precisa de ajuda?' })).toBeVisible();
  // Sem números de resumo nem catálogo repetido na tela inicial.
  await expect(page.getByLabel('Resumo dos seus chamados')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Pedir algo para a TI' })).toHaveCount(0);

  // Nada de gestão: sem dashboard, sem fila geral, sem quadro.
  await expect(page.getByRole('button', { name: /Dashboard/ })).toHaveCount(0);
  await expect(nav(page).getByRole('button', { name: /^Hoje/ })).toHaveCount(0);
  await expect(nav(page).getByRole('button', { name: /^Entrada/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Chamados/ })).toHaveCount(0);
  await expect(page.getByText('Chamados ativos')).toHaveCount(0);
  await expect(page.getByText('Ranking de técnicos')).toHaveCount(0);

  // Só os chamados dela (2 no seed), nenhum de outra pessoa.
  await expect(page.getByTestId('sol-cartao')).toHaveCount(2);
  await expect(page.getByText('Outlook não sincroniza e pede senha toda hora')).toBeVisible();
  await expect(page.getByText('Impressora do 2º andar com atolamento constante')).toHaveCount(0);
  await expect(page.getByText('Sendo atendido')).toBeVisible();
});

test('solicitante acompanha, comenta e avalia sem poder mudar status', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');

  // Chamado em atendimento: acompanha e comenta, mas não gerencia.
  await page.getByTestId('sol-cartao').filter({ hasText: 'Outlook não sincroniza' }).click();
  await expect(page.getByText(/Sendo atendido\./)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Assumir' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Marcar como resolvido' })).toHaveCount(0);
  await expect(page.getByLabel('Técnico responsável')).toHaveCount(0);

  // Sem vocabulário interno na primeira dobra: SLA, prioridade e categoria ficam em "Detalhes do pedido".
  await expect(page.getByText(/SLA/)).toHaveCount(0);
  await expect(page.getByLabel('Prioridade')).toHaveCount(0);
  const detalhesPedido = page.getByRole('button', { name: 'Detalhes do pedido' });
  await expect(detalhesPedido).toHaveAttribute('aria-expanded', 'false');
  await detalhesPedido.click();
  await expect(page.getByText('Quem está cuidando')).toBeVisible();
  await expect(page.getByText('Prazo de atendimento')).toBeVisible();

  await page.getByPlaceholder(/Responder como/).fill('Continua pedindo a senha, obrigada!');
  await page.getByRole('button', { name: 'Enviar comentário' }).click();
  await expect(page.getByText('Continua pedindo a senha, obrigada!')).toBeVisible();

  await page.getByRole('button', { name: 'Voltar para meus chamados' }).click();
  await expect(page.getByRole('heading', { name: 'Meus chamados' })).toBeVisible();

  // Chamado concluído aguardando avaliação: avalia com 5 estrelas.
  const cartaoAvaliar = page.getByTestId('sol-cartao').filter({ hasText: 'Ramal telefônico' });
  await expect(cartaoAvaliar.getByText('Avalie o atendimento')).toBeVisible();
  await cartaoAvaliar.click();
  await page.getByRole('radio', { name: /5 estrelas/ }).click();
  await expect(page.getByText('5 de 5', { exact: true })).toBeVisible();
});

test('solicitante abre chamado novo e ele aparece em Meus chamados', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  await nav(page).getByRole('button', { name: 'Novo chamado' }).click();
  await page.getByLabel(/Título do problema/).fill('Planilha do financeiro não abre');
  await page
    .getByLabel(/Descrição/)
    .fill('Ao abrir a planilha de fechamento aparece erro e o Excel fecha sozinho.');
  await page.getByRole('button', { name: 'Abrir chamado' }).click();

  await expect(page.getByRole('heading', { name: 'Planilha do financeiro não abre' })).toBeVisible();
  await expect(page.getByText(/Aguardando atendimento\./)).toBeVisible();

  await page.getByRole('button', { name: 'Voltar para meus chamados' }).click();
  await expect(page.getByTestId('sol-cartao')).toHaveCount(3);
  await expect(page.getByText('Planilha do financeiro não abre')).toBeVisible();
});

test('técnico continua vendo a operação completa', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Chamados/ }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Meus chamados' })).toHaveCount(0);

  await page.getByRole('button', { name: /Chamados/ }).first().click();
  await expect(page.getByText('Impressora do 2º andar com atolamento constante')).toBeVisible();
});

test('trocar de perfil na demo mostra a outra experiência', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  await expect(page.getByRole('heading', { name: 'Meus chamados' })).toBeVisible();

  await sair(page);
  await expect(page.getByRole('button', { name: /Só quero conhecer/ })).toBeVisible();

  await entrarDemo(page, 'Alex Ribeiro');
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
});
