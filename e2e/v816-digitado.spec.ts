import { expect, test, type Page } from '@playwright/test';
import { entrarDemo, irPara, nav, nomeDoItem, sair } from './apoio-nav';

// v8.16 — nada do que a pessoa digitou some sem ela pedir: falha ao enviar
// mantém o texto, rascunho não vaza entre pessoas da mesma aba, catálogo e
// chat guardam o digitado, e encerrar o chat pede confirmação.
// Tudo na demonstração local, sem rede.

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
});

/**
 * Faz o armazenamento dos chamados da demo recusar gravação, como acontece
 * de verdade com o navegador cheio (o repositório local devolve esse erro).
 */
async function falharGravacao(page: Page) {
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    (window as unknown as { __restaurarGravacao: () => void }).__restaurarGravacao = () => {
      Storage.prototype.setItem = original;
    };
    Storage.prototype.setItem = function (chave: string, valor: string) {
      if (this === window.localStorage && chave === 'helpdesk-pro-chamados-v1') {
        throw new DOMException('cheio', 'QuotaExceededError');
      }
      return original.call(this, chave, valor);
    };
  });
}

async function voltarGravacao(page: Page) {
  await page.evaluate(() => (window as unknown as { __restaurarGravacao: () => void }).__restaurarGravacao());
}

async function abrirNovoComoSolicitante(page: Page) {
  await nav(page).getByRole('button', { name: nomeDoItem('Novo chamado') }).click();
  await expect(page.getByRole('heading', { name: 'Novo chamado' })).toBeVisible();
}

async function criarChamado(page: Page, titulo: string) {
  await abrirNovoComoSolicitante(page);
  await page.getByLabel(/Título do problema/).fill(titulo);
  await page.getByLabel(/Descrição/).fill('Descrição com detalhes suficientes para abrir o chamado de teste.');
  await page.getByRole('button', { name: 'Abrir chamado' }).click();
  await expect(page.getByRole('heading', { name: titulo })).toBeVisible();
}

const chavesDeRascunho = (page: Page) =>
  page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('helpdesk-pro-rascunho')));

test('(a) criar chamado que falha mantém o texto e avisa junto ao botão; depois de criado, limpa', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  await abrirNovoComoSolicitante(page);
  await page.getByLabel(/Título do problema/).fill('Impressora do Financeiro não imprime');
  await page.getByLabel(/Descrição/).fill('Desde hoje cedo a impressora não puxa o papel e mostra luz vermelha.');

  await falharGravacao(page);
  await page.getByRole('button', { name: 'Abrir chamado' }).click();
  const erro = page.locator('#erro-envio-novo');
  await expect(erro).toHaveAttribute('role', 'alert');
  await expect(erro).toContainText('Seu texto continua aqui');
  await expect(page.getByLabel(/Título do problema/)).toHaveValue('Impressora do Financeiro não imprime');
  await expect(page.getByLabel(/Descrição/)).toHaveValue(/luz vermelha/);
  // Recarregar também não perde: o rascunho segue guardado.
  await page.reload();
  await expect(page.getByLabel(/Título do problema/)).toHaveValue('Impressora do Financeiro não imprime');

  // Tentar de novo funciona e só então o rascunho sai.
  await page.getByRole('button', { name: 'Abrir chamado' }).click();
  await expect(page.getByRole('heading', { name: 'Impressora do Financeiro não imprime' })).toBeVisible();
  await abrirNovoComoSolicitante(page);
  await expect(page.getByLabel(/Título do problema/)).toHaveValue('');
});

test('(a) avaliação que falha mantém nota e motivo; ao gravar, o motivo vira comentário', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  await page.getByTestId('sol-cartao').filter({ hasText: 'Ramal telefônico' }).click();
  await page.getByRole('radio', { name: /2 estrelas/ }).click();
  await page.getByLabel(/O que faltou/).fill('Demorou dois dias para alguém olhar');

  await falharGravacao(page);
  await page.getByRole('button', { name: 'Enviar avaliação' }).click();
  await expect(page.locator('#erro-avaliacao')).toContainText('Sua nota continua aqui');
  await expect(page.getByLabel(/O que faltou/)).toHaveValue('Demorou dois dias para alguém olhar');
  await expect(page.getByText(/Você escolheu/)).toContainText('2 de 5');
  // Nada de comentário órfão: o motivo não foi publicado sem a nota.
  await expect(page.getByText(/o que faltou: Demorou dois dias/)).toHaveCount(0);

  await voltarGravacao(page);
  await page.getByRole('button', { name: 'Enviar avaliação' }).click();
  await expect(page.getByText('Obrigado pela avaliação!')).toBeVisible();
  await expect(page.getByText(/Avaliação 2 de 5 — o que faltou: Demorou dois dias/).first()).toBeVisible();
});

