import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, pularApresentacao } from './apoio-nav';

// Pacote de UX: quadro (via alternativa acessível, sem drag HTML5), ações rápidas,
// notificações e confirmação ao fechar. Usa os dados de exemplo (seed).

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

async function entrarComoTecnico(page: Page) {
  await entrarDemo(page, 'Alex Ribeiro');
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
}

async function irParaChamados(page: Page) {
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('button', { name: /^Chamados/ }).click();
  await expect(page.getByRole('heading', { name: 'Chamados', exact: true })).toBeVisible();
}

test('login v8: marca e uma frase, sem vitrine de números antes de entrar', async ({ page }) => {
  await pularApresentacao(page);
  // A proposta de valor virou uma frase ao lado da marca; números de marketing saíram do login.
  await expect(page.getByText('HelpDesk Pro', { exact: true })).toBeVisible();
  await expect(page.getByText('Chamados de TI com prazo e histórico num lugar só.')).toBeVisible();
  await expect(page.getByText('Chamados resolvidos')).toHaveCount(0);
  await expect(page.getByText('SLA cumprido')).toHaveCount(0);
  await expect(page.getByRole('definition')).toHaveCount(0);
  // Conta real primeiro; demo recolhida atrás do botão de conhecer.
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Fernanda Rocha/ })).toHaveCount(0);
});

