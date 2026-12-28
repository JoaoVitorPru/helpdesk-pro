// v8.27 (Onda 4 do sprint) — widget com rota própria (widget.html) e
// trava de incorporação sem exceção de hash. Página hospedeira de outra
// origem (setContent) embute o app como um site de terceiro faria.
import { expect, test } from '@playwright/test';

const BASE = 'http://localhost:4173';

async function hospedeira(page: import('@playwright/test').Page, src: string) {
  await page.setContent(
    `<!doctype html><html lang="pt-BR"><body><h1>Site de terceiro</h1>` +
      `<iframe id="embutido" src="${src}" style="width:400px;height:600px"></iframe></body></html>`,
  );
  return page.frameLocator('#embutido');
}

test('widget.html embutido abre o chat, com texto honesto de armazenamento separado', async ({ page }) => {
  const quadro = await hospedeira(page, `${BASE}/widget.html`);
  await expect(quadro.getByRole('heading', { name: /Falar com a TI/ })).toBeVisible();
  await expect(quadro.getByText(/separada do site que você está visitando/)).toBeVisible();
  await expect(quadro.getByText(/não chega a uma fila real/)).toBeVisible();
});

test('app embutido bloqueia — inclusive trocando o hash depois de #/widget', async ({ page }) => {
  // Furo fechado na 8.27: embutir /#/widget passava na trava (exceção de
  // hash) e trocar para #/ abria o app inteiro sem recarregar.
  const quadro = await hospedeira(page, `${BASE}/#/widget`);
  await expect(quadro.getByText(/não funciona embutido em outro site/)).toBeVisible();
  await page.evaluate((base) => {
    document.querySelector('iframe')!.src = `${base}/#/`;
  }, BASE);
  await expect(quadro.getByText(/não funciona embutido em outro site/)).toBeVisible();
  await expect(quadro.getByText(/Entrar|Demonstração/)).toHaveCount(0);
});

test('widget.html com hash de rota ou token continua só o chat, sem login', async ({ page }) => {
  const quadro = await hospedeira(page, `${BASE}/widget.html#access_token=falso&refresh_token=falso`);
  await expect(quadro.getByRole('heading', { name: /Falar com a TI/ })).toBeVisible();
  await expect(quadro.getByLabel(/senha/i)).toHaveCount(0);
  await page.evaluate((base) => {
    document.querySelector('iframe')!.src = `${base}/widget.html#/`;
  }, BASE);
  await expect(quadro.getByRole('heading', { name: /Falar com a TI/ })).toBeVisible();
  await expect(quadro.getByLabel(/senha/i)).toHaveCount(0);
});

test('#/widget direto (fora de iframe) continua abrindo o chat', async ({ page }) => {
  await page.goto('/#/widget');
  await expect(page.getByRole('heading', { name: /Falar com a TI/ })).toBeVisible();
});