test('(b) rascunho do novo chamado não vaza para outra pessoa na mesma aba', async ({ page }) => {
  // Chave antiga (até 8.15.1, sem dono) não aparece para ninguém.
  await page.evaluate(() =>
    sessionStorage.setItem('helpdesk-pro-rascunho-novo', JSON.stringify({ titulo: 'Rascunho antigo sem dono', descricao: '' })),
  );
  await page.reload();
  await entrarDemo(page, 'Fernanda Rocha');
  await abrirNovoComoSolicitante(page);
  await expect(page.getByLabel(/Título do problema/)).toHaveValue('');

  await page.getByLabel(/Título do problema/).fill('Texto pessoal da Fernanda');
  // A mesma pessoa reencontra o rascunho ao sair da tela e voltar.
  await nav(page).getByRole('button', { name: nomeDoItem('Início') }).click();
  await abrirNovoComoSolicitante(page);
  await expect(page.getByLabel(/Título do problema/)).toHaveValue('Texto pessoal da Fernanda');

  await sair(page);
  expect(await chavesDeRascunho(page)).toEqual([]);

  await entrarDemo(page, 'Alex Ribeiro');
  await page.getByRole('button', { name: 'Novo chamado', exact: true }).first().click();
  await expect(page.getByLabel(/Título do problema/)).toHaveValue('');
  await expect(page.getByText('Texto pessoal da Fernanda')).toHaveCount(0);
});