test('quadro: alterna para Quadro e move cartão pelo botão acessível; preferência persiste', async ({ page }) => {
  await entrarComoTecnico(page);
  await irParaChamados(page);
  await page.getByRole('button', { name: 'Quadro' }).click();

  const aberto = page.getByRole('region', { name: /^Aberto/ });
  const emAtendimento = page.getByRole('region', { name: /^Em atendimento/ });
  const cartao = aberto.getByRole('article', { name: /CH-1047/ });
  await expect(cartao).toBeVisible();

  // v8: o cartão é enxuto; mover fica fora da vista até o foco do teclado entrar
  // no cartão, mas continua no leitor de tela e no Tab.
  const mover = aberto.getByRole('button', { name: 'Iniciar CH-1047 (mover para Em atendimento)' });
  expect((await cartao.locator('.kanban-acoes').boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
  await mover.focus();
  expect((await cartao.locator('.kanban-acoes').boundingBox())?.width ?? 0).toBeGreaterThan(40);
  await expect(mover).toBeVisible();
  await mover.press('Enter');
  await expect(emAtendimento.getByRole('article', { name: /CH-1047/ })).toBeVisible();
  await expect(aberto.getByRole('article', { name: /CH-1047/ })).toHaveCount(0);
  await expect(page.getByText('CH-1047: status alterado para Em atendimento.')).toBeVisible();

  // Mover não abre o detalhe.
  await expect(page.getByRole('heading', { name: 'Chamados', exact: true })).toBeVisible();

  await page.reload();
  await irParaChamados(page);
  await expect(page.getByRole('button', { name: 'Quadro' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: /^Em atendimento/ }).getByRole('article', { name: /CH-1047/ })).toBeVisible();
});

test('quadro: mover para Fechado pede confirmação e cancelar mantém o status', async ({ page }) => {
  await entrarComoTecnico(page);
  await page.keyboard.press('2');
  const resolvido = page.getByRole('region', { name: /^Resolvido/ });
  // Resolvido e Fechado começam recolhidas (contagem + link); abrir mostra os cartões.
  await expect(resolvido.getByRole('article')).toHaveCount(0);
  await resolvido.getByRole('button', { name: 'Mostrar cartões de Resolvido' }).click();
  await resolvido.getByRole('button', { name: 'Fechar CH-1043 (mover para Fechado)' }).focus();
  await page.keyboard.press('Enter');

  const dialogo = page.getByRole('dialog', { name: 'Fechar chamado?' });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialogo).toHaveCount(0);
  await expect(resolvido.getByRole('article', { name: /CH-1043/ })).toBeVisible();

  await resolvido.getByRole('button', { name: 'Fechar CH-1043 (mover para Fechado)' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog', { name: 'Fechar chamado?' }).getByRole('button', { name: 'Fechar chamado' }).click();
  const fechado = page.getByRole('region', { name: /^Fechado/ });
  await fechado.getByRole('button', { name: 'Mostrar cartões de Fechado' }).click();
  await expect(fechado.getByRole('article', { name: /CH-1043/ })).toBeVisible();

  // A escolha de colunas abertas fica lembrada.
  await page.reload();
  await expect(page.getByRole('region', { name: /^Resolvido/ }).getByRole('button', { name: 'Recolher Resolvido' })).toBeVisible();
});

test('quadro: coluna recolhida resume e leva para a lista filtrada', async ({ page }) => {
  await entrarComoTecnico(page);
  await page.keyboard.press('2');
  const resolvido = page.getByRole('region', { name: /^Resolvido/ });
  await expect(resolvido).toContainText(/\d+ chamados? recolhidos?\./);
  await resolvido.getByRole('button', { name: 'Ver na lista' }).click();
  await expect(page.getByRole('button', { name: 'Lista' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^Filtrar/ })).toContainText('1');
  const linhas = page.locator('tbody tr');
  await expect(linhas.first()).toBeVisible();
  for (const linha of await linhas.all()) await expect(linha).toContainText('Resolvido');
});

test('fila: ação rápida assumir e avançar sem abrir o detalhe', async ({ page }) => {
  await entrarComoTecnico(page);
  await page.keyboard.press('1');
  const linha = page.getByRole('row', { name: /CH-1047/ });

  // Uma ação por linha: sem responsável, só Assumir.
  await expect(linha.getByRole('button')).toHaveCount(1);
  await linha.getByRole('button', { name: 'Assumir chamado CH-1047' }).click();
  await expect(page.getByText('CH-1047 atribuído a você.')).toBeVisible();
  await expect(linha.getByRole('button', { name: 'Assumir chamado CH-1047' })).toHaveCount(0);
  await expect(linha).toContainText('Alex Ribeiro');

  await expect(linha.getByRole('button')).toHaveCount(1);
  await linha.getByRole('button', { name: 'Iniciar CH-1047' }).click();
  await expect(linha).toContainText('Em atendimento');
  await expect(page.getByRole('heading', { name: 'Chamados', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Voltar para chamados' })).toHaveCount(0);
});

test('fila: fechar pela ação rápida pede confirmação', async ({ page }) => {
  await entrarComoTecnico(page);
  await irParaChamados(page);
  const linha = page.getByRole('row', { name: /CH-1043/ });
  await linha.getByRole('button', { name: 'Fechar CH-1043' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Fechar chamado?' });
  await expect(dialogo).toContainText('CH-1043');
  await dialogo.getByRole('button', { name: 'Fechar chamado' }).click();
  await expect(linha).toContainText('Fechado');
  await expect(page.getByText('CH-1043: status alterado para Fechado.')).toBeVisible();
});

test('fila: busca e Filtrar num andar só; gaveta com filtros rápidos no computador', async ({ page }) => {
  await entrarComoTecnico(page);
  await irParaChamados(page);
  // Antes de abrir a gaveta, só a busca e o botão Filtrar ficam à vista.
  await expect(page.getByLabel('Buscar chamados')).toBeVisible();
  await expect(page.getByLabel('Filtrar por status')).toBeHidden();
  await expect(page.getByRole('button', { name: /Sem técnico/ })).toBeHidden();

  const filtrar = page.getByRole('button', { name: /^Filtrar/ });
  await filtrar.click();
  const gaveta = page.getByRole('dialog', { name: /Filtros/ });
  await expect(gaveta).toBeVisible();
  // O atalho pronto "Sem técnico" liga Só ativos + Sem técnico.
  await gaveta.getByRole('button', { name: /^Sem técnico/ }).click();
  await expect(gaveta.getByRole('checkbox', { name: 'Sem técnico' })).toBeChecked();
  await expect(gaveta.getByRole('checkbox', { name: 'Só ativos' })).toBeChecked();
  await gaveta.getByRole('button', { name: /^Ver \d+ chamados?$/ }).click();
  await expect(gaveta).toBeHidden();
  await expect(filtrar).toBeFocused();
  await expect(filtrar).toContainText('2');
  for (const linha of await page.locator('tbody tr').all()) await expect(linha).toContainText('Ninguém ainda');

  // Salvar o filtro atual dentro da gaveta; ele volta depois de recarregar.
  await filtrar.click();
  await gaveta.getByRole('checkbox', { name: 'Alta/crítica' }).check();
  await gaveta.getByRole('button', { name: 'Salvar filtro atual' }).click();
  await gaveta.getByLabel('Nome do filtro').fill('Urgentes sem dono');
  await gaveta.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Filtro “Urgentes sem dono” salvo.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(gaveta).toBeHidden();
  await expect(filtrar).toContainText('3');

  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(filtrar).not.toContainText(/\d/);
  await page.reload();
  await irParaChamados(page);
  await page.getByRole('button', { name: /^Filtrar/ }).click();
  await expect(page.getByRole('dialog', { name: /Filtros/ }).getByRole('button', { name: /^Urgentes sem dono/ })).toBeVisible();
});

test('detalhe: fechar chamado pede confirmação', async ({ page }) => {
  await entrarComoTecnico(page);
  await irParaChamados(page);
  await page.getByRole('row', { name: /CH-1043/ }).click();
  await page.getByRole('button', { name: 'Fechar chamado' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Fechar chamado?' });
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('button', { name: 'Fechar chamado' })).toBeVisible();
  await page.getByRole('button', { name: 'Fechar chamado' }).click();
  await page.getByRole('dialog', { name: 'Fechar chamado?' }).getByRole('button', { name: 'Fechar chamado' }).click();
  await expect(page.getByRole('button', { name: 'Reabrir chamado' })).toBeVisible();
});

test('sininho: abre notificações, marca todas como lidas e navega ao chamado', async ({ page }) => {
  await entrarComoTecnico(page);
  const sino = page.getByRole('button', { name: /^Notificações/ });
  await expect(sino).toHaveAccessibleName(/não lidas?/);
  await sino.click();

  const painel = page.getByRole('dialog', { name: 'Notificações' });
  await expect(painel).toBeVisible();
  await expect(painel.getByText(/SLA (em risco|vencido)/).first()).toBeVisible();

  // v8.16: abrir o painel NÃO lê tudo; "Marcar todas como lidas" é explícito.
  await expect(sino).toHaveAccessibleName(/não lidas?/);
  await painel.getByRole('button', { name: 'Marcar todas como lidas' }).click();
  await expect(sino).toHaveAccessibleName('Notificações');
  await expect(page.locator('.sino-contador')).toHaveCount(0);

  // Repetições do mesmo tipo viram uma linha ("N chamados com SLA …"); abrir o grupo mostra cada aviso.
  const grupo = painel.locator('.notificacao-grupo', { has: page.getByRole('button', { name: /^\d+ chamados com SLA (em risco|vencido)/ }) }).first();
  const alternar = grupo.getByRole('button', { name: /^Ver os \d+ avisos: \d+ chamados com SLA/ });
  await expect(alternar).toHaveAttribute('aria-expanded', 'false');
  await alternar.click();
  await expect(grupo.getByRole('button', { name: /^Ocultar os \d+ avisos/ })).toHaveAttribute('aria-expanded', 'true');
  await grupo.locator('.lista-notificacoes-grupo').getByRole('button').first().click();
  await expect(page.getByRole('button', { name: 'Voltar para chamados' })).toBeVisible();

  // Lidas persistem por usuário.
  await page.reload();
  await expect(page.getByRole('button', { name: /^Notificações/ })).toHaveAccessibleName('Notificações');
});

test('atalhos 1/2 aparecem na ajuda', async ({ page }) => {
  await entrarComoTecnico(page);
  await page.keyboard.press('?');
  const ajuda = page.getByRole('dialog', { name: 'Atalhos de teclado' });
  await expect(ajuda.getByText('Chamados em quadro (kanban)')).toBeVisible();
  await expect(ajuda.getByText('Chamados em lista')).toBeVisible();
});

test('detalhe v8: conversa em destaque, um primário e o resto recolhido em 1 clique', async ({ page }) => {
  await entrarComoTecnico(page);
  await irParaChamados(page);
  await page.getByRole('row', { name: /CH-1047/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Impressora do 2º andar com atolamento constante' })).toBeVisible();

  // Uma ação principal: responder. Status ficam como ações secundárias.
  const main = page.getByRole('main');
  await expect(main.locator('.botao-primario:visible')).toHaveCount(1);
  await expect(main.locator('.botao-primario:visible')).toHaveText(/Enviar comentário/);
  await expect(page.getByRole('group', { name: 'Mudar status' }).getByRole('button', { name: 'Iniciar atendimento' })).toBeVisible();

  // Lateral calma: status, SLA, responsável e empresa como texto/seleção discreta.
  const lateral = page.getByRole('complementary', { name: 'Dados do chamado' });
  await expect(lateral.getByLabel('Técnico responsável')).toBeVisible();
  await expect(lateral.getByLabel('Prioridade')).toBeVisible();

  // Macros dentro do campo de resposta, fechadas até pedir.
  const resposta = page.getByRole('form', { name: 'Responder' });
  await expect(resposta.getByRole('group', { name: 'Macros' })).toHaveCount(0);
  await resposta.getByRole('button', { name: 'Usar macro' }).click();
  await expect(resposta.getByRole('group', { name: 'Macros' }).getByRole('button', { name: /^Revisar o texto da macro/ }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(resposta.getByRole('group', { name: 'Macros' })).toHaveCount(0);
  // Esc fechou só o menu: continuamos no chamado.
  await expect(page.getByRole('heading', { level: 1, name: /Impressora do 2º andar/ })).toBeVisible();

  // Seções recolhidas, acessíveis em 1 clique.
  for (const secao of [/^Equipe/, /^Tempo gasto/, /^Detalhes/, /^Histórico/, /^Aprovação/]) {
    await expect(lateral.getByRole('button', { name: secao })).toHaveAttribute('aria-expanded', 'false');
  }
  await lateral.getByRole('button', { name: /^Tempo gasto/ }).click();
  await expect(lateral.getByLabel('Minutos')).toBeVisible();
  await lateral.getByRole('button', { name: /^Equipe/ }).click();
  await expect(lateral.getByRole('combobox', { name: /Transferir CH-1047 para a equipe/ })).toBeVisible();

  // Aprovação pendente bloqueia: fica sempre à vista e o status que avança some.
  await lateral.getByRole('button', { name: /^Aprovação/ }).click();
  await lateral.getByRole('button', { name: 'Exigir aprovação' }).click();
  const aprovacao = page.getByTestId('painel-aprovacao');
  await expect(aprovacao.getByRole('button', { name: 'Aprovar etapa' })).toBeVisible();
  await expect(aprovacao.getByRole('heading', { name: /Aprovação de/ }).getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('note').filter({ hasText: /Aguardando aprovação/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Iniciar atendimento' })).toHaveCount(0);
});
