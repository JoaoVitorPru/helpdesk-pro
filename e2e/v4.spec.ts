import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, irPara, nav, pularApresentacao, sair  } from './apoio-nav';

// Fluxos principais da versão 4 (tudo na demonstração local, sem rede).
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});


async function entrarComo(page: Page, nome: 'Alex Ribeiro' | 'Fernanda Rocha') {
  await entrarDemo(page, nome);
}


const EML = [
  'From: =?UTF-8?Q?Patr=C3=ADcia_Lima?= <patricia.lima@empresa.example>',
  'Subject: =?UTF-8?Q?Acesso_=C3=A0_pasta_do_RH_negado?=',
  'Content-Type: text/plain; charset="UTF-8"',
  'Content-Transfer-Encoding: quoted-printable',
  '',
  'Desde a troca de computador n=C3=A3o consigo abrir a pasta do RH. Aparece acesso negado.',
  '',
].join('\r\n');

test('e-mail vira chamado; macro em 1 clique; resposta sai como e-mail (simulado)', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Entrada');
  await expect(page.getByRole('heading', { name: 'Caixa de e-mail' })).toBeVisible();
  // Simulação rotulada por um selo discreto ("Simulado": vale nos dois
  // modos, não só na demo); a explicação abre ao tocar.
  const selo = page.getByRole('button', { name: 'Simulado', exact: true });
  await expect(selo).toHaveAttribute('title', /Caixa simulada nos dois modos: os e-mails aqui são exemplos/);
  await selo.click();
  await expect(page.getByRole('note')).toContainText('Nenhuma caixa de e-mail real é lida e nenhum e-mail é enviado');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('note')).toBeHidden();

  // Lista sem formulário em cada item: decidir acontece na leitura do e-mail escolhido.
  await expect(page.getByTestId('email-item').getByRole('combobox')).toHaveCount(0);
  await expect(page.getByTestId('email-item').getByRole('button', { name: 'Converter em chamado' })).toHaveCount(0);
  await page.getByTestId('email-item').filter({ hasText: 'Scanner da multifuncional' }).getByRole('button').click();
  const leitura = page.getByTestId('email-leitura');
  await expect(leitura.getByRole('heading', { name: /Scanner da multifuncional/ })).toBeVisible();
  await expect(leitura.getByText(/Triagem: Categoria Impressora/)).toBeVisible();
  await leitura.getByRole('button', { name: 'Converter em chamado' }).click();
  await expect(page.getByText(/E-mail convertido no chamado CH-\d+/)).toBeVisible();
  // O e-mail sai de "Novos", mas a leitura continua aberta mostrando o resultado.
  await expect(leitura.getByText(/^Virou CH-\d+$/)).toBeVisible();
  await expect(page.getByTestId('email-item').filter({ hasText: 'Scanner da multifuncional' })).toHaveCount(0);

  await page.getByRole('button', { name: /Processados/ }).click();
  await page.getByTestId('email-item').filter({ hasText: 'Scanner da multifuncional' }).getByRole('button').click();
  await expect(page.getByTestId('email-item').filter({ hasText: 'Scanner da multifuncional' })).toContainText(/Virou CH-\d+/);
  await page.getByTestId('email-leitura').getByRole('button', { name: /^Abrir CH-/ }).click();
  await expect(page.getByRole('heading', { name: 'Scanner da multifuncional não envia para o e-mail' })).toBeVisible();
  await expect(page.getByText(/Quem pediu por e-mail · carlos\.mendes@empresa\.example/)).toBeVisible();
  // Regra padrão "Impressoras com a Beatriz" atuou na criação (registrado no Histórico, recolhido).
  await page.getByRole('button', { name: /^Histórico/ }).click();
  await expect(page.getByText(/Automação “Impressoras com a Beatriz”/)).toBeVisible();

  // Macro em 1 clique, dentro do campo de resposta: atribui a mim, inicia o atendimento e publica o texto.
  const resposta = page.getByRole('form', { name: 'Responder' });
  await resposta.getByRole('button', { name: 'Usar macro' }).click();
  await resposta.getByRole('group', { name: 'Macros' }).getByRole('button', { name: 'Recebido, já estou vendo', exact: true }).click();
  await expect(resposta.getByRole('group', { name: 'Macros' })).toHaveCount(0);
  await expect(page.getByText(/Olá, Carlos! Recebi o chamado CH-\d+ e já comecei a olhar/)).toBeVisible();
  await expect(page.getByText(/Macro “Recebido, já estou vendo” aplicada por Alex Ribeiro/)).toBeVisible();
  await expect(page.getByLabel('Técnico responsável')).toHaveValue(/Alex Ribeiro/);

  // Resposta como e-mail: prévia com o código no assunto e registro honesto
  // de simulação — "registrar", nunca "enviar": nenhum e-mail sai ainda.
  await page.getByPlaceholder(/Responder como/).fill('Ajustei o SMTP da multifuncional. Pode testar?');
  await expect(page.getByLabel(/Registrar como e-mail para carlos\.mendes@empresa\.example \(simulado — nenhum e-mail sai ainda\)/)).toBeChecked();
  const previa = page.getByRole('figure', { name: 'Prévia do e-mail de saída' });
  await expect(previa).toContainText(/Re: \[CH-\d+\] Scanner da multifuncional/);
  await expect(previa).toContainText('nenhum e-mail sai ainda');
  await page.getByRole('button', { name: 'Responder e registrar e-mail simulado' }).click();
  await expect(page.getByText('Resposta registrada. O e-mail é simulado: nenhum e-mail foi enviado.')).toBeVisible();
  await expect(page.getByText(/Resposta registrada como e-mail para carlos\.mendes@empresa\.example/)).toBeVisible();
});

