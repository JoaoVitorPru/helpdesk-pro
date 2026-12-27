import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, abaDaEntrada, irPara, nav  } from './apoio-nav';

// v8, sessão 6: Entrada (caixa de e-mail + chat), notificações e selo Demo nas ferramentas.

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

const entrarComo = (page: Page, nome: 'Alex Ribeiro' | 'Fernanda Rocha') => entrarDemo(page, nome);

test.describe('computador', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('ferramentas simuladas: um selo de escopo no cabeçalho, sem parágrafo longo', async ({ page }) => {
    await entrarComo(page, 'Alex Ribeiro');
    // O selo diz o escopo honesto da tela: "Demo" na demonstração; a caixa
    // de e-mail é simulada nos dois modos, então o selo dela é "Simulado".
    const seloPorTela: Record<string, string> = {
      Entrada: 'Simulado',
      'Aprovações': 'Demo',
      'Automação e triagem': 'Demo',
      'API e webhooks': 'Demo',
      Empresas: 'Demo',
      Auditoria: 'Demo',
      'Cargos e permissões': 'Demo',
    };
    for (const [tela, rotuloSelo] of Object.entries(seloPorTela)) {
      await irPara(page, tela);
      const cabecalho = page.getByRole('main').locator('header.cabecalho').first();
      const selo = cabecalho.getByRole('button', { name: rotuloSelo, exact: true });
      await expect(selo, tela).toHaveCount(1);
      // A explicação continua acessível (title + descrição), só não ocupa a dobra.
      await expect(selo, tela).toHaveAttribute('title', /.{40,}/);
      await expect(selo, tela).toHaveAccessibleDescription(/.{40,}/);
      await expect(page.getByRole('main').locator('.selo-simulado'), tela).toHaveCount(1);
    }
    // Avisos que a pessoa precisa para agir continuam como texto curto (aqui: a API e a chave service_role).
    await irPara(page, 'API e webhooks');
    await expect(page.getByText(/Nunca use a chave service_role fora do servidor/)).toBeVisible();
  });

  test('caixa de e-mail: lista com remetente, assunto, quando e estado; uma ação principal na leitura', async ({ page }) => {
    await entrarComo(page, 'Alex Ribeiro');
    await irPara(page, 'Entrada');
    const main = page.getByRole('main');
    const primeiro = page.getByTestId('email-item').first();
    await expect(primeiro.locator('.email-remetente')).not.toBeEmpty();
    await expect(primeiro.locator('time')).toBeVisible();
    await expect(primeiro.locator('.badge')).toHaveText(/^(Novo|Resposta ao CH-\d+)$/);
    // Nada de botão primário antes de escolher um e-mail; importar .eml é discreto.
    await expect(main.locator('.botao-primario')).toHaveCount(0);
    await expect(main.getByRole('button', { name: 'Importar .eml' })).toHaveClass(/link-acao/);

    await page.getByTestId('email-item').filter({ hasText: 'Scanner da multifuncional' }).getByRole('button').click();
    await expect(main.locator('.botao-primario')).toHaveCount(1);
    await expect(main.locator('.botao-primario')).toHaveText(/Converter em chamado/);
    await expect(page.getByTestId('email-leitura').getByRole('button', { name: 'Arquivar' })).toHaveClass(/botao-secundario/);
  });

  test('chat: estado vazio curto com uma ação; responder é a ação principal', async ({ page }) => {
    // Começa sem conversas para ver o estado vazio.
    await entrarComo(page, 'Alex Ribeiro');
    await page.evaluate(() => localStorage.setItem('helpdesk-pro-v4:demo:conversas', '[]'));
    await page.reload();
    await irPara(page, 'Entrada');
    await abaDaEntrada(page, 'Chat');
    const main = page.getByRole('main');
    const vazio = main.locator('.chat-fila .estado-vazio');
    await expect(vazio).toContainText('Nenhuma conversa agora');
    // Uma ação só, e sem painel de conversa vazio ao lado.
    await expect(vazio.getByRole('button')).toHaveCount(1);
    await expect(main.locator('.chat-conversa')).toHaveCount(0);
    await vazio.getByRole('button', { name: 'Simular visitante' }).click();
    await expect(main.getByTestId('chat-fila-item').filter({ hasText: /visitante simulado/ })).toHaveCount(1);
    // Uma conversa aberta: o único primário é enviar a resposta.
    await expect(main.locator('.botao-primario')).toHaveCount(1);
    await expect(main.locator('.botao-primario')).toHaveAccessibleName('Enviar mensagem');
    await main.getByLabel('Resposta ao visitante').fill('Oi! Vou verificar o Wi-Fi da sala.');
    await main.getByRole('button', { name: 'Enviar mensagem' }).click();
    await expect(main.getByTestId('chat-msg').filter({ hasText: 'Vou verificar o Wi-Fi' })).toBeVisible();
    // Visitante simulado responde, marcado como simulado.
    await expect(main.locator('.chat-msg-outra .selo-simulado').first()).toBeVisible();
    await main.getByRole('button', { name: 'Virar chamado agora' }).click();
    await expect(main.getByRole('button', { name: /^Abrir CH-\d+/ })).toBeVisible();
  });

  test('sininho: contador com teto 9+, grupo leva à fila', async ({ page }) => {
    await entrarComo(page, 'Alex Ribeiro');
    const sino = page.getByRole('button', { name: /^Notificações/ });
    // O leitor de tela ouve o número real; o desenho para em 9+.
    // (A automação pode gerar avisos logo após entrar: lê os dois juntos até estabilizar.)
    await expect(async () => {
      const nome = (await sino.getAttribute('aria-label')) ?? '';
      const n = Number(/\((\d+) ao todo\)/.exec(nome)?.[1] ?? /(\d+) não/.exec(nome)?.[1] ?? 0);
      expect(n).toBeGreaterThan(0);
      expect(await page.locator('.sino-contador').textContent()).toBe(n > 9 ? '9+' : String(n));
    }).toPass({ timeout: 5000 });

    await sino.click();
    const painel = page.getByRole('dialog', { name: 'Notificações' });
    // v8.16: abrir não lê tudo, então "Marcar todas como lidas" fica à mão.
    await expect(painel.getByRole('button', { name: 'Marcar todas como lidas' })).toBeVisible();
    await painel.getByRole('button', { name: /^\d+ chamados com SLA (em risco|vencido)/ }).first().click();
    await expect(painel).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Chamados', exact: true })).toBeVisible();
  });
});

