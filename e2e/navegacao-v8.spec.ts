import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, abrirConta, abrirHub, irPara, nav, tituloDoHub  } from './apoio-nav';

// Navegação simplificada (v8): 5 destinos diários + 3 hubs fechados + conta no
// rodapé para o técnico; 4 destinos (Novo em destaque) para o solicitante.

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

async function entrarComo(page: Page, nome: 'Alex Ribeiro' | 'Fernanda Rocha') {
  await entrarDemo(page, nome);
}

/** Botões visíveis da navegação, na ordem (o rótulo curto do celular fica de fora). */
const botoesDaNav = (page: Page) => nav(page).getByRole('button');

test('técnico: 5 destinos, hubs fechados por padrão e rodapé visível em 1440×900', async ({ page }) => {
  // Quem tinha o grupo antigo "Ferramentas" aberto também começa com os hubs fechados.
  await page.evaluate(() => localStorage.setItem('helpdesk-pro-nav-ferramentas', 'aberto'));
  await entrarComo(page, 'Alex Ribeiro');
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();

  await expect(botoesDaNav(page)).toHaveText(
    [/^Hoje$/, /^Chamados$/, /^Entrada\s*\d*$/, /^Base de conhecimento$/, /^Busca rápida/, /^Operação$/, /^Gestão$/, /^Configurações$/],
    { useInnerText: true },
  );
  await expect(nav(page).getByRole('button', { name: 'Hoje' })).toHaveAttribute('aria-current', 'page');

  // Novo chamado saiu da navegação e virou ação no topo de Hoje; chamados ativos sem contador.
  await expect(nav(page).getByRole('button', { name: /Novo/ })).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('button', { name: 'Novo chamado' })).toBeVisible();
  await expect(nav(page).getByRole('button', { name: 'Chamados', exact: true })).toBeVisible();

  for (const hub of ['Operação', 'Gestão', 'Configurações']) {
    await expect(tituloDoHub(page, hub)).toHaveAttribute('aria-expanded', 'false');
  }
  await expect(nav(page).getByRole('button', { name: /^Auditoria/ })).toHaveCount(0);

  // Rodapé (conta + selo) inteiro dentro da janela, sem rolar a barra lateral.
  const conta = page.getByRole('button', { name: /^Conta:/ });
  await expect(conta).toBeInViewport({ ratio: 1 });
  await expect(page.getByTitle(/Modo demonstração/)).toBeInViewport({ ratio: 1 });
});

test('técnico: abrir hub, navegar e lembrar o estado por hub', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await abrirHub(page, 'Operação');
  await nav(page).getByRole('button', { name: /^Escala de plantão/ }).click();
  await expect(page.getByRole('heading', { name: 'Escala de plantão' })).toBeVisible();
  await expect(page).toHaveURL(/#\/plantao$/);

  // Voltar para Hoje não fecha o hub; recarregar mantém Operação aberto e Gestão fechado.
  await irPara(page, 'Hoje');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  await expect(tituloDoHub(page, 'Operação')).toHaveAttribute('aria-expanded', 'true');
  await expect(tituloDoHub(page, 'Gestão')).toHaveAttribute('aria-expanded', 'false');

  // Fechar também é lembrado.
  await tituloDoHub(page, 'Operação').click();
  await page.reload();
  await expect(tituloDoHub(page, 'Operação')).toHaveAttribute('aria-expanded', 'false');
});

test('técnico: o hub da tela ativa abre sozinho (link direto)', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  await page.goto('/#/auditoria');
  await expect(page.getByRole('heading', { name: 'Auditoria' })).toBeVisible();
  await expect(tituloDoHub(page, 'Configurações')).toHaveAttribute('aria-expanded', 'true');
  await expect(nav(page).getByRole('button', { name: 'Auditoria' })).toHaveAttribute('aria-current', 'page');
  await expect(tituloDoHub(page, 'Gestão')).toHaveAttribute('aria-expanded', 'false');
});

