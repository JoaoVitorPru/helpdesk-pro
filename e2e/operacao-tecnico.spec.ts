import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, nav } from './apoio-nav';

// Bloco B — operação do técnico: ordem da fila (quem espera mais / SLA mais
// perto primeiro), resolver em lote só com solução, recorte vindo de Hoje.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

async function irParaChamados(page: Page) {
  await nav(page).getByRole('button', { name: /^Chamados/ }).click();
  await expect(page.getByRole('heading', { name: 'Chamados', level: 1 })).toBeVisible();
}

/** Linhas da tabela: código, status, texto do SLA e data de abertura. */
async function linhas(page: Page) {
  const rows = page.locator('.tabela-fila tbody tr');
  await expect(rows.first()).toBeVisible();
  return rows.evaluateAll((trs) =>
    trs.map((tr) => ({
      codigo: tr.querySelector('.codigo')?.textContent?.trim() ?? '',
      status: tr.querySelector('[data-label="Status"]')?.textContent?.trim() ?? '',
      sla: tr.querySelector('[data-label="SLA"]')?.textContent?.trim() ?? '',
      aberto: new Date(tr.querySelector('time')?.getAttribute('datetime') ?? '').getTime(),
    })),
  );
}

const ativo = (s: string) => !/Resolvido|Fechado/.test(s);

test('fila: padrão "SLA mais perto" põe vencido no topo; "Mais antigos" e "Mais novos" mudam a ordem e ficam lembrados', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  await irParaChamados(page);
  const ordem = page.getByLabel('Ordenar por');
  await expect(ordem).toHaveValue('sla');
  await expect(ordem.locator('option:checked')).toHaveText('SLA mais perto');

  // Padrão: ativos primeiro; entre eles, todo vencido antes de qualquer "Vence em".
  const padrao = await linhas(page);
  const ativos = padrao.filter((l) => ativo(l.status));
  const primeiroEncerrado = padrao.findIndex((l) => !ativo(l.status));
  expect(primeiroEncerrado).toBe(ativos.length); // encerrado não fura a fila ativa
  const ultimoVencido = ativos.map((l) => /Vencido/.test(l.sla)).lastIndexOf(true);
  const primeiroNoPrazo = ativos.findIndex((l) => /Vence em/.test(l.sla));
  expect(ultimoVencido).toBeGreaterThanOrEqual(0); // a demonstração tem vencidos
  expect(primeiroNoPrazo === -1 || ultimoVencido < primeiroNoPrazo).toBe(true);
  expect(padrao[0].sla).toMatch(/Vencido/);

  // Mais antigos: abertura crescente entre os ativos.
  await ordem.selectOption({ label: 'Mais antigos' });
  const antigos = (await linhas(page)).filter((l) => ativo(l.status)).map((l) => l.aberto);
  expect(antigos).toEqual([...antigos].sort((a, b) => a - b));

  // Mais novos: abertura decrescente.
  await ordem.selectOption({ label: 'Mais novos' });
  const novos = (await linhas(page)).filter((l) => ativo(l.status)).map((l) => l.aberto);
  expect(novos).toEqual([...novos].sort((a, b) => b - a));

  // Lembrado para a pessoa: sai e volta, continua "Mais novos".
  await nav(page).getByRole('button', { name: /^Hoje/ }).click();
  await irParaChamados(page);
  await expect(page.getByLabel('Ordenar por')).toHaveValue('novos');

  // Quadro usa a mesma ordem dentro da coluna.
  const abertosNaLista = (await linhas(page)).filter((l) => l.status === 'Aberto').map((l) => l.codigo);
  await page.getByRole('button', { name: 'Quadro', exact: true }).click();
  const noQuadro = await page
    .locator('.kanban-coluna-aberto .kanban-lista > li > *')
    .evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? '').split(':')[0]));
  expect(noQuadro).toEqual(abertosNaLista);
});

test('lote: resolver sem solução é barrado; com solução, resolve e publica a solução em cada chamado', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  await irParaChamados(page);
  await page.getByRole('button', { name: /Filtrar/ }).click();
  await page.getByLabel('Filtrar por status').selectOption('em_atendimento');
  await page.getByRole('button', { name: /^Ver \d+ chamados?$/ }).click();

  const antes = await linhas(page);
  expect(antes.length).toBeGreaterThanOrEqual(2);
  const [a, b] = antes.map((l) => l.codigo);
  await page.getByLabel(`Selecionar chamado ${a}`).check();
  await page.getByLabel(`Selecionar chamado ${b}`).check();
  await page.getByLabel('Status em lote').selectOption('resolvido');
  await page.getByRole('button', { name: 'Aplicar nos 2' }).click();

  // Confirmação mostra quantos e quais.
  const dialogo = page.getByRole('dialog', { name: 'Resolver 2 chamados?' });
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByTestId('lote-codigos')).toHaveText(`${a}, ${b}`);

  // Sem solução: barrado, nada muda.
  await dialogo.getByRole('button', { name: 'Registrar solução e resolver' }).click();
  await expect(dialogo.getByRole('alert')).toHaveText(/pelo menos 5 caracteres\. Sem ela, nada muda\./);
  await expect(dialogo).toBeVisible();
  await dialogo.getByLabel('Solução aplicada').fill('abc');
  await dialogo.getByRole('button', { name: 'Registrar solução e resolver' }).click();
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialogo).toHaveCount(0);
  const depoisDoCancelar = await linhas(page);
  expect(depoisDoCancelar.filter((l) => l.codigo === a || l.codigo === b).map((l) => l.status)).toEqual(['Em atendimento', 'Em atendimento']);

  // Com solução: resolve os dois.
  await page.getByRole('button', { name: 'Aplicar nos 2' }).click();
  await dialogo.getByLabel('Solução aplicada').fill('Troquei o cabo de rede e testei com a pessoa.');
  await dialogo.getByRole('button', { name: 'Registrar solução e resolver' }).click();
  await expect(page.getByText(/2 chamados alterados em lote/)).toBeVisible();

  // Saíram de "Em atendimento" e a solução está no chamado, como comentário público.
  await expect(page.getByLabel(`Selecionar chamado ${a}`)).toHaveCount(0);
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await page.getByRole('row', { name: new RegExp(`Abrir chamado ${a}:`) }).click();
  await expect(page.getByText('Solução: Troquei o cabo de rede e testei com a pessoa.').first()).toBeVisible();
  await expect(page.getByText('Resolvido', { exact: true }).first()).toBeVisible();
});

test('Hoje: "Ver os outros N" abre a fila já com o recorte "Precisa de você agora"', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  const regiao = page.getByRole('region', { name: 'Precisa de você agora' });
  await expect(regiao).toBeVisible();
  const total = Number(await regiao.locator('.hoje-fila-total').textContent());
  const rodape = regiao.getByRole('button', { name: /Ver os outros \d+ na fila de chamados|Ver todos os chamados/ });
  const texto = (await rodape.textContent()) ?? '';
  test.skip(!/Ver os outros/.test(texto), 'A demonstração não tem mais que 6 itens agora');
  await rodape.click();
  await expect(page.getByRole('heading', { name: 'Chamados', level: 1 })).toBeVisible();
  // Recorte aplicado: contador da fila = total do Hoje, e o filtro aparece ligado.
  await expect(page.locator('.contagem-fila')).toHaveText(String(total));
  await expect(page.getByRole('button', { name: /Filtrar/ })).toContainText('1');
  await page.getByRole('button', { name: /Filtrar/ }).click();
  await expect(page.getByRole('checkbox', { name: 'Precisa de você agora' })).toBeChecked();
});
