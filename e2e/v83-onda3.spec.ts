import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, irPara, nav, sair  } from './apoio-nav';

// v8.3 — Onda 3: base governada (dono/validade/busca sem resultado/editor),
// rascunho de chamado resolvido, NPS/CES + loop, AutoQA por regras e VoC.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

async function entrarComo(page: Page, nome: string) {
  await entrarDemo(page, nome);
}

async function abrirGovernanca(page: Page) {
  await nav(page).getByRole('button', { name: /^Base de conhecimento/ }).click();
  await page.getByRole('button', { name: 'Governança da base' }).click();
  await expect(page.getByRole('heading', { name: /Governança da base/ })).toBeVisible();
}

test('governança: dono, validade, busca sem resultado, lacunas e editor publica', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await abrirGovernanca(page);

  await page.getByRole('button', { name: /Artigos: dono, validade e publicação/ }).click();
  await expect(page.getByText(/dono: Equipe de suporte/).first()).toBeVisible();

  await page.getByRole('button', { name: /Procuraram e não acharam/ }).click();
  await expect(page.getByText(/trocar toner da impressora/)).toBeVisible();
  await expect(page.getByText(/central pública/).first()).toBeVisible();

  await page.getByRole('button', { name: /Lacunas da base/ }).click();
  await expect(page.getByText(/chamados · \d+ artigos publicados/).first()).toBeVisible();

  // Editor completo: criar e publicar aparece na lista da base.
  await page.getByRole('button', { name: 'Novo artigo' }).click();
  await page.getByLabel('Título').fill('Como trocar o toner da impressora');
  await page.getByLabel(/Conteúdo/).fill(
    'Sintomas: a impressora pede troca de toner e para de imprimir.\n1. Abra a tampa frontal da impressora.\n2. Retire o cartucho antigo e encaixe o novo até travar.\n3. Feche a tampa e imprima uma página de teste.',
  );
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(page.getByText(/Como trocar o toner da impressora/).first()).toBeVisible();
  await page.getByRole('button', { name: /Voltar aos artigos/ }).click();
  await page.getByLabel('Buscar artigos').fill('trocar toner');
  await expect(page.getByText('Como trocar o toner da impressora')).toBeVisible();
});

test('busca interna sem resultado entra na governança', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await nav(page).getByRole('button', { name: /^Base de conhecimento/ }).click();
  await page.getByLabel('Buscar artigos').fill('xyzabc inexistente');
  await expect(page.getByText('Nenhum artigo encontrado')).toBeVisible();
  await page.waitForTimeout(1300); // debounce do registro
  await page.getByRole('button', { name: 'Governança da base' }).click();
  await page.getByRole('button', { name: /Procuraram e não acharam/ }).click();
  await expect(page.getByText(/xyzabc inexistente/)).toBeVisible();
  await expect(page.getByText(/base interna/).first()).toBeVisible();
});

test('rascunho de artigo a partir de chamado resolvido, revisa e publica', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await nav(page).getByRole('button', { name: /^Chamados/ }).click();
  // CH-1043 está resolvido nos dados de exemplo.
  await page.getByText(/CH-1043/).first().click();
  await page.getByRole('button', { name: /Avaliação automática por regras/ }).click();
  await expect(page.getByText(/Método local, sem IA generativa/)).toBeVisible();
  await page.getByRole('button', { name: 'Criar rascunho de artigo desta solução' }).click();
  await expect(page.getByRole('heading', { name: /Governança da base/ })).toBeVisible();
  await expect(page.getByText(/veio do CH-1043/)).toBeVisible();
  await page.getByRole('button', { name: 'Revisar e publicar' }).first().click();
  await expect(page.getByText(/Rascunho gerado do chamado CH-1043/)).toBeVisible();
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(page.getByText(/Publicado ·/).first()).toBeVisible();
});

test('NPS/CES do solicitante e nota baixa vira tarefa de loop', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  // Chamado resolvido dela aguardando avaliação (dados de exemplo).
  await page.getByRole('button', { name: /Ramal telefônico sem tom/ }).click();
  // O caminho curto vem primeiro (resolveu/não resolveu + nota); NPS/CES só
  // depois da nota principal — nunca três perguntas antes do "não resolveu".
  await expect(page.getByRole('heading', { name: 'O problema foi resolvido?' })).toBeVisible();
  await page.getByRole('radio', { name: /2 estrelas/ }).click();
  await page.getByRole('button', { name: 'Enviar avaliação' }).click();
  await expect(page.getByRole('heading', { name: 'Mais duas perguntas rápidas' })).toBeVisible();
  await page.getByRole('button', { name: '3', exact: true }).click();
  await page.getByRole('button', { name: 'Muito difícil' }).click();
  await page.getByLabel(/Quer contar mais/).fill('Demorou demais e ninguém avisou nada.');
  await page.getByRole('button', { name: 'Enviar respostas' }).click();
  await expect(page.getByText(/Obrigado pelas respostas/).first()).toBeVisible();

  await sair(page);
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Relatórios personalizados');
  await page.getByRole('button', { name: /Qualidade e voz do cliente/ }).click();
  await expect(page.getByText(/Fechamento de loop/)).toBeVisible();
  await expect(page.getByText(/NPS 3 de 10/).first()).toBeVisible();
  await expect(page.getByText(/sinal negativo no texto/).first()).toBeVisible();
});

test('qualidade e voz do cliente no hub de Gestão: NPS, AutoQA e tendências', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Relatórios personalizados');
  await page.getByRole('button', { name: /Qualidade e voz do cliente/ }).click();
  await expect(page.getByText(/NPS \(recomendaria o suporte\?\)/)).toBeVisible();
  await expect(page.getByText(/Esforço \(CES\)/)).toBeVisible();
  await expect(page.getByText(/Avaliação automática por regras \(AutoQA local\)/)).toBeVisible();
  await expect(page.getByText(/Não é IA nem avaliação humana/)).toBeVisible();
  await expect(page.getByText(/Voz do cliente — temas em alta/)).toBeVisible();
  await expect(page.getByText(/nota baixa vira tarefa/)).toBeVisible();
});

test('central pública registra busca sem resultado', async ({ page }) => {
  await page.goto('/#/ajuda');
  await page.getByLabel(/Buscar/).first().fill('xyzabc publico');
  await expect(page.getByText(/0 artigos/)).toBeVisible();
  await page.waitForTimeout(1300);
  const buscas = await page.evaluate(() => {
    const bruto = localStorage.getItem('helpdesk-pro-v4:demo:onda3');
    return bruto ? (JSON.parse(bruto).buscasSemResultado as { termo: string; origem: string }[]) : [];
  });
  expect(buscas.some((b) => b.termo.includes('xyzabc') && b.origem === 'publica')).toBe(true);
});
