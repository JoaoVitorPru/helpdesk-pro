import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, irPara, sair  } from './apoio-nav';

// v8.5 — Onda 5: MFA (demo rotulada), onboarding, governança do assistente,
// correlação explicável, ESM (RH/Facilities/Financeiro), retenção LGPD e
// SDK/MCP documentados.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

async function entrarComo(page: Page, nome: string) {
  await entrarDemo(page, nome);
}

/**
 * Primeiros passos do solicitante mora abaixo do conteúdo da Início e só
 * aparece sem chamado em andamento (quem já tem chamado aberto não precisa
 * do tour empurrando a tela). A Fernanda da demo tem chamado ativo: prova
 * que a região some nesse caso, fecha os chamados dela no armazenamento
 * local da demo e recarrega para exercitar avanço/dispensa.
 */
async function entrarSolicitanteSemChamadoAberto(page: Page) {
  await entrarComo(page, 'Fernanda Rocha');
  await expect(page.getByRole('heading', { name: /Fernanda/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Primeiros passos' })).toBeHidden();
  await page.evaluate(() => {
    const chave = 'helpdesk-pro-chamados-v1';
    const chamados = JSON.parse(localStorage.getItem(chave) ?? '[]') as Array<Record<string, unknown>>;
    for (const c of chamados) {
      if (
        c.solicitante === 'Fernanda Rocha' &&
        ['aberto', 'em_atendimento', 'aguardando_solicitante'].includes(String(c.status))
      ) {
        c.status = 'fechado';
      }
    }
    localStorage.setItem(chave, JSON.stringify(chamados));
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: /Fernanda/ })).toBeVisible();
}

test('onboarding do solicitante: passos guiados, avanço e dispensa que persiste', async ({ page }) => {
  await entrarSolicitanteSemChamadoAberto(page);
  const passos = page.getByRole('region', { name: 'Primeiros passos' });
  await expect(passos).toBeVisible();
  // Abaixo do conteúdo principal da Início, não empurrando o convite.
  const convite = await page.getByRole('region', { name: 'Precisa de ajuda?' }).boundingBox();
  const caixaPassos = await passos.boundingBox();
  expect(convite).not.toBeNull();
  expect(caixaPassos).not.toBeNull();
  expect(caixaPassos!.y).toBeGreaterThan(convite!.y);
  await expect(passos.getByText('0 de 4')).toBeVisible();
  await expect(passos.getByText(/Precisa de ajuda\? Abra um chamado/)).toBeVisible();
  await passos.getByRole('button', { name: 'Já sei, próximo' }).click();
  await expect(passos.getByText('1 de 4')).toBeVisible();
  await expect(passos.getByText(/Pedidos prontos nos Serviços/)).toBeVisible();
  await passos.getByRole('button', { name: 'Ver serviços' }).click();
  await expect(page.getByRole('heading', { name: 'Catálogo de serviços' })).toBeVisible();
  await page.getByRole('button', { name: /^Início/ }).first().click();
  await expect(page.getByRole('region', { name: 'Primeiros passos' }).getByText('2 de 4')).toBeVisible();
  await page.getByRole('button', { name: 'Não mostrar de novo' }).click();
  await expect(page.getByRole('region', { name: 'Primeiros passos' })).toBeHidden();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Primeiros passos' })).toBeHidden();
});

test('onboarding do técnico aparece no Hoje e some ao dispensar', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  const passos = page.getByRole('region', { name: 'Primeiros passos' });
  await expect(passos.getByText(/Sua fila fica em Chamados/)).toBeVisible();
  await passos.getByRole('button', { name: 'Não mostrar de novo' }).click();
  await expect(passos).toBeHidden();
});

test('MFA na demonstração é rotulado e não finge QR/código', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Segurança da conta');
  await expect(page.getByRole('heading', { name: /Segurança da conta/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Verificação em duas etapas' })).toBeVisible();
  await expect(page.getByText(/nada de QR ou código de mentira/)).toBeVisible();
  await expect(page.locator('img.mfa-qr')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Ativar com aplicativo/ })).toHaveCount(0);
});

test('correlação: chamados parecidos com motivos, aceitar cria problema ligado', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Problemas e mudanças');
  const painel = page.getByRole('region', { name: 'Chamados parecidos recentes' });
  await expect(painel).toBeVisible();
  await expect(painel.getByText(/2 chamados · palavras em comum/)).toBeVisible();
  await expect(painel.getByText(/CH-1044/)).toBeVisible();
  await expect(painel.getByText(/CH-1039/)).toBeVisible();
  await painel.getByRole('button', { name: 'Criar problema com estes chamados' }).click();
  await expect(page.getByText(/Problema PB-\d+ criado com 2 chamados ligados/)).toBeVisible();
  await expect(page.getByText(/Possível causa comum/)).toBeVisible();
});

test('correlação: recusar não sugere o mesmo grupo de novo', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Problemas e mudanças');
  const painel = page.getByRole('region', { name: 'Chamados parecidos recentes' });
  await painel.getByRole('button', { name: 'Não é a mesma causa' }).click();
  await expect(page.getByRole('region', { name: 'Chamados parecidos recentes' })).toBeHidden();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Chamados parecidos recentes' })).toBeHidden();
});