test('resposta por e-mail com [CH-1045] no assunto entra na conversa certa; .eml importa', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Entrada');
  await expect(page.getByRole('heading', { name: 'Caixa de e-mail' })).toBeVisible();

  await page.getByTestId('email-item').filter({ hasText: 'Re: [CH-1045]' }).getByRole('button').click();
  const leitura = page.getByTestId('email-leitura');
  await expect(leitura).toContainText('O assunto cita CH-1045');
  await expect(leitura.getByRole('button', { name: 'Converter em chamado' })).toHaveCount(0);
  await leitura.getByRole('button', { name: 'Anexar à conversa do CH-1045' }).click();
  await expect(page.getByText('Resposta anexada ao CH-1045.')).toBeVisible();
  await expect(leitura.getByText('Anexado ao CH-1045')).toBeVisible();

  await page.getByLabel('Importar arquivo .eml').setInputFiles({
    name: 'rh.eml',
    mimeType: 'message/rfc822',
    buffer: Buffer.from(EML, 'utf-8'),
  });
  const importado = page.getByTestId('email-item').filter({ hasText: 'Acesso à pasta do RH negado' });
  await expect(importado).toBeVisible();
  await expect(importado).toContainText('Patrícia Lima');
  await expect(importado).toContainText('importado de rh.eml');
  // Um .eml importado já abre para leitura; arquivar tira de "Novos" sem criar chamado.
  await expect(page.getByTestId('email-leitura').getByRole('heading', { name: 'Acesso à pasta do RH negado' })).toBeVisible();
  await page.getByTestId('email-leitura').getByRole('button', { name: 'Arquivar' }).click();
  await expect(page.getByTestId('email-leitura').getByText('Arquivado', { exact: true })).toBeVisible();
  await expect(importado).toHaveCount(0);
});

test('triagem sugere categoria no novo chamado e a automação registra no log', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await page.getByRole('button', { name: 'Novo chamado', exact: true }).first().click();
  await page.getByLabel(/Título do problema/).fill('Impressora do RH atolando papel');
  await page.getByLabel(/Descrição/).fill('A impressora do RH atola papel em toda impressão desde hoje cedo.');
  // Detalhes ficam recolhidos; o resumo já mostra a sugestão da triagem.
  const detalhes = page.getByRole('button', { name: /^Detalhes \(opcional\)/ });
  await expect(detalhes).toHaveAttribute('aria-expanded', 'false');
  // Linguagem simples: "sugerida pelo texto", sem o jargão "triagem".
  await expect(detalhes).toContainText(/Impressora .*sugerida pelo texto/);
  await expect(detalhes).not.toContainText('sugerida pela triagem');
  await detalhes.click();
  await expect(page.getByRole('combobox', { name: /Categoria/ })).toHaveValue('Impressora');
  await expect(page.getByText('sugerida').first()).toBeVisible();
  await page.getByRole('button', { name: 'Abrir chamado' }).click();

  await expect(page.getByRole('heading', { name: 'Impressora do RH atolando papel' })).toBeVisible();
  await expect(page.getByLabel('Técnico responsável')).toHaveValue(/Beatriz Santos/);
  await expect(page.getByRole('heading', { name: /Triagem automática/ })).toBeVisible();

  await irPara(page, 'Automação e triagem');
  await page.getByRole('button', { name: /Log de execuções/ }).click();
  await expect(page.getByRole('cell', { name: 'Impressoras com a Beatriz' }).first()).toBeVisible();

  await page.getByRole('button', { name: /Triagem/ }).click();
  await expect(page.getByTestId('acuracia-categoria')).toHaveText(/\d+%/);
});

