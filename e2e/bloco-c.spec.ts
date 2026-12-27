import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, irPara, nav } from './apoio-nav';
import { MARCADOR_VERSAO_SW, lerVersaoSw } from '../src/lib/versaoSw';

// Bloco C (v8.16): service worker com versão por build e aviso de nova
// versão (nº 14); falha de tela lazy sem derrubar o app e erro fatal que
// não apaga o que a conta real ainda não enviou (nº 13). Tudo na demo:
// nenhuma conta real é tocada.

const OUTBOX = 'helpdesk-pro-outbox:conta:11111111-2222-3333-4444-555555555555';

async function abrirLimpo(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
}

test.describe('service worker (nº 14)', () => {
  test('sw.js do build traz a versão deste build e o aviso de nova versão volta a funcionar', async ({ page }) => {
    await abrirLimpo(page);
    const fonte = await (await page.request.get('/sw.js')).text();
    const versao = lerVersaoSw(fonte);
    expect(versao).not.toBe(MARCADOR_VERSAO_SW);
    expect(versao).not.toBe('helpdesk-pro-v7.3.0');
    expect(versao).toMatch(/^helpdesk-pro-v\d+\.\d+\.\d+-[0-9a-f]{16}$/);

    await entrarDemo(page, 'Alex Ribeiro');
    await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
    // SW atual instalado e controlando a página, com o cache desta versão.
    await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), undefined, { timeout: 20_000 });
    await expect.poll(() => page.evaluate(() => caches.keys())).toContain(versao);

    // "Deploy novo" de verdade: o preview serve dist/; o sw.js ganha outra
    // versão (bytes novos) só enquanto o navegador confere a atualização.
    // (Rotas do Playwright não alcançam o script do SW.)
    const caminho = resolve('dist/sw.js');
    const original = readFileSync(caminho, 'utf8');
    expect(lerVersaoSw(original)).toBe(versao);
    const nova = `${versao}-e2e`;
    try {
      writeFileSync(caminho, original.replace(`'${versao}'`, `'${nova}'`));
      await page.evaluate(async () => {
        const registro = await navigator.serviceWorker.getRegistration();
        await registro?.update();
      });
    } finally {
      writeFileSync(caminho, original);
    }
    await expect(page.getByText('Nova versão do HelpDesk Pro disponível. Recarregue a página para atualizar.')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Recarregar' })).toBeVisible();
    // activate da versão nova apaga o cache da anterior.
    await expect.poll(() => page.evaluate(() => caches.keys()), { timeout: 20_000 }).toEqual([nova]);
    // A demo segue funcionando.
    await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  });
});

test.describe('falha de tela e erro fatal (nº 13)', () => {
  // Sem SW: as rotas do Playwright precisam ver o pedido do chunk.
  test.use({ serviceWorkers: 'block' });

  test('chunk de tela que não baixa: "Recarregar" no lugar da tela, menu continua', async ({ page }) => {
    await abrirLimpo(page);
    await entrarDemo(page, 'Alex Ribeiro');
    await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
    await page.route('**/assets/Relatorios-*.js', (rota) => rota.abort('internetdisconnected'));
    await irPara(page, 'Relatórios personalizados');
    const erro = page.getByTestId('erro-tela');
    await expect(erro).toBeVisible();
    await expect(erro).toContainText('Esta tela não abriu');
    await expect(erro.getByRole('button', { name: 'Recarregar' })).toBeVisible();
    await expect(page.getByTestId('erro-fatal')).toHaveCount(0);
    // Shell de pé: outra tela abre normalmente.
    await expect(nav(page)).toBeVisible();
    await irPara(page, 'Chamados');
    await expect(page.getByTestId('erro-tela')).toHaveCount(0);
  });

  test('erro fatal: conta as alterações não enviadas, Recarregar não apaga nada e a limpeza preserva a conta real', async ({ page }) => {
    await abrirLimpo(page);
    await entrarDemo(page, 'Alex Ribeiro');
    await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
    await page.evaluate((chave) => {
      localStorage.setItem(chave, JSON.stringify([
        { id: 'op-1', tipo: 'parte', parte: 'macros', criadaEm: new Date().toISOString(), tentativas: 0, proximaEm: 0 },
        { id: 'op-2', tipo: 'parte', parte: 'ativos', criadaEm: new Date().toISOString(), tentativas: 0, proximaEm: 0 },
      ]));
      localStorage.setItem('helpdesk-pro-base-sync:conta:11111111-2222-3333-4444-555555555555', '{}');
    }, OUTBOX);
    // Tela que quebra ao renderizar (módulo sem o componente): não é falha
    // de download, então sobe para o ErroFatal.
    const quebrar = () =>
      page.route('**/assets/Relatorios-*.js', (rota) =>
        rota.fulfill({ status: 200, contentType: 'text/javascript', body: 'export const nada = 1;' }),
      );
    await quebrar();
    await irPara(page, 'Relatórios personalizados');
    const fatal = page.getByTestId('erro-fatal');
    await expect(fatal).toBeVisible();
    await expect(fatal.getByRole('heading', { name: 'Algo deu errado ao abrir o HelpDesk Pro' })).toBeVisible();
    await expect(page.getByTestId('erro-fatal-pendentes')).toHaveText(
      'Há 2 alterações da conta real que ainda não foram enviadas ao servidor. Elas continuam guardadas neste navegador e sobem quando o app abrir de novo com conexão.',
    );
    await expect(fatal).not.toContainText('não é afetada');
    // Ação principal: Recarregar, sem apagar nada.
    // Causa passageira (a tela volta a abrir): Recarregar resolve e nada some.
    const antes = await page.evaluate(() => Object.keys(localStorage).sort());
    await page.unrouteAll({ behavior: 'wait' });
    await fatal.getByRole('button', { name: 'Recarregar' }).click();
    await expect(page.getByTitle(/Modo demonstração/)).toBeVisible();
    await expect(page.getByTestId('erro-fatal')).toHaveCount(0);
    expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(expect.arrayContaining(antes));

    // Erro que volta sempre: usa a limpeza (secundária, dentro do "O erro volta…").
    await quebrar();
    await page.reload(); // reabre na mesma tela (hash) e quebra de novo
    await expect(page.getByTestId('erro-fatal')).toBeVisible();
    await page.getByText('O erro volta sempre que abro?').click();
    await page.getByRole('button', { name: 'Limpar dados da demonstração e recarregar' }).click();
    await expect(page.getByRole('heading', { name: 'Entrar', level: 1 })).toBeVisible();
    const depois = await page.evaluate(() => Object.keys(localStorage));
    expect(depois).toContain(OUTBOX);
    expect(depois).toContain('helpdesk-pro-base-sync:conta:11111111-2222-3333-4444-555555555555');
    expect(depois).not.toContain('helpdesk-pro-usuario');
    expect(depois).not.toContain('helpdesk-pro-chamados-v1');
  });
});
