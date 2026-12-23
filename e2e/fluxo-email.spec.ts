import { expect, test } from '@playwright/test';

// Etapas fora do app (v7.4): link de e-mail expirado e recuperação de senha.

test('link de confirmação expirado mostra explicação e reenvio', async ({ page }) => {
  await page.goto('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  await expect(page.getByRole('heading', { name: 'Este link expirou' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reenviar e-mail de confirmação' })).toBeVisible();
});

test('esqueci minha senha abre o pedido de link de recuperação', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const esqueci = page.getByRole('button', { name: 'Esqueci minha senha' });
  test.skip(!(await esqueci.count()), 'conta real não configurada neste build');
  await esqueci.click();
  await expect(page.getByRole('button', { name: 'Enviar link de recuperação' })).toBeVisible();
  await expect(page.getByText(/enviamos um link para criar uma nova senha/)).toBeVisible();
});

test('senha pode ser mostrada e ocultada no login', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const mostrar = page.getByRole('button', { name: 'Mostrar senha' });
  test.skip(!(await mostrar.count()), 'conta real não configurada neste build');
  await mostrar.click();
  await expect(page.getByRole('button', { name: 'Ocultar senha' })).toBeVisible();
});
