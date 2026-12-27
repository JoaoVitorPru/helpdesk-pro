import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, irPara, pularApresentacao  } from './apoio-nav';

// Onda 3: assistente (resumo/sugestão/previsões), multi-empresa, SSO e marketplace.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

async function entrarComo(page: Page, nome: 'Alex Ribeiro' | 'Fernanda Rocha') {
  await entrarDemo(page, nome);
}

test('login sem SSO simulado: corporativo só com provedor habilitado, demo recolhida', async ({ page }) => {
  // 8.18.1: provedor desligado no Supabase não mostra botão (antes o clique
  // caía no JSON cru "provider is not enabled"). Cobertura completa, com a
  // config do Auth mockada nos dois sentidos, em e2e/sso-login.spec.ts.
  await page.route('**/auth/v1/settings', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ external: { google: false, azure: false, email: true } }),
    });
  });
  const configRespondida = page.waitForResponse('**/auth/v1/settings');
  await pularApresentacao(page);
  await configRespondida;
  await expect(page.getByRole('button', { name: /Entrar com Google Workspace$/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Entrar com Microsoft 365$/ })).toHaveCount(0);
  await expect(page.getByText(/simulado/)).toHaveCount(0);
  await page.getByRole('button', { name: /Só quero conhecer/ }).click();
  await expect(page.getByText(/demonstração: os dados ficam só neste navegador/)).toBeVisible();
});

test('dashboard mostra previsões de estouro e volume', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  // v8: recolhido por padrão; a escolha fica lembrada.
  await expect(page.getByRole('heading', { name: 'Quem tende a estourar o SLA' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ver números e gráficos' }).click();
  await expect(page.getByRole('button', { name: 'Esconder números e gráficos' })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('heading', { name: 'Quem tende a estourar o SLA' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Volume esperado' })).toBeVisible();
  await expect(page.getByText(/Memória de casos/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Volume esperado' })).toBeVisible();
});

test('detalhe tem resumo automático, casos parecidos e sugestão com fontes', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Chamados');
  await page.getByText('CH-1048').first().click();
  await expect(page.getByRole('heading', { name: 'Resumo automático' })).toBeVisible();
  await page.getByRole('button', { name: 'Resumo automático' }).click();
  await expect(page.getByText('Próximo passo sugerido')).toBeVisible();
  await expect(page.getByText(/extração de frases/)).toBeVisible();
  await expect(page.locator('.selo-empresa')).toHaveText(/Vetor Contabilidade/);
  const sugestao = page.getByRole('button', { name: /Sugerir resposta/ });
  if (await sugestao.count()) {
    await expect(page.getByText(/Fontes:/)).toBeVisible();
    await sugestao.click();
    await expect(page.getByLabel('Escrever comentário')).not.toHaveValue('');
  }
});

test('multi-empresa: filtro recorta a fila e solicitante só vê a própria empresa', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Empresas');
  await expect(page.getByRole('heading', { name: 'Empresas', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Clínica Vitta Saúde/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Transportes Horizonte/ })).toBeVisible();

  await page.getByLabel('Filtrar por empresa').first().selectOption({ label: 'Clínica Vitta Saúde' });
  await irPara(page, 'Chamados');
  await expect(page.getByText('CH-1046').first()).toBeVisible();
  await expect(page.getByText('CH-1048')).toHaveCount(0);

  // Solicitante da Vetor não enxerga chamado da Vitta nem da Horizonte.
  await page.evaluate(() => localStorage.removeItem('helpdesk-pro-usuario'));
  await page.reload();
  await entrarComo(page, 'Fernanda Rocha');
  await expect(page.getByText(/Vetor Contabilidade/).first()).toBeVisible();
  await expect(page.getByText('CH-1048').first()).toBeVisible();
  await expect(page.getByText('CH-1046')).toHaveCount(0);
  await expect(page.getByText('CH-1045')).toHaveCount(0);
});

test('marketplace: conectar simulado, nativa com selo honesto por modo e WhatsApp exige custo', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'API e webhooks');
  await page.getByRole('button', { name: /Marketplace/ }).click();
  await expect(page.getByText('Slack', { exact: true })).toBeVisible();
  await expect(page.getByText('Exige custo aprovado', { exact: true })).toBeVisible();
  // Nativa não ganha "Conectada" de vitrine: na demo, API/webhooks são
  // simulados aqui, e-mail é parcial (falta provedor) e só o chat funciona.
  await expect(page.getByText('Conectada', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Simulado aqui', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Parcial — falta provedor', { exact: true })).toBeVisible();
  await expect(page.getByText('Funciona no app', { exact: true })).toBeVisible();

  const cartaoSlack = page.locator('.cartao-integracao', { hasText: 'Slack' }).first();
  await cartaoSlack.getByRole('button', { name: /Conectar/ }).click();
  await expect(cartaoSlack.getByText('Conectada (simulação)')).toBeVisible();
  await cartaoSlack.getByRole('button', { name: /Desconectar/ }).click();
  await expect(cartaoSlack.getByText('Disponível')).toBeVisible();
});

test('busca aproximada na base entende sinônimo e erro de digitação', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  await irPara(page, 'Ajuda');
  await page.getByLabel('Buscar artigos').fill('impresora atolando');
  await expect(page.getByText(/Busca aproximada/)).toBeVisible();
  // Resultado é lista de títulos: o artigo da impressora aparece mesmo com "impresora" errado.
  await expect(page.getByRole('main').getByRole('button', { name: /Impressora/ }).first()).toBeVisible();
});
