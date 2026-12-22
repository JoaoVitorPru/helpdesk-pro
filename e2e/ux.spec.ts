import { expect, test, type Page } from '@playwright/test';

// Pacote de UX: quadro (via alternativa acessível, sem drag HTML5), ações rápidas,
// notificações e confirmação ao fechar. Usa os dados de exemplo (seed).

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

async function entrarComoTecnico(page: Page) {
  await page.getByRole('button', { name: /João Prudencio/ }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

async function irParaChamados(page: Page) {
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('button', { name: /^Chamados/ }).click();
  await expect(page.getByRole('heading', { name: 'Chamados', exact: true })).toBeVisible();
}

test('login mostra a proposta de valor e os números da demonstração', async ({ page }) => {
  const numeros = page.getByRole('definition').first();
  await expect(page.getByText('Chamados resolvidos')).toBeVisible();
  await expect(page.getByText('SLA cumprido')).toBeVisible();
  await expect(numeros).toHaveText(/\d/);
  await expect(page.getByRole('button', { name: /Fernanda Rocha/ })).toBeVisible();
});

test('quadro: alterna para Quadro e move cartão pelo botão acessível; preferência persiste', async ({ page }) => {
  await entrarComoTecnico(page);
  await irParaChamados(page);
  await page.getByRole('button', { name: 'Quadro' }).click();

  const aberto = page.getByRole('region', { name: /^Aberto/ });
  const emAtendimento = page.getByRole('region', { name: /^Em atendimento/ });
  await expect(aberto.getByRole('article', { name: /CH-1047/ })).toBeVisible();

  await aberto.getByRole('button', { name: 'Mover CH-1047 para Em atendimento' }).click();
  await expect(emAtendimento.getByRole('article', { name: /CH-1047/ })).toBeVisible();
  await expect(aberto.getByRole('article', { name: /CH-1047/ })).toHaveCount(0);
  await expect(page.getByText('CH-1047: status alterado para Em atendimento.')).toBeVisible();

  // Mover não abre o detalhe.
  await expect(page.getByRole('heading', { name: 'Chamados', exact: true })).toBeVisible();

  await page.reload();
  await irParaChamados(page);
  await expect(page.getByRole('button', { name: 'Quadro' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: /^Em atendimento/ }).getByRole('article', { name: /CH-1047/ })).toBeVisible();
});

test('quadro: mover para Fechado pede confirmação e cancelar mantém o status', async ({ page }) => {
  await entrarComoTecnico(page);
  await page.keyboard.press('2');
  const resolvido = page.getByRole('region', { name: /^Resolvido/ });
  await resolvido.getByRole('button', { name: 'Mover CH-1043 para Fechado' }).click();

  const dialogo = page.getByRole('dialog', { name: 'Fechar chamado?' });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialogo).toHaveCount(0);
  await expect(resolvido.getByRole('article', { name: /CH-1043/ })).toBeVisible();

  await resolvido.getByRole('button', { name: 'Mover CH-1043 para Fechado' }).click();
  await page.getByRole('dialog', { name: 'Fechar chamado?' }).getByRole('button', { name: 'Fechar chamado' }).click();
  await expect(page.getByRole('region', { name: /^Fechado/ }).getByRole('article', { name: /CH-1043/ })).toBeVisible();
});

test('fila: ação rápida assumir e avançar sem abrir o detalhe', async ({ page }) => {
  await entrarComoTecnico(page);
  await page.keyboard.press('1');
  const linha = page.getByRole('row', { name: /CH-1047/ });

  await linha.getByRole('button', { name: 'Assumir chamado CH-1047' }).click();
  await expect(page.getByText('CH-1047 atribuído a você.')).toBeVisible();
  await expect(linha.getByRole('button', { name: 'Assumir chamado CH-1047' })).toHaveCount(0);
  await expect(linha).toContainText('João Prudencio');

  await linha.getByRole('button', { name: 'Iniciar atendimento: CH-1047' }).click();
  await expect(linha).toContainText('Em atendimento');
  await expect(page.getByRole('heading', { name: 'Chamados', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Voltar para chamados' })).toHaveCount(0);
});

test('fila: fechar pela ação rápida pede confirmação', async ({ page }) => {
  await entrarComoTecnico(page);
  await irParaChamados(page);
  const linha = page.getByRole('row', { name: /CH-1043/ });
  await linha.getByRole('button', { name: 'Fechar chamado: CH-1043' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Fechar chamado?' });
  await expect(dialogo).toContainText('CH-1043');
  await dialogo.getByRole('button', { name: 'Fechar chamado' }).click();
  await expect(linha).toContainText('Fechado');
  await expect(page.getByText('CH-1043: status alterado para Fechado.')).toBeVisible();
});

test('detalhe: fechar chamado pede confirmação', async ({ page }) => {
  await entrarComoTecnico(page);
  await irParaChamados(page);
  await page.getByRole('row', { name: /CH-1043/ }).click();
  await page.getByRole('button', { name: 'Fechar chamado' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Fechar chamado?' });
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('button', { name: 'Fechar chamado' })).toBeVisible();
  await page.getByRole('button', { name: 'Fechar chamado' }).click();
  await page.getByRole('dialog', { name: 'Fechar chamado?' }).getByRole('button', { name: 'Fechar chamado' }).click();
  await expect(page.getByRole('button', { name: 'Reabrir chamado' })).toBeVisible();
});

test('sininho: abre notificações, marca todas como lidas e navega ao chamado', async ({ page }) => {
  await entrarComoTecnico(page);
  const sino = page.getByRole('button', { name: /^Notificações/ });
  await expect(sino).toHaveAccessibleName(/não lidas?/);
  await sino.click();

  const painel = page.getByRole('dialog', { name: 'Notificações' });
  await expect(painel).toBeVisible();
  await expect(painel.getByText(/SLA (em risco|vencido)/).first()).toBeVisible();

  await painel.getByRole('button', { name: 'Marcar todas como lidas' }).click();
  await expect(sino).toHaveAccessibleName('Notificações');

  await painel.getByRole('listitem').first().getByRole('button').click();
  await expect(page.getByRole('button', { name: 'Voltar para chamados' })).toBeVisible();

  // Lidas persistem por usuário.
  await page.reload();
  await expect(page.getByRole('button', { name: /^Notificações/ })).toHaveAccessibleName('Notificações');
});

test('atalhos 1/2 aparecem na ajuda', async ({ page }) => {
  await entrarComoTecnico(page);
  await page.keyboard.press('?');
  const ajuda = page.getByRole('dialog', { name: 'Atalhos de teclado' });
  await expect(ajuda.getByText('Chamados em quadro (kanban)')).toBeVisible();
  await expect(ajuda.getByText('Chamados em lista')).toBeVisible();
});