test.describe('celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('caixa de e-mail: lista → leitura → voltar', async ({ page }) => {
    await entrarDemo(page, 'Alex Ribeiro');
    await nav(page).getByRole('button', { name: /^Entrada/ }).tap();
    const item = page.getByTestId('email-item').filter({ hasText: 'Scanner da multifuncional' });
    await item.getByRole('button').tap();
    const leitura = page.getByTestId('email-leitura');
    await expect(leitura.getByRole('heading', { name: /Scanner da multifuncional/ })).toBeInViewport();
    // A lista sai de cena; volta pelo botão "Caixa".
    await expect(item).toBeHidden();
    await leitura.getByRole('button', { name: 'Caixa' }).tap();
    await expect(leitura).toHaveCount(0);
    await expect(item).toBeVisible();
    const rolagemLateral = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(rolagemLateral).toBeLessThanOrEqual(0);
  });

  test('toast fica acima da barra inferior e não cobre a folha Mais', async ({ page }) => {
    await entrarDemo(page, 'Alex Ribeiro');
    await nav(page).getByRole('button', { name: /^Entrada/ }).tap();
    await page.getByTestId('email-item').filter({ hasText: 'Scanner da multifuncional' }).getByRole('button').tap();
    await page.getByTestId('email-leitura').getByRole('button', { name: 'Converter em chamado' }).tap();
    const toast = page.locator('.toast').filter({ hasText: /E-mail convertido/ });
    await expect(toast).toBeVisible();

    const barra = await nav(page).boundingBox();
    const caixaToast = await toast.boundingBox();
    expect(caixaToast!.y + caixaToast!.height).toBeLessThanOrEqual(barra!.y);

    await nav(page).getByRole('button', { name: 'Mais' }).tap();
    const folha = page.locator('.modal').filter({ has: page.getByRole('heading', { name: 'Mais' }) });
    await expect(folha).toBeVisible();
    await expect(toast).toBeVisible();
    // Espera a folha terminar de subir antes de medir.
    await expect(async () => {
      const caixaFolha = await folha.boundingBox();
      const toastAgora = await toast.boundingBox();
      expect(toastAgora!.y + toastAgora!.height).toBeLessThanOrEqual(caixaFolha!.y);
    }).toPass({ timeout: 2000 });

    // Dispensa curta: some sozinho em poucos segundos.
    await expect(toast).toHaveCount(0, { timeout: 5000 });
  });
});
