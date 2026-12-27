import { expect, test } from '@playwright/test';
import { entrarDemo } from './apoio-nav';

// Regressões da rodada 3 (50 varreduras): rota/hash persistente, resolver
// com solução, categoria que não muda sozinha, erro de formulário com foco,
// impressão não-branca fora dos relatórios e backlog vencido sem travar.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await entrarDemo(page, 'Alex Ribeiro');
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
});

test('rota: recarregar mantém a tela e voltar do navegador navega no app', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('button', { name: /^Chamados/ }).click();
  await expect(page.getByRole('heading', { name: 'Chamados' })).toBeVisible();
  await expect(page).toHaveURL(/#\/chamados$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Chamados' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Chamados' })).toBeVisible();
});

test('rota: link do chamado abre o detalhe e sobrevive ao reload', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('button', { name: /^Chamados/ }).click();
  const linha = page.locator('tbody tr').first();
  // A primeira célula é a caixa de seleção em lote (v8.2); o código fica
  // na célula principal do chamado.
  const codigo = (await linha.locator('td.celula-principal').innerText()).match(/CH-\d+/)?.[0];
  expect(codigo).toBeTruthy();
  await linha.click();
  await expect(page).toHaveURL(new RegExp(`#/chamado/${codigo}$`));
  await page.reload();
  await expect(page.getByText(codigo!, { exact: false }).first()).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Chamados' })).toBeVisible();
});

test('resolver pede a solução e registra como comentário', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('button', { name: /^Chamados/ }).click();
  await page.locator('tbody tr').first().click();
  const resolver = page.getByRole('button', { name: /^Resolver/ }).first();
  if (await resolver.count()) {
    await resolver.click();
    const dialogo = page.getByRole('dialog', { name: /Resolver chamado/ });
    await expect(dialogo).toBeVisible();
    await dialogo.getByLabel(/Solução aplicada/).fill('Reinstalei o driver e testei com o usuário.');
    await dialogo.getByRole('button', { name: /Registrar solução e resolver/ }).click();
    await expect(page.getByText(/Solução: Reinstalei o driver/)).toBeVisible();
  }
});

test('novo chamado: erro junto ao campo, com foco e aria-invalid', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('button', { name: /^Chamados/ }).click();
  await page.getByRole('button', { name: /Novo chamado/ }).first().click();
  await page.getByRole('button', { name: /Abrir chamado|Criar chamado|Enviar/ }).first().click();
  const titulo = page.getByLabel(/Título|Resumo/).first();
  await expect(titulo).toHaveAttribute('aria-invalid', 'true');
  // v8.17 (padrão GOV.UK): o foco vai ao resumo "Há um problema"; cada item
  // leva ao campo com a mesma redação do erro inline. Antes o foco ia direto
  // ao campo — agora o resumo anuncia TODOS os erros e o link prova o caminho.
  const resumo = page.getByRole('alert').filter({ hasText: 'Há um problema' });
  await expect(resumo).toBeFocused();
  await resumo.getByRole('link', { name: /título claro/ }).click();
  await expect(titulo).toBeFocused();
  // Corrigir o campo some o erro na hora (sem reenviar) e não apaga o digitado.
  await titulo.fill('Impressora do 2º andar parou');
  await expect(titulo).not.toHaveAttribute('aria-invalid', 'true');
  await expect(titulo).toHaveValue('Impressora do 2º andar parou');
  await expect(resumo.getByRole('link')).toHaveCount(1);
});

test('impressão: Ctrl+P no dashboard não sai em branco', async ({ page }) => {
  await page.emulateMedia({ media: 'print' });
  const texto = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let total = 0;
    while (walker.nextNode()) {
      const pai = walker.currentNode.parentElement;
      if (!pai) continue;
      const estilo = getComputedStyle(pai);
      if (estilo.visibility === 'visible' && estilo.display !== 'none') {
        total += walker.currentNode.textContent?.trim().length ?? 0;
      }
    }
    return total;
  });
  expect(texto).toBeGreaterThan(200);
  const pdf = await page.pdf({ format: 'A4' });
  expect(pdf.length).toBeGreaterThan(3000);
});

test('backlog vencido: 500 chamados vencidos não travam a abertura', async ({ page }) => {
  await page.evaluate(() => {
    const chave = Object.keys(localStorage).find((k) => k.includes('chamados'));
    if (!chave) return;
    const atuais = JSON.parse(localStorage.getItem(chave) ?? '[]');
    const base = atuais[0];
    if (!base) return;
    const vencidos = Array.from({ length: 500 }, (_, i) => ({
      ...base,
      id: `vencido-${i}`,
      codigo: `CH-${9000 + i}`,
      status: 'aberto',
      tecnico: null,
      criadoEm: '2026-01-01T10:00:00.000Z',
      atualizadoEm: '2026-01-01T10:00:00.000Z',
      comentarios: [],
      historico: [],
    }));
    localStorage.setItem(chave, JSON.stringify([...vencidos, ...atuais]));
  });
  const inicio = Date.now();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible({ timeout: 20_000 });
  expect(Date.now() - inicio).toBeLessThan(15_000);
});
