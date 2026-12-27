import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, irPara, nav, pularApresentacao  } from './apoio-nav';

// v8, sessão 5: base de conhecimento, central pública, login e catálogo.
// Buscar é a ação principal; artigos e serviços em lista; administração atrás de link discreto.

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

const entrarComo = (page: Page, nome: 'Alex Ribeiro' | 'Fernanda Rocha') => entrarDemo(page, nome);

test('login: conta real sozinha no topo, demo recolhida, sem vitrine nem SSO simulado', async ({ page }) => {
  // Provedores SSO desligados (mock: não depende do projeto real).
  await page.route('**/auth/v1/settings', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ external: { google: false, azure: false, email: true } }),
    });
  });
  const configRespondida = page.waitForResponse('**/auth/v1/settings');
  // 8.19: pula os slides de boas-vindas; o login monta e pergunta ao Auth.
  await pularApresentacao(page);
  await configRespondida;
  await expect(page.getByRole('heading', { name: 'Entrar', level: 1 })).toBeInViewport();
  await expect(page.getByLabel('E-mail', { exact: true })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Esqueci minha senha' })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Criar conta' })).toBeInViewport();
  // SSO só com provedor habilitado no Supabase (8.18.1): desligado, nenhum
  // botão corporativo — nada de simulação nem de erro cru. Ver sso-login.spec.ts.
  await expect(page.getByRole('button', { name: /Entrar com Google Workspace$/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Entrar com Microsoft 365$/ })).toHaveCount(0);
  await expect(page.getByText(/simulado/)).toHaveCount(0);
  // Uma ação principal e nada de números de marketing antes de entrar.
  await expect(page.locator('.botao-primario')).toHaveCount(1);
  await expect(page.getByText('Chamados resolvidos')).toHaveCount(0);
  // Demo recolhida abaixo: perfis só depois de expandir.
  await expect(page.getByRole('button', { name: /Alex Ribeiro/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Só quero conhecer/ }).click();
  for (const nome of ['Alex Ribeiro', 'Fernanda Rocha', 'Beatriz Santos', 'Clara Auditora']) {
    await expect(page.getByRole('button', { name: new RegExp(nome) })).toBeVisible();
  }
});

test.describe('login no celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('conta real primeiro, demo recolhida abaixo (mesma ordem do computador)', async ({ page }) => {
    await pularApresentacao(page);
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeInViewport();
    const real = await page.getByRole('heading', { name: 'Entrar', level: 1 }).boundingBox();
    const demo = await page.getByRole('button', { name: /Só quero conhecer/ }).boundingBox();
    expect(real!.y).toBeLessThan(demo!.y);
    const rolagemLateral = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(rolagemLateral).toBeLessThanOrEqual(0);
  });
});

test('base: busca primeiro, títulos agrupados sem repetir e categorias como âncoras', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Base de conhecimento');
  const main = page.getByRole('main');
  await expect(page.getByLabel('Buscar artigos')).toBeInViewport();
  // Sem "Mais consultados" duplicado: cada artigo aparece uma vez.
  await expect(main.getByRole('heading', { name: 'Mais consultados' })).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'Windows lento ou travando' })).toHaveCount(1);
  await expect(main.locator('.badge')).toHaveCount(0);

  const categorias = page.getByRole('navigation', { name: 'Categorias' });
  await categorias.getByRole('button', { name: 'Rede', exact: true }).click();
  const tituloRede = main.getByRole('heading', { name: 'Rede', exact: true });
  await expect(tituloRede).toBeFocused();
  await expect(tituloRede).toBeInViewport();

  // Abrir artigo: voltar claro, chamado como link discreto.
  await page.getByLabel('Buscar artigos').fill('vpn');
  await main.getByRole('button', { name: /VPN não conecta/ }).click();
  const dialogo = page.getByRole('dialog', { name: /VPN não conecta/ });
  await expect(dialogo.getByRole('button', { name: 'Abrir um chamado' })).toHaveClass(/link-acao/);
  await dialogo.getByRole('button', { name: 'Voltar', exact: true }).click();
  await expect(dialogo).toHaveCount(0);

  // Governança fora da dobra: vista separada atrás de um link.
  await page.getByRole('button', { name: 'Governança da base' }).click();
  await expect(page.getByRole('heading', { name: /Governança da base/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Desatualizados' })).toBeVisible();
  await page.getByRole('button', { name: 'Voltar aos artigos' }).click();
  await expect(page.getByLabel('Buscar artigos')).toBeVisible();
});

test('ajuda do solicitante: sem governança e com aba de chat com a TI', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  await nav(page).getByRole('button', { name: /^Ajuda/ }).click();
  await expect(page.getByRole('heading', { name: 'Ajuda' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Governança da base' })).toHaveCount(0);
  const abas = page.getByRole('navigation', { name: 'Ajuda' });
  await expect(abas.getByRole('button', { name: 'Artigos' })).toHaveAttribute('aria-current', 'page');
  await abas.getByRole('button', { name: 'Chat com a TI' }).click();
  await expect(page).toHaveURL(/#\/conversa$/);
  await expect(page.getByRole('heading', { name: 'Chat com a TI' })).toBeVisible();
  await abas.getByRole('button', { name: 'Artigos' }).click();
  await expect(page.getByLabel('Buscar artigos')).toBeVisible();
});

test('central pública: busca, categorias como links e até 8 mais consultados', async ({ page }) => {
  await page.goto('/#/ajuda');
  await expect(page.getByLabel('Buscar na central de ajuda')).toBeInViewport();
  const mais = page.getByRole('region', { name: 'Mais consultados' });
  const qtd = await mais.getByRole('link').count();
  expect(qtd).toBeGreaterThanOrEqual(5);
  expect(qtd).toBeLessThanOrEqual(8);
  // Sem grade com todos os artigos na entrada.
  await expect(page.locator('.ajuda-item')).toHaveCount(qtd);

  await page.getByRole('navigation', { name: 'Categorias' }).getByRole('button', { name: 'Impressora', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Impressora', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Impressora aparece como offline/ })).toBeVisible();
  await page.getByRole('button', { name: 'Todas as categorias' }).click();
  await expect(mais).toBeVisible();
});

test('catálogo: lista com prazo em texto; gerenciar é discreto e só para quem pode', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  await irPara(page, 'Serviços');
  await expect(page.getByRole('heading', { name: 'Catálogo de serviços' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gerenciar serviços' })).toHaveCount(0);
  // Prazo efetivo em texto claro ("Prazo de atendimento: até …"), não o
  // prazo cru do serviço: alta + 2h do serviço = até 2 horas.
  await expect(page.getByRole('button', { name: /Redefinir senha ou segundo fator \(MFA\).*Prazo de atendimento: até 2 horas/ })).toBeVisible();

  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Catálogo de serviços');
  await expect(page.locator('main .botao-primario')).toHaveCount(0);
  await page.getByRole('button', { name: 'Gerenciar serviços' }).click();
  await expect(page.getByRole('heading', { name: 'Gerenciar serviços' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo serviço' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Voltar ao catálogo' }).click();
  await expect(page.getByRole('heading', { name: 'Catálogo de serviços' })).toBeVisible();
});