test('(c) busca e chips filtram Meus chamados; com poucos chamados ficam escondidos', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  // 2 chamados na demo: a lista cabe na tela, sem busca nem chips.
  await expect(page.getByRole('heading', { name: 'Meus chamados' })).toBeVisible();
  await expect(page.getByLabel('Buscar nos meus chamados')).toHaveCount(0);

  await criarChamado(page, 'Acesso à pasta compartilhada negado');
  await criarChamado(page, 'Monitor piscando na mesa 12');
  await nav(page).getByRole('button', { name: nomeDoItem('Início') }).click();

  const busca = page.getByLabel('Buscar nos meus chamados');
  await expect(busca).toBeVisible();
  const chips = page.getByRole('group', { name: 'Filtrar por situação' });
  await expect(chips.getByRole('button')).toHaveText([/^Todas\s*4$/, /^Em andamento\s*3$/, /^Aguardando você\s*0$/, /^Concluídos\s*1$/]);

  const cartoes = page.getByTestId('sol-cartao');
  // Sem acento e sem caixa.
  await busca.fill('ACESSO A PASTA');
  await expect(cartoes).toHaveCount(1);
  await expect(cartoes.first()).toContainText('Acesso à pasta compartilhada negado');
  // Pelo código.
  await busca.fill('ch-1029');
  await expect(cartoes).toHaveCount(1);
  await expect(cartoes.first()).toContainText('Ramal telefônico');

  // Chip.
  await busca.fill('');
  await chips.getByRole('button', { name: /^Concluídos/ }).click();
  await expect(chips.getByRole('button', { name: /^Concluídos/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(cartoes).toHaveCount(1);
  await chips.getByRole('button', { name: /^Em andamento/ }).click();
  await expect(cartoes).toHaveCount(3);

  // Vazio honesto, com saída.
  await busca.fill('teclado sem fio');
  await expect(page.getByText('Nenhum chamado encontrado para “teclado sem fio” em Em andamento')).toBeVisible();
  await page.getByRole('button', { name: 'Limpar busca' }).click();
  await expect(busca).toHaveValue('');
  await expect(chips.getByRole('button', { name: /^Todas/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(cartoes).toHaveCount(4); // lista padrão: 3 ativos + 1 aguardando avaliação
});

test('(d) catálogo guarda o pedido ao sair e voltar; descartar pede confirmação; falha não apaga', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  await irPara(page, 'Serviços');
  await page.getByRole('button', { name: /Redefinir senha ou segundo fator/ }).click();
  await page.getByLabel(/Qual conta/).selectOption('VPN');
  await page.getByLabel(/Telefone para confirmar/).fill('(11) 4002-8922');

  // Sai pela navegação e volta: o preenchido está lá.
  await nav(page).getByRole('button', { name: nomeDoItem('Início') }).click();
  await irPara(page, 'Serviços');
  await page.getByRole('button', { name: /Redefinir senha ou segundo fator/ }).click();
  await expect(page.getByLabel(/Qual conta/)).toHaveValue('VPN');
  await expect(page.getByLabel(/Telefone para confirmar/)).toHaveValue('(11) 4002-8922');

  // Voltar com conteúdo pede confirmação; Cancelar mantém tudo.
  await page.getByRole('button', { name: 'Voltar ao catálogo' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Descartar o pedido?' });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByLabel(/Telefone para confirmar/)).toHaveValue('(11) 4002-8922');

  // Envio que falha mantém o preenchido.
  await page.getByLabel(/O que aconteceu/).selectOption('Conta bloqueada');
  await falharGravacao(page);
  await page.getByRole('button', { name: 'Enviar pedido' }).click();
  await expect(page.locator('#erro-envio-pedido')).toContainText('continua aqui');
  await expect(page.getByLabel(/Telefone para confirmar/)).toHaveValue('(11) 4002-8922');
  await voltarGravacao(page);

  // Descartar de verdade: ao reabrir, vazio.
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('dialog', { name: 'Descartar o pedido?' }).getByRole('button', { name: 'Descartar' }).click();
  await page.getByRole('button', { name: /Redefinir senha ou segundo fator/ }).click();
  await expect(page.getByLabel(/Telefone para confirmar/)).toHaveValue('');
});

test('(d) chat: digitado sobrevive à troca Artigos/Chat; pedido de chamado confirmado; encerrar pede confirmação', async ({ page }) => {
  await entrarDemo(page, 'Fernanda Rocha');
  await nav(page).getByRole('button', { name: /^Ajuda/ }).click();
  const abas = page.getByRole('navigation', { name: 'Ajuda' });
  await abas.getByRole('button', { name: 'Chat com a TI' }).click();

  await page.getByLabel('Como podemos ajudar?').fill('A VPN cai a cada dez minutos');
  await abas.getByRole('button', { name: 'Artigos' }).click();
  await abas.getByRole('button', { name: 'Chat com a TI' }).click();
  await expect(page.getByLabel('Como podemos ajudar?')).toHaveValue('A VPN cai a cada dez minutos');
  await page.getByRole('button', { name: 'Iniciar conversa' }).click();

  const caixa = page.getByLabel('Mensagem para a TI');
  await caixa.fill('Uso o notebook da empresa');
  await abas.getByRole('button', { name: 'Artigos' }).click();
  await abas.getByRole('button', { name: 'Chat com a TI' }).click();
  await expect(caixa).toHaveValue('Uso o notebook da empresa');

  await page.getByRole('button', { name: 'Pedir que vire chamado' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Pedido enviado' })).toBeVisible();

  await page.getByRole('button', { name: 'Encerrar conversa' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Encerrar a conversa?' });
  await expect(dialogo).toContainText('não enviou será apagada');
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(caixa).toHaveValue('Uso o notebook da empresa');
  await expect(page.getByRole('button', { name: 'Nova conversa' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Encerrar conversa' }).click();
  await page.getByRole('dialog', { name: 'Encerrar a conversa?' }).getByRole('button', { name: 'Encerrar conversa' }).click();
  await expect(page.getByRole('button', { name: 'Nova conversa' })).toBeVisible();
});

test('notificações: abrir o painel não lê tudo; só o aberto ou "Marcar todas"', async ({ page }) => {
  await entrarDemo(page, 'Alex Ribeiro');
  const sino = page.getByRole('button', { name: /^Notificações/ });
  await expect(sino).toHaveAccessibleName(/não lidas?/);
  await sino.click();
  const painel = page.getByRole('dialog', { name: 'Notificações' });
  await expect(painel).toBeVisible();
  // Só abrir não zera.
  await expect(sino).toHaveAccessibleName(/não lidas?/);
  await page.keyboard.press('Escape');
  await expect(painel).toBeHidden();
  await expect(sino).toHaveAccessibleName(/não lidas?/);

  await sino.click();
  await painel.getByRole('button', { name: 'Marcar todas como lidas' }).click();
  await expect(sino).toHaveAccessibleName('Notificações');
  await expect(painel.getByRole('button', { name: 'Marcar todas como lidas' })).toHaveCount(0);
});

test('Início do solicitante conta chamados que pedem atenção; abrir um aviso lê só ele', async ({ page }) => {
  // Demo: a Fernanda tem 4 avisos novos — 2 do CH-1048 (comentário + mudança de
  // situação, de hoje) e 2 do CH-1029 (resolução de semanas atrás que ela nunca
  // leu: não lida não expira em 72 h, fica até ser lida).
  await entrarDemo(page, 'Fernanda Rocha');
  const inicio = nav(page).getByRole('button', { name: nomeDoItem('Início') });
  const sino = page.getByRole('button', { name: /^Notificações/ });
  await expect(sino).toHaveAccessibleName('Notificações: 4 não lidas');
  // Mesmo chamado não conta duas vezes: Início mostra 2 (CH-1048 e CH-1029).
  await expect(inicio.locator('.contador')).toHaveText('2');
  await expect(inicio).toHaveAttribute('title', /2 chamados pedem sua atenção/);

  // Abrir UM aviso marca só ele (os comentários vêm agrupados: abre o grupo e escolhe um).
  await sino.click();
  const painel = page.getByRole('dialog', { name: 'Notificações' });
  await painel.getByRole('button', { name: /^Ver os 2 avisos: 2 comentários novos/ }).click();
  await painel.locator('.lista-notificacoes-grupo button.notificacao').filter({ hasText: 'CH-1048' }).click();
  await expect(page.getByRole('heading', { name: /Outlook não sincroniza/ })).toBeVisible();
  await expect(sino).toHaveAccessibleName('Notificações: 3 não lidas');
  await expect(inicio.locator('.contador')).toHaveText('2');

  // Lido o outro, o contador do Início some.
  await sino.click();
  await painel.getByRole('button', { name: 'Marcar todas como lidas' }).click();
  await expect(sino).toHaveAccessibleName('Notificações');
  await expect(inicio.locator('.contador')).toHaveCount(0);
});
