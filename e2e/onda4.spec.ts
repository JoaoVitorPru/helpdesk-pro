import { expect, test, type Page } from '@playwright/test';
import { abrirTodosOsHubs, irPara, nav, tituloDoHub } from './apoio-nav';

// Onda 4: ITIL (problema/mudança), plantão, cargos/permissões, backup e aplicativo.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

async function entrarComo(page: Page, nome: string) {
  await page.getByRole('button', { name: new RegExp(nome) }).click();
}

test('ITIL: problema com causa raiz e mudança aguardando aprovação', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Problemas e mudanças');
  await expect(page.getByRole('heading', { name: 'Problemas e mudanças (ITIL)' })).toBeVisible();
  await expect(page.getByText('PB-101')).toBeVisible();
  // v8: lista primeiro; o detalhe (causa raiz, plano de retorno) abre no item.
  await expect(page.getByText(/Switch antigo do rack/)).toHaveCount(0);
  await page.getByRole('button', { name: /PB-101/ }).click();
  await expect(page.getByText(/Switch antigo do rack/)).toBeVisible();

  await page.getByRole('button', { name: /^Mudanças/ }).click();
  await expect(page.getByText('GM-201')).toBeVisible();
  await expect(page.getByText(/Aguardando aprovação/).first()).toBeVisible();
  await page.getByRole('button', { name: /GM-201/ }).click();
  await expect(page.getByText(/Plano de retorno/).first()).toBeVisible();

  // Aprovar a mudança registra quem aprovou.
  const cartao = page.locator('.cartao-itil', { hasText: 'GM-201' });
  await cartao.getByRole('button', { name: 'Aprovar mudança' }).click();
  await expect(cartao.getByText(/Aprovada por/)).toBeVisible();
  await expect(cartao.getByText(/Alex Ribeiro/)).toBeVisible();
});

test('ITIL: fechar problema resolve os chamados ligados', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Problemas e mudanças');
  const cartao = page.locator('.cartao-itil', { hasText: 'PB-102' });
  await cartao.getByRole('button', { name: /PB-102/ }).click();
  await cartao.getByLabel('Causa raiz').fill('Roletes gastos e papel fora do padrão');
  await cartao.getByLabel('Solução definitiva').fill('Trocar roletes e padronizar o papel');
  await cartao.getByRole('button', { name: 'Causa identificada' }).click();
  await expect(cartao.getByText('Causa identificada', { exact: true }).first()).toBeVisible();
  await cartao.getByRole('button', { name: 'Resolvido', exact: true }).click();
  await expect(page.getByText(/refletiu em/)).toBeVisible();
});

test('plantão: escala visível com próximo turno e carga semanal', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Escala de plantão');
  await expect(page.getByRole('heading', { name: 'Escala de plantão' })).toBeVisible();
  await expect(page.getByText('De plantão agora')).toBeVisible();
  await expect(page.getByText('Próximos turnos')).toBeVisible();
  await expect(page.getByText(/Carga de plantão nos próximos 7 dias/)).toBeVisible();
  await expect(page.getByText(/já nasce atribuído ao plantonista/)).toBeVisible();
});

test('cargos: auditora só lê — sem Novo, sem comentar, matriz travada', async ({ page }) => {
  await entrarComo(page, 'Clara Auditora');
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  // Navegação recortada pelo cargo (hubs abertos para conferir o que há dentro).
  await expect(page.getByRole('button', { name: /Novo chamado/ })).toHaveCount(0);
  await abrirTodosOsHubs(page);
  await expect(nav(page).getByRole('button', { name: /^Cargos e permissões/ })).toBeVisible();
  await expect(nav(page).getByRole('button', { name: /^Backup/ })).toHaveCount(0);
  await irPara(page, 'Chamados');
  await page.getByText('CH-1048').first().click();
  await expect(page.getByText(/Somente leitura/)).toBeVisible();
  await expect(page.getByLabel('Escrever comentário')).toHaveCount(0);
  await page.getByRole('button', { name: /Voltar/ }).click();
  await irPara(page, 'Cargos e permissões');
  await expect(page.getByRole('heading', { name: 'Cargos e permissões' })).toBeVisible();
  // v8: um cargo por vez (abre no próprio cargo), em leitura; sem permissão, não há "Editar".
  await expect(page.getByRole('heading', { name: 'Auditor (somente leitura)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar permissões' })).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByTestId('permissao-chamados.gerenciar')).toContainText('não permitido');
  // Trocar de cargo continua em leitura.
  await page.getByRole('button', { name: /^Técnico sênior/ }).click();
  await expect(page.getByRole('heading', { name: 'Técnico sênior' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar permissões' })).toHaveCount(0);
});

test('cargos: atendente atende, mas não vê automação nem backup', async ({ page }) => {
  await entrarComo(page, 'Beatriz Santos');
  // Entrada leva ao chat: o cargo não gerencia e-mail, então nem há aba de e-mail.
  await irPara(page, 'Entrada');
  await expect(page).toHaveURL(/#\/chat$/);
  await expect(page.getByRole('navigation', { name: 'Entrada' })).toHaveCount(0);
  await abrirTodosOsHubs(page);
  await expect(nav(page).getByRole('button', { name: /^Escala de plantão/ })).toBeVisible();
  // Hub sem nenhum item visível some.
  await expect(tituloDoHub(page, 'Configuração')).toHaveCount(0);
  await expect(nav(page).getByRole('button', { name: /^Automação/ })).toHaveCount(0);
  await expect(nav(page).getByRole('button', { name: /^Backup/ })).toHaveCount(0);
  await expect(nav(page).getByRole('button', { name: /^Cargos/ })).toHaveCount(0);
});

test('backup: exportar gera arquivo e entra no histórico; restaurar exige confirmação', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Backup e restauração');
  await expect(page.getByRole('heading', { name: 'Backup e restauração' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Baixar backup agora/ }).click();
  const arquivo = await download;
  expect(arquivo.suggestedFilename()).toMatch(/helpdesk-pro-backup-\d{8}-\d{4}\.json/);
  await expect(page.getByText('Exportado', { exact: true })).toBeVisible();

  // Arquivo errado é recusado sem tocar nos dados.
  await page.locator('input[type="file"]').setInputFiles({
    name: 'errado.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"formato":"outro"}'),
  });
  await expect(page.getByText(/Formato não reconhecido/)).toBeVisible();
});

test('aplicativo: checklist honesto de loja e atalhos do ícone', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  await irPara(page, 'Aplicativo instalável');
  await expect(page.getByRole('heading', { name: 'Aplicativo instalável' })).toBeVisible();
  await expect(page.getByText('Só com loja (custo)').first()).toBeVisible();
  await expect(page.getByText(/instalável hoje/)).toBeVisible();
  await expect(page.getByText('Novo chamado — Abrir um chamado de suporte')).toBeVisible();
});

test('atalho do PWA cai na tela de novo chamado', async ({ page }) => {
  await page.goto('/#/atalho/novo');
  await entrarComo(page, 'Alex Ribeiro');
  await expect(page.getByLabel(/Título do problema/)).toBeVisible();
});