test('técnico: Entrada com abas E-mail | Chat que trocam de rota', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Entrada');
  await expect(page).toHaveURL(/#\/caixa$/);
  const abas = page.getByRole('navigation', { name: 'Entrada' });
  await expect(abas.getByRole('button', { name: /^E-mail/ })).toHaveAttribute('aria-current', 'page');

  await abas.getByRole('button', { name: /^Chat/ }).click();
  await expect(page).toHaveURL(/#\/chat$/);
  await expect(abas.getByRole('button', { name: /^Chat/ })).toHaveAttribute('aria-current', 'page');
  // A Entrada continua marcada na navegação enquanto se está no chat.
  await expect(nav(page).getByRole('button', { name: /^Entrada/ })).toHaveAttribute('aria-current', 'page');
});

test('técnico: menu da conta é acessível (abre, setas, Esc devolve o foco)', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  const botao = page.getByRole('button', { name: /^Conta:/ });
  await expect(botao).toHaveAttribute('aria-haspopup', 'menu');
  await expect(botao).toHaveAttribute('aria-expanded', 'false');

  const menu = await abrirConta(page);
  for (const item of ['Meu perfil', 'Segurança da conta', 'Aplicativo', 'Meus dados', 'Atalhos de teclado', 'Voltar aos dados de exemplo', 'Sair']) {
    await expect(menu.getByRole('menuitem', { name: item, exact: true })).toBeVisible();
  }
  await expect(menu.getByRole('menuitem', { name: /Central de ajuda pública/ })).toHaveAttribute('target', '_blank');
  // Tema e instalar têm casa única (Perfil/Aplicativo): fora do menu.
  await expect(menu.getByRole('menuitem', { name: /^Usar tema/ })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: /Instalar o app/ })).toHaveCount(0);

  // Foco no primeiro item; seta para baixo anda; Esc fecha e devolve o foco ao botão.
  await expect(menu.getByRole('menuitem', { name: 'Meu perfil' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Segurança da conta' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(botao).toHaveAttribute('aria-expanded', 'false');
  await expect(botao).toBeFocused();
  // Esc do menu não vaza para a tela (continua em Hoje).
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();

  // Atalhos de teclado pelo menu, com os rótulos novos.
  await (await abrirConta(page)).getByRole('menuitem', { name: 'Atalhos de teclado' }).click();
  const ajuda = page.getByRole('dialog', { name: 'Atalhos de teclado' });
  await expect(ajuda.getByText('Hoje (painel do dia)')).toBeVisible();
  await expect(ajuda.getByText('Entrada (e-mail e chat)')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(botao).toBeFocused();
});

test('técnico: seletor de empresa só nas telas que ele filtra, fora da barra lateral', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await expect(page.getByRole('complementary').getByLabel('Filtrar por empresa')).toHaveCount(0);
  await expect(page.getByRole('main').getByLabel('Filtrar por empresa')).toBeVisible();

  await page.getByRole('main').getByLabel('Filtrar por empresa').selectOption({ label: 'Clínica Vitta Saúde' });
  await irPara(page, 'Base de conhecimento');
  await expect(page.getByRole('heading', { name: 'Base de conhecimento' })).toBeVisible();
  await expect(page.getByLabel('Filtrar por empresa')).toHaveCount(0);

  // Filtro persiste ao voltar para uma tela filtrada.
  await irPara(page, 'Chamados');
  await expect(page.getByLabel('Filtrar por empresa').locator('option:checked')).toHaveText('Clínica Vitta Saúde');
});

test('solicitante: 4 destinos com Novo chamado em destaque e conta no rodapé', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  await expect(page.getByRole('heading', { name: 'Meus chamados' })).toBeVisible();

  // v8.16: Início pode trazer o contador de chamados que pedem atenção (ver v816-digitado.spec.ts).
  await expect(botoesDaNav(page)).toHaveText([/^Início(\s+\d+)?$/, /^Serviços$/, /^Novo chamado$/, /^Ajuda$/, /^Busca rápida/], {
    useInnerText: true,
  });
  await expect(nav(page).getByRole('button', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: /^Conta:/ })).toBeInViewport({ ratio: 1 });

  // Conta sem chat (casa é a aba da Ajuda): equipamentos, aplicativo e meus dados.
  const menu = await abrirConta(page);
  for (const item of ['Meus equipamentos', 'Aplicativo', 'Meus dados', 'Sair']) {
    await expect(menu.getByRole('menuitem', { name: item, exact: true })).toBeVisible();
  }
  await expect(menu.getByRole('menuitem', { name: 'Voltar aos dados de exemplo' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Chat com a TI' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await irPara(page, 'Chat com a TI');
  await expect(page.getByRole('heading', { name: 'Chat com a TI' })).toBeVisible();
  // O chat é parte da Ajuda: o item fica marcado.
  await expect(nav(page).getByRole('button', { name: 'Ajuda' })).toHaveAttribute('aria-current', 'page');

  await nav(page).getByRole('button', { name: 'Novo chamado' }).click();
  await expect(page.getByLabel(/Título do problema/)).toBeVisible();
});

test.describe('celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('técnico: barra inferior enxuta, topo mínimo e filtro de empresa sem truncar', async ({ page }) => {
    await entrarDemo(page, 'Alex Ribeiro');
    await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
    for (const destino of ['Hoje', 'Chamados', 'Novo', /^Entrada/, 'Mais']) {
      await expect(nav(page).getByRole('button', { name: destino })).toBeVisible();
    }
    await expect(nav(page).getByRole('button', { name: 'Operação' })).toBeHidden();
    await expect(page.locator('.marca-tela')).toBeVisible();
    await expect(page.locator('.marca-tela')).toHaveAttribute('data-titulo', 'Hoje');

    const filtro = page.getByLabel('Filtrar por empresa');
    await expect(filtro).toBeVisible();
    const caixa = await filtro.boundingBox();
    expect(caixa!.width).toBeGreaterThan(200);
    await expect(page.locator('.seletor-empresa-topo')).toHaveCount(0);

    await nav(page).getByRole('button', { name: 'Mais' }).tap();
    const folha = page.getByRole('dialog', { name: 'Mais' });
    await expect(folha.getByRole('region', { name: 'Conta' }).getByRole('button', { name: 'Sair' })).toBeVisible();
    await folha.getByRole('region', { name: 'Configurações' }).getByRole('button', { name: /^Auditoria/ }).tap();
    await expect(page.getByRole('heading', { name: 'Auditoria' })).toBeVisible();
    await expect(nav(page).getByRole('button', { name: 'Mais' })).toHaveClass(/ativo/);
  });

  test('solicitante: Início, Serviços, Novo, Ajuda e Mais', async ({ page }) => {
    await entrarDemo(page, 'Fernanda Rocha');
    for (const destino of ['Início', 'Serviços', 'Novo', 'Ajuda', 'Mais']) {
      await expect(nav(page).getByRole('button', { name: destino })).toBeVisible();
    }
    await nav(page).getByRole('button', { name: 'Ajuda' }).tap();
    await expect(page.getByRole('heading', { name: 'Ajuda' })).toBeVisible();
  });
});