test('solicitante pede pelo catálogo e o chamado nasce com o formulário do serviço', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  await irPara(page, 'Serviços');
  await page.getByRole('button', { name: /Redefinir senha ou segundo fator/ }).click();

  await page.getByRole('button', { name: 'Enviar pedido' }).click();
  // v8.17: o aviso genérico virou o resumo "Há um problema" (padrão GOV.UK),
  // focado, com um link por campo que diz qual campo corrigir.
  const resumo = page.getByRole('alert').filter({ hasText: 'Há um problema' });
  await expect(resumo).toBeFocused();
  await expect(resumo.getByRole('link', { name: /Qual conta/ })).toBeVisible();

  await page.getByLabel(/Qual conta/).selectOption('VPN');
  await page.getByLabel(/O que aconteceu/).selectOption('Conta bloqueada');
  await page.getByLabel(/Telefone para confirmar/).fill('(11) 4002-8922');
  await page.getByRole('button', { name: 'Enviar pedido' }).click();

  await expect(page.getByText(/Chamado CH-\d+ criado com sucesso/)).toBeVisible();
  await expect(page.getByText('Serviço · Redefinir senha ou segundo fator (MFA)')).toBeVisible();
  await expect(page.getByText('Conta bloqueada')).toBeVisible();
});

test('ativos: histórico por equipamento e “meus equipamentos” do solicitante', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'Ativos');
  const notebook = page.getByTestId('ativo').filter({ hasText: 'PAT-00112' });
  await notebook.getByRole('button', { expanded: false }).click();
  await expect(notebook.getByText('Histórico de chamados')).toBeVisible();
  await expect(notebook.getByText(/Outlook não sincroniza/)).toBeVisible();

  await sair(page);
  await entrarComo(page, 'Fernanda Rocha');
  await irPara(page, 'Meus equipamentos');
  await expect(page.getByTestId('meu-equipamento')).toHaveCount(2);
  await expect(page.getByText('PAT-00112')).toBeVisible();
});

test('expediente: SLA em horário comercial aparece no dashboard', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  // v8: expediente detalhado fica em "Ver números e gráficos" (a escolha fica lembrada).
  await page.getByRole('button', { name: 'Ver números e gráficos' }).click();
  await expect(page.getByText('24×7 corrido')).toBeVisible();
  await irPara(page, 'Expediente e SLA');
  await page.getByRole('radio', { name: /Só horário comercial/ }).check();
  await page.getByRole('button', { name: 'Salvar' }).click();

  await irPara(page, 'Hoje');
  await expect(page.getByText('Horário comercial', { exact: true })).toBeVisible();

  await irPara(page, 'Auditoria');
  await expect(page.getByTestId('trilha')).toContainText('SLA em horário comercial');
});

test('webhooks: teste gera disparo simulado e visível no log', async ({ page }) => {
  await entrarComo(page, 'Alex Ribeiro');
  await irPara(page, 'API e webhooks');
  await expect(page.getByText(/API REST que o Supabase gera do esquema/)).toBeVisible();

  await page.getByRole('button', { name: /^Webhooks/ }).click();
  await page.getByRole('button', { name: 'Testar' }).first().click();
  await page.getByRole('button', { name: /Disparos/ }).click();
  // O log rotula o disparo de teste como teste com chamado de exemplo
  // (não um "simulado" genérico que se confunde com a nota do selo).
  await expect(page.getByText('teste · chamado de exemplo', { exact: true })).toBeVisible();
  await expect(page.getByText(/hooks\.exemplo\.com\.br/).first()).toBeVisible();
});

