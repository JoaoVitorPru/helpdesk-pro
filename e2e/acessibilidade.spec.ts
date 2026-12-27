import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, nav, pularApresentacao } from './apoio-nav';

// Varredura automática com axe-core nas rotas principais da demonstração
// (WCAG 2.0/2.1/2.2 níveis A e AA). O axe acha só o que é verificável por
// máquina (~30–40% dos critérios): contraste, nome acessível, ARIA válido,
// rótulos, landmarks, alvos (2.5.8). NÃO cobre ordem de leitura com sentido,
// qualidade do texto alternativo, foco lógico em fluxo, linguagem simples nem
// uso real com leitor de tela — isso continua no teste manual (README).
//
// Falha em violações "serious" e "critical". As de impacto menor aparecem no
// anexo do relatório do Playwright para triagem, sem quebrar o build.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function varrer(page: Page, rotulo: string) {
  // Espera a tela assentar (fontes, transições de entrada) antes de medir.
  await page.waitForLoadState('networkidle');
  // Animações de entrada (opacidade escalonada) dariam contraste falso no
  // meio do caminho: espera todas terminarem.
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)));
  });
  const resultado = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  await test.info().attach(`axe-${rotulo}.json`, {
    body: JSON.stringify(resultado.violations, null, 2),
    contentType: 'application/json',
  });
  const graves = resultado.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 5).join(' | ')}`);
  expect(graves, `Violações graves em ${rotulo}`).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  // Mede o estado final da tela: com movimento reduzido as animações de
  // entrada desligam (CSS próprio) e o axe não pega contraste falso no
  // meio da transição escalonada (falha intermitente no detalhe).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('apresentação de boas-vindas', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await varrer(page, 'apresentacao');
  await page.getByRole('button', { name: /^Passo 3:/ }).click();
  await expect(page.getByRole('button', { name: 'Criar minha conta' })).toBeVisible();
  await varrer(page, 'apresentacao-ultimo-slide');
});

test('login', async ({ page }) => {
  await pularApresentacao(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await varrer(page, 'login');
});

test('login com erro de formulário', async ({ page }) => {
  await pularApresentacao(page);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Há um problema' })).toBeFocused();
  await varrer(page, 'login-erro');
});

test('solicitante: início, novo chamado (com erro) e detalhe', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  await expect(page.getByRole('heading', { name: 'Meus chamados' })).toBeVisible();
  await varrer(page, 'inicio-solicitante');

  await nav(page).getByRole('button', { name: 'Novo chamado' }).click();
  await expect(page.getByLabel(/Título do problema/)).toBeVisible();
  await varrer(page, 'novo-chamado');
  await page.getByRole('button', { name: 'Abrir chamado' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Há um problema' })).toBeFocused();
  await varrer(page, 'novo-chamado-erro');

  await nav(page).getByRole('button', { name: /^Meus chamados|^Início/ }).first().click();
  await page.getByTestId('sol-cartao').filter({ hasText: 'Outlook não sincroniza' }).click();
  await expect(page.getByRole('button', { name: 'Voltar para meus chamados' })).toBeVisible();
  await varrer(page, 'detalhe-solicitante');
});

test('técnico: hoje, fila de chamados e detalhe', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  await varrer(page, 'hoje-tecnico');

  await nav(page).getByRole('button', { name: /^Chamados/ }).click();
  await expect(page.getByRole('heading', { name: 'Chamados' })).toBeVisible();
  await varrer(page, 'lista-chamados');

  await page.locator('tbody tr').first().click();
  await expect(page).toHaveURL(/#\/chamado\//);
  await varrer(page, 'detalhe-tecnico');
});

test('central de ajuda pública', async ({ page }) => {
  await page.goto('/#/ajuda');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await varrer(page, 'ajuda');
});
