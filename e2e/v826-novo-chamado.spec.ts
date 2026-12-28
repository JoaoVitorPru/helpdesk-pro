import { expect, test } from '@playwright/test';
import { entrarDemo, nav } from './apoio-nav';

// v8.26 — tela "Novo chamado" no celular (print do dono, tema escuro):
// título sem duplicar, impacto numa linha com seleção clara, foco suave
// só no campo e barra inferior que some ao digitar em vez de flutuar
// sobre o formulário com o teclado aberto.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('helpdesk-pro-tema', 'escuro');
  });
  await page.reload();
  await entrarDemo(page, 'Fernanda Rocha');
  await nav(page).getByRole('button', { name: /^Novo/ }).tap();
  await expect(page.getByLabel(/Título do problema/)).toBeVisible();
});

test('mobile: título não duplica e placeholders cabem', async ({ page }) => {
  // O h1 continua existindo para leitor de tela, mas não aparece na tela
  // (a barra superior já diz "Novo chamado").
  const h1 = page.getByRole('heading', { name: 'Novo chamado', level: 1 });
  await expect(h1).toHaveCount(1);
  const caixa = await h1.boundingBox();
  expect(caixa?.width ?? 0).toBeLessThanOrEqual(1);

  await expect(page.getByLabel(/Título do problema/)).toHaveAttribute(
    'placeholder',
    'Ex.: Outlook pede senha toda hora',
  );
  await expect(page.getByLabel(/Descrição/)).toHaveAttribute(
    'placeholder',
    'Conte o que acontece e desde quando.',
  );
  // A orientação não some ao digitar: fica como dica fixa abaixo do campo.
  await expect(page.getByText(/Se aparecer mensagem de erro, copie aqui/)).toBeVisible();
});

test('mobile: impacto numa linha, seleção clara e setas do teclado', async ({ page }) => {
  const opcoes = page.getByRole('radio');
  await expect(opcoes).toHaveCount(3);
  const caixas = await Promise.all([0, 1, 2].map((i) => opcoes.nth(i).boundingBox()));
  // Mesma linha (topo alinhado) e alvo de toque >= 44px.
  expect(Math.abs((caixas[0]?.y ?? 0) - (caixas[2]?.y ?? 0))).toBeLessThanOrEqual(2);
  for (const c of caixas) expect(c?.height ?? 0).toBeGreaterThanOrEqual(44);

  await page.getByRole('radio', { name: /parando sua equipe/i }).tap();
  await expect(page.getByRole('radio', { name: /parando sua equipe/i })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  // Seta move a seleção (padrão radiogroup).
  await page.getByRole('radio', { name: /parando sua equipe/i }).press('ArrowRight');
  await expect(page.getByRole('radio', { name: /empresa toda/i })).toHaveAttribute(
    'aria-checked',
    'true',
  );
});

test('mobile: foco suave só no campo e barra inferior some ao digitar', async ({ page }) => {
  const descricao = page.getByLabel(/Descrição/);
  await descricao.tap();
  await expect(descricao).toBeFocused();

  const foco = await descricao.evaluate((el) => {
    const cs = getComputedStyle(el);
    const rotulo = el.closest('label');
    return {
      outline: cs.outlineStyle,
      sombra: cs.boxShadow,
      outlineRotulo: rotulo ? getComputedStyle(rotulo).outlineStyle : 'sem-rotulo',
    };
  });
  // Sem outline grosso no campo nem contorno ao redor do grupo/rótulo;
  // o anel suave (box-shadow) é quem marca o foco.
  expect(foco.outline).toBe('none');
  expect(foco.outlineRotulo).toBe('none');
  expect(foco.sombra).not.toBe('none');

  // Barra inferior escondida enquanto digita (não flutua sobre o form).
  const barra = page.locator('.sidebar nav');
  await expect
    .poll(async () => barra.evaluate((el) => getComputedStyle(el).opacity))
    .toBe('0');
  await expect
    .poll(async () => barra.evaluate((el) => getComputedStyle(el).pointerEvents))
    .toBe('none');

  // Ao sair do campo, a barra volta.
  await page.getByText(/Isso está parando quem/).tap();
  await descricao.evaluate((el) => (el as HTMLElement).blur());
  await expect
    .poll(async () => barra.evaluate((el) => getComputedStyle(el).opacity))
    .toBe('1');
});

test('mobile: abrir chamado continua funcionando de ponta a ponta', async ({ page }) => {
  await page.getByLabel(/Título do problema/).fill('Impressora do financeiro não imprime');
  await page
    .getByLabel(/Descrição/)
    .fill('Desde hoje cedo a impressora não imprime nada e mostra erro no painel.');
  await page.getByRole('radio', { name: /parando sua equipe/i }).tap();
  // Botão de enviar alcançável sem rolar até o fim (barra grudada).
  const enviar = page.getByRole('button', { name: 'Abrir chamado' });
  await enviar.scrollIntoViewIfNeeded();
  await expect(enviar).toBeInViewport();
  await enviar.tap();
  await expect(page.getByText(/Impressora do financeiro não imprime/).first()).toBeVisible();
});
