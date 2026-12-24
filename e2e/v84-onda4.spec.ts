import { expect, test, type Page } from '@playwright/test';
import { irPara } from './apoio-nav';

// v8.4 — Onda 4: status público + aviso, widget embutível, CMDB/impacto,
// campo (agenda/checklist/assinatura/offline), fluxo visual e importação CSV.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

async function entrarComo(page: Page, nome: string) {
  await page.getByRole('button', { name: new RegExp(nome) }).click();
}

test('status: página pública mostra serviço degradado, incidente e histórico', async ({ page }) => {
  await page.goto('/#/status');
  await expect(page.getByRole('heading', { name: 'Status dos serviços' })).toBeVisible();
  await expect(page.getByText(/Algum serviço está degradado/)).toBeVisible();
  await expect(page.getByText('Wi-Fi do 2º andar instável')).toBeVisible();
  await expect(page.getByText(/Incidente resolvido: E-mail lento/)).toBeVisible();
  await expect(page.getByText('Rede e Wi-Fi', { exact: true })).toBeVisible();
});

test('status: solicitante vê o aviso de incidente no app e dispensa', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  const aviso = page.getByRole('alert').filter({ hasText: 'Wi-Fi do 2º andar instável' });
  await expect(aviso).toBeVisible();
  await aviso.getByRole('button', { name: 'Entendi' }).click();
  await expect(aviso).toBeHidden();
});

test('status: admin publica incidente e ele aparece no aviso', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Página de status');
  await expect(page.getByRole('heading', { name: /Página de status/ })).toBeVisible();
  await page.getByLabel('Título', { exact: true }).fill('Impressoras do Financeiro paradas');
  await page.getByLabel(/Mensagem para todo mundo/).fill('As impressoras do Financeiro estão paradas. Use a do corredor por enquanto.');
  await page.getByLabel(/Vínculo/).fill('PB-102');
  await page.getByRole('button', { name: 'Publicar incidente' }).click();
  await expect(page.getByText('Impressoras do Financeiro paradas').first()).toBeVisible();
  // Snippet do widget documentado na mesma tela.
  await expect(page.getByTestId('snippet-widget')).toContainText('widget.js');
});

test('widget: pré-chat nome/e-mail, conversa vira pedido de chamado', async ({ page }) => {
  await page.goto('/#/widget');
  await expect(page.getByRole('heading', { name: /Falar com a TI/ })).toBeVisible();
  await page.getByLabel('Seu nome').fill('Visitante Teste');
  await page.getByLabel(/E-mail/).fill('visitante@empresa.com.br');
  await page.getByLabel('Como podemos ajudar?').fill('O Wi-Fi da sala 3 não conecta');
  await page.getByRole('button', { name: 'Iniciar conversa' }).click();
  await expect(page.getByTestId('chat-visitante')).toBeVisible();
  await page.getByRole('button', { name: 'Pedir que vire chamado' }).click();
  await expect(page.getByText(/Aguardando técnico|Em conversa/)).toBeVisible();
});

test('cmdb: se cair o servidor, o impacto lista banco, portal e e-mail', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'CMDB e impacto');
  await page.getByRole('button', { name: /Servidor principal/ }).click();
  const afetados = page.getByTestId('cmdb-afetados');
  await expect(afetados).toContainText('Banco de dados');
  await expect(afetados).toContainText('Portal de chamados');
  await expect(afetados).toContainText('E-mail corporativo');
  await expect(afetados).toContainText('afetado por tabela');
});

test('campo: agenda do dia, checklist, assinatura e conclusão', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Serviço em campo');
  await page.getByRole('combobox', { name: 'Técnico' }).first().selectOption('Rafael Almeida');
  await expect(page.getByText(/OS-301/)).toBeVisible();
  await page.getByRole('button', { name: 'Cheguei no local' }).click();
  await page.getByRole('button', { name: 'Abrir ordem' }).click();
  for (const caixa of await page.getByRole('checkbox').all()) await caixa.check();
  await page.getByLabel('Nome de quem vai assinar').fill('Fernanda Rocha');
  const canvas = page.locator('.assinatura-canvas');
  const caixaCanvas = await canvas.boundingBox();
  if (!caixaCanvas) throw new Error('canvas de assinatura não encontrado');
  await page.mouse.move(caixaCanvas.x + 30, caixaCanvas.y + 80);
  await page.mouse.down();
  await page.mouse.move(caixaCanvas.x + 180, caixaCanvas.y + 60, { steps: 12 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Guardar assinatura' }).click();
  await expect(page.getByText(/assinado por Fernanda Rocha/)).toBeVisible();
  await page.getByRole('button', { name: 'Concluir ordem' }).click();
  await expect(page.getByText('Concluída').first()).toBeVisible();
});

test('fluxo visual: blocos quando/se/então e edição guiada salva', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Automação e triagem');
  await page.getByRole('button', { name: /Fluxo visual/ }).click();
  const fluxo = page.getByRole('region', { name: /Fluxo da regra Impressoras com a Beatriz/ });
  await expect(fluxo.getByTestId('fluxo-blocos')).toContainText('Quando um chamado é criado');
  await expect(fluxo.getByTestId('fluxo-blocos')).toContainText('Categoria é Impressora');
  await expect(fluxo.getByTestId('fluxo-blocos')).toContainText('Atribuir para Beatriz Santos');
  await fluxo.getByRole('button', { name: 'Editar neste fluxo' }).click();
  await fluxo.getByLabel('Se contiver a palavra').fill('toner');
  await fluxo.getByRole('button', { name: 'Salvar fluxo' }).click();
  await expect(fluxo.getByTestId('fluxo-blocos')).toContainText('Contém “toner”');
});

test('importação CSV: prévia com erro e duplicado, importa só as válidas', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Importar por CSV');
  await page.getByLabel(/cole o conteúdo do CSV/).fill(
    [
      'titulo;descricao;categoria;prioridade;solicitante;departamento',
      'Monitor piscando na sala 5;Trocar cabo;Hardware;media;Fernanda Rocha;Financeiro',
      'Monitor piscando na sala 5;De novo;Hardware;media;Fernanda Rocha;Financeiro',
      'Coisa estranha;desc;CategoriaInventada;alta;Ana;TI',
    ].join('\n'),
  );
  await expect(page.getByText(/Prévia: 1 de 3 linha\(s\) prontas/)).toBeVisible();
  await expect(page.getByText(/Duplicado:/)).toBeVisible();
  await expect(page.getByText(/não existe/)).toBeVisible();
  await page.getByRole('button', { name: /Importar 1 linha/ }).click();
  await expect(page.getByText(/1 chamado\(s\) importado\(s\)/)).toBeVisible();
});