test('ESM: serviço de RH pelo catálogo cai na fila de Recursos Humanos', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  await page.getByRole('button', { name: /^Serviços/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Catálogo de serviços' })).toBeVisible();
  await page.getByRole('button', { name: 'RH', exact: true }).click();
  await expect(page.getByText(/Férias e afastamento/)).toBeVisible();
  await expect(page.getByText(/Quem atende: Recursos humanos/).first()).toBeVisible();
  await page.getByRole('button', { name: /Férias e afastamento/ }).click();
  await page.getByLabel(/O que você precisa/).selectOption('Programar férias');
  await page.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(page.getByRole('heading', { name: /Férias e afastamento \(RH\): Programar férias/ })).toBeVisible();

  await sair(page);
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Equipes e filas');
  await page.getByRole('button', { name: 'Fila', exact: true }).click();
  await page.getByRole('button', { name: 'Recursos Humanos 1' }).click();
  await expect(page.getByText(/Férias e afastamento/).first()).toBeVisible();
});

test('assistente: desligar por empresa esconde resumo/sugestão e registra na auditoria', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Assistente local');
  await expect(page.getByRole('heading', { name: 'Assistente local' })).toBeVisible();
  await page.getByLabel(/Vetor Contabilidade/).uncheck();
  await expect(page.getByText(/Assistente desligado para Vetor Contabilidade/)).toBeVisible();

  // Chamado da Vetor (CH-1048, da Fernanda): sem resumo nem sugestão.
  await page.goto('/#/chamado/CH-1048');
  await expect(page.getByRole('heading', { name: /Outlook não sincroniza/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Resumo automático/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sugerir resposta' })).toHaveCount(0);

  await irPara(page, 'Auditoria');
  await expect(page.locator('strong', { hasText: 'Ligou/desligou o assistente' }).first()).toBeVisible();
});

test('assistente: uso fica na auditoria e PII não aparece no resumo', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  await page.getByRole('button', { name: /^Novo chamado/ }).first().click();
  await page.getByLabel(/Título/).fill('VPN não conecta em casa');
  await page
    .getByLabel(/Descrição|Conte o que/)
    .first()
    .fill('A VPN não conecta desde ontem. Meu CPF é 123.456.789-09 e meu celular é (47) 99780-4907, podem ligar.');
  await page.getByRole('button', { name: /Enviar|Abrir chamado|Criar/ }).last().click();
  await expect(page.getByText(/VPN não conecta em casa/).first()).toBeVisible();

  await sair(page);
  await entrarComo(page, 'Alex Ribeiro');
  await page.getByRole('button', { name: /^Chamados/ }).first().click();
  await page.getByText('VPN não conecta em casa').first().click();
  const resumo = page.getByRole('button', { name: /Resumo automático/ });
  await expect(resumo).toBeVisible();
  await resumo.click();
  await expect(page.getByText(/123\.456\.789-09/)).toHaveCount(1); // só na descrição original
  await irPara(page, 'Auditoria');
  await expect(page.locator('strong', { hasText: 'Usou o assistente local' }).first()).toBeVisible();
});

test('retenção LGPD: prévia, confirmação e anonimização sem apagar', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Retenção de dados');
  await expect(page.getByRole('heading', { name: 'Retenção de dados' })).toBeVisible();
  const painel = page.getByRole('region', { name: /Retenção de chamados fechados/ });
  await expect(painel).toBeVisible();
  await painel.getByLabel('Política de retenção ativa').check();
  await painel.getByLabel(/Fechado há mais de/).fill('12');
  await expect(painel.getByText(/Prévia:/)).toBeVisible();
  const aplicar = painel.getByRole('button', { name: /Aplicar em \d+ chamado/ });
  await expect(aplicar).toBeVisible();
  await aplicar.click();
  await page.getByRole('button', { name: 'Anonimizar agora' }).click();
  await expect(page.getByText(/anonimizado\(s\) pela retenção/)).toBeVisible();
  await irPara(page, 'Auditoria');
  await expect(page.locator('strong', { hasText: 'Aplicou retenção LGPD' }).first()).toBeVisible();
});

test('SDK/MCP documentados na tela de integrações, sem fingir serviço hospedado', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'API e webhooks');
  await page.getByRole('button', { name: /Documentação|API/ }).first().click().catch(() => undefined);
  await expect(page.getByRole('heading', { name: /SDK e MCP/ })).toBeVisible();
  await expect(page.getByText(/Não há pacote no npm nem servidor hospedado/)).toBeVisible();
  await expect(page.getByText(/tools\/mcp-server\.mjs/).first()).toBeVisible();
});

test('mobile: primeiros passos e segurança cabem na tela do celular', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await entrarSolicitanteSemChamadoAberto(page);
  const passos = page.getByRole('region', { name: 'Primeiros passos' });
  await expect(passos).toBeVisible();
  const caixa = await passos.boundingBox();
  expect(caixa).not.toBeNull();
  expect(caixa!.width).toBeLessThanOrEqual(390);
  await page.goto('/#/seguranca');
  await expect(page.getByRole('heading', { name: 'Verificação em duas etapas' })).toBeVisible();
});