test('central de ajuda pública: busca, leitura, voto e visualizações sem login', async ({ page }) => {
  await page.goto('/#/ajuda');
  await expect(page.getByRole('heading', { name: 'Como podemos ajudar?' })).toBeVisible();
  await expect(page.getByText('45 artigos')).toBeVisible();

  await page.getByLabel('Buscar na central de ajuda').fill('vpn');
  await page.getByRole('link', { name: /VPN não conecta/ }).click();
  await expect(page.getByRole('heading', { name: /VPN não conecta/ })).toBeVisible();
  const vistas = page.getByText(/\d+ visualizações/);
  const antes = Number((await vistas.textContent())!.match(/\d+/)![0]);

  await page.getByRole('button', { name: 'Sim, resolveu' }).click();
  await expect(page.getByRole('heading', { name: 'Que bom que resolveu!' })).toBeVisible();

  // Reabrir na mesma sessão não infla a contagem.
  await page.reload();
  await expect(page.getByText(new RegExp(`^\\s*${antes} visualizações`))).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sim, resolveu' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Entrar' }).click();
  // 8.19: quem ainda não viu a apresentação passa pelos slides antes do
  // cadastro/login; pulando, cai no login normal.
  await pularApresentacao(page);
  await expect(page.getByRole('heading', { name: 'Entrar', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /Só quero conhecer/ })).toBeVisible();
});

test('login leva à central de ajuda sem precisar entrar', async ({ page }) => {
  await pularApresentacao(page);
  await page.getByRole('link', { name: /central de ajuda/ }).click();
  await expect(page).toHaveURL(/#\/ajuda$/);
  await expect(page.getByRole('heading', { name: 'Como podemos ajudar?' })).toBeVisible();
});

test('LGPD: solicitante exporta os dados em JSON e apaga os dados da demo', async ({ page }) => {
  await entrarComo(page, 'Fernanda Rocha');
  await irPara(page, 'Meus dados');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar arquivo com meus dados' }).click();
  const arquivo = await download;
  expect(arquivo.suggestedFilename()).toMatch(/^meus-dados-helpdesk-pro-\d{4}-\d{2}-\d{2}\.json$/);

  await page.getByRole('button', { name: 'Apagar meus dados da demonstração' }).click();
  const definitivo = page.getByRole('button', { name: 'Apagar definitivamente' });
  await expect(definitivo).toBeDisabled();
  await page.getByLabel(/para confirmar/).fill('APAGAR');
  await definitivo.click();
  await expect(page.getByText(/Seus dados foram apagados desta demonstração/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Só quero conhecer/ })).toBeVisible();

  // Técnico vê o efeito: chamados da Fernanda sumiram e a auditoria registrou sem o nome dela.
  await entrarComo(page, 'Alex Ribeiro');
  await page.getByRole('button', { name: /^Chamados/ }).first().click();
  await expect(page.getByText('Outlook não sincroniza e pede senha toda hora')).toHaveCount(0);
  await irPara(page, 'Auditoria');
  await expect(page.getByTestId('trilha')).toContainText('Apagou os próprios dados');
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('ferramentas ficam na folha “Mais”, sem poluir a barra inferior', async ({ page }) => {
    await entrarDemo(page, 'Alex Ribeiro');
    await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
    await expect(nav(page).getByRole('button', { name: 'Ativos', exact: true })).toBeHidden();

    await nav(page).getByRole('button', { name: 'Mais', exact: true }).tap();
    const folha = page.getByRole('dialog', { name: 'Mais' });
    // Agrupada por hub, com a conta no fim.
    for (const secao of ['Operação', 'Gestão', 'Configurações', 'Conta']) {
      await expect(folha.getByRole('heading', { name: secao })).toBeVisible();
    }
    await folha.getByRole('region', { name: 'Gestão' }).getByRole('button', { name: /^Ativos/ }).tap();
    await expect(page.getByRole('heading', { name: 'Ativos' })).toBeVisible();

    const rolagemLateral = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(rolagemLateral).toBeLessThanOrEqual(0);
  });

  test('solicitante: catálogo na barra e “meus equipamentos” em Mais', async ({ page }) => {
    await entrarDemo(page, 'Fernanda Rocha');
    await page.getByRole('button', { name: /Serviços/ }).tap();
    await expect(page.getByRole('heading', { name: 'Catálogo de serviços' })).toBeVisible();
    await nav(page).getByRole('button', { name: 'Mais', exact: true }).tap();
    await page.getByRole('dialog').getByRole('button', { name: /Meus equipamentos/ }).tap();
    await expect(page.getByTestId('meu-equipamento')).toHaveCount(2);
  });
});
