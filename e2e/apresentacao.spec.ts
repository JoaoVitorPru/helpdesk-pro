import { expect, test } from '@playwright/test';
import { entrarDemo, pularApresentacao, sair } from './apoio-nav';

// Apresentação de boas-vindas (8.19): três slides passo a passo antes do
// cadastro, só para quem chega novo. Quem já viu, quem já tem conta e
// quem vem de link de e-mail/rota profunda não fica preso nela.

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('primeira visita: três slides, concluir leva ao cadastro e não volta', async ({ page }) => {
  await expect(page.getByText('Passo 1 de 3')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Deu problema? Abra um chamado em segundos', level: 1 }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('Passo 2 de 3')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Acompanhe até resolver', level: 1 })).toBeVisible();
  // Foco acompanha o slide novo (teclado/leitor de tela).
  await expect(page.getByRole('heading', { name: 'Acompanhe até resolver', level: 1 })).toBeFocused();

  // Voltar e os pontos navegam sem travar.
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(page.getByText('Passo 1 de 3')).toBeVisible();
  await page.getByRole('button', { name: /^Passo 3:/ }).click();
  await expect(page.getByText('Passo 3 de 3')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Muita coisa você resolve sozinho', level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Criar minha conta' }).click();
  await expect(page.getByRole('heading', { name: 'Criar conta', level: 1 })).toBeVisible();
  await expect(page.getByLabel('Nome completo')).toBeVisible();

  // Quem volta não vê os slides de novo: cai direto no login.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar', level: 1 })).toBeVisible();
  await expect(page.getByText('Passo 1 de 3')).toHaveCount(0);
});

test('pular cai no login; já tenho conta também; demonstração abre expandida', async ({ page }) => {
  await page.getByRole('button', { name: 'Pular apresentação' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar', level: 1 })).toBeVisible();
  await expect(page.getByLabel('E-mail', { exact: true })).toBeVisible();

  // Nova primeira visita (limpa a marca): último slide oferece as saídas.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: /^Passo 3:/ }).click();
  await page.getByRole('button', { name: 'Só quero conhecer a demonstração' }).click();
  await expect(page.getByRole('button', { name: /Fernanda Rocha/ })).toBeVisible();

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: /^Passo 3:/ }).click();
  await page.getByRole('button', { name: 'Já tenho conta — entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar', level: 1 })).toBeVisible();
});

test('quem já usou não vê slides ao sair; rota profunda também não', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  await expect(page.getByRole('heading', { name: 'Meus chamados' })).toBeVisible();
  await sair(page);
  await expect(page.getByRole('heading', { name: 'Entrar', level: 1 })).toBeVisible();
  await expect(page.getByText('Passo 1 de 3')).toHaveCount(0);

  // Chegar direto na central de ajuda não ganha apresentação no meio.
  await page.evaluate(() => localStorage.clear());
  await page.goto('/#/ajuda');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Como podemos ajudar?' })).toBeVisible();
  await expect(page.getByText('Passo 1 de 3')).toHaveCount(0);
});

test('concluir para o cadastro, entrar na demo e sair volta para o login normal', async ({ page }) => {
  await page.getByRole('button', { name: /^Passo 3:/ }).click();
  await page.getByRole('button', { name: 'Criar minha conta' }).click();
  await expect(page.getByRole('heading', { name: 'Criar conta', level: 1 })).toBeVisible();
  await entrarDemo(page, 'Fernanda Rocha');
  await expect(page.getByRole('heading', { name: 'Meus chamados' })).toBeVisible();
  await sair(page);
  // Não volta para "Criar conta": quem sai cai no login normal.
  await expect(page.getByRole('heading', { name: 'Entrar', level: 1 })).toBeVisible();
});

test('cena 3D: celular flutuando, selo do passo e inclinação com o mouse', async ({ page }) => {
  const cena = page.locator('.apresentacao-arte');
  await expect(page.locator('.cena3d-celular')).toBeVisible();
  await expect(page.locator('.cena3d-site')).toBeVisible();
  await expect(page.locator('.cena3d-selo')).toHaveText('✓ Recebido');
  // A cena é decoração: nada dela entra na árvore de acessibilidade.
  await expect(cena).toHaveAttribute('aria-hidden', 'true');

  const caixa = (await cena.boundingBox())!;
  await page.mouse.move(caixa.x + caixa.width - 4, caixa.y + 4);
  await expect
    .poll(() => cena.evaluate((el) => el.style.getPropertyValue('--cena-ry')))
    .not.toBe('');
  await page.mouse.move(0, 0);
  await expect
    .poll(() => cena.evaluate((el) => el.style.getPropertyValue('--cena-ry')))
    .toBe('0deg');

  // Cada passo troca a tela do celular e o selo.
  await page.getByRole('button', { name: /^Passo 2:/ }).click();
  await expect(page.locator('.cena3d-selo')).toHaveText('★★★★★');
  await page.getByRole('button', { name: /^Passo 3:/ }).click();
  await expect(page.locator('.cena3d-selo')).toHaveText('45 guias');
});

test('cena 3D com menos movimento: nada flutua', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.getByText('Passo 1 de 3')).toBeVisible();
  const animacoes = await page.evaluate(() =>
    ['.cena3d-site', '.cena3d-flutua', '.cena3d-selo', '.cena3d-sombra'].map(
      (seletor) => getComputedStyle(document.querySelector(seletor)!).animationName,
    ),
  );
  expect(animacoes).toEqual(['none', 'none', 'none', 'none']);
});

test('slides no celular: sem rolagem lateral e alvos tocáveis', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeInViewport();
  const rolagemLateral = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(rolagemLateral).toBeLessThanOrEqual(0);
  const caixa = await page.getByRole('button', { name: 'Continuar' }).boundingBox();
  expect(caixa!.height).toBeGreaterThanOrEqual(44);
  await pularApresentacao(page);
  await expect(page.getByRole('heading', { name: 'Entrar', level: 1 })).toBeVisible();
});
