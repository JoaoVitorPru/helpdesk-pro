import { expect, type Page } from '@playwright/test';

// Navegação v8 nos E2E: destinos diários direto na barra; ferramentas dentro
// dos hubs (acordeões fechados por padrão); telas pessoais no menu da conta.

export const nav = (page: Page) => page.getByRole('navigation', { name: 'Navegação principal' });

/** Em que hub mora cada ferramenta do técnico (espelha HUBS_TECNICO em src/lib/papeis.ts). */
const HUB_DO_ITEM: Record<string, 'Operação' | 'Gestão' | 'Configurações'> = {
  'Página de status': 'Operação',
  'Serviço em campo': 'Operação',
  'CMDB e impacto': 'Gestão',
  'Importar por CSV': 'Configurações',
  'Equipes e filas': 'Operação',
  'Aprovações': 'Operação',
  'Escala de plantão': 'Operação',
  'Problemas e mudanças': 'Operação',
  'Relatórios personalizados': 'Gestão',
  'Contratos e horas': 'Gestão',
  'Empresas': 'Gestão',
  'Ativos': 'Gestão',
  'Catálogo de serviços': 'Gestão',
  'Macros': 'Configurações',
  'Campos do chamado': 'Configurações',
  'Retenção de dados': 'Configurações',
  'Assistente local': 'Configurações',
  'Expediente e SLA': 'Configurações',
  'Automação e triagem': 'Configurações',
  'API e webhooks': 'Configurações',
  'Cargos e permissões': 'Configurações',
  'Backup e restauração': 'Configurações',
  'Auditoria': 'Configurações',
};

/** Telas que moram no menu da conta (rodapé). */
const DA_CONTA = new Set(['Meu perfil', 'Aplicativo', 'Meus dados', 'Meus equipamentos', 'Segurança da conta']);

const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Nome acessível do item, que pode trazer um contador ("Entrada 6"). */
export const nomeDoItem = (rotulo: string) => new RegExp(`^${escapar(rotulo)}( \\d+)?$`);

export function tituloDoHub(page: Page, hub: string) {
  return nav(page).getByRole('button', { name: new RegExp(`^${escapar(hub)}`) });
}

export async function abrirHub(page: Page, hub: string) {
  const titulo = tituloDoHub(page, hub);
  if ((await titulo.getAttribute('aria-expanded')) !== 'true') await titulo.click();
  await expect(titulo).toHaveAttribute('aria-expanded', 'true');
}

/** Abre todos os hubs visíveis (para conferir o que o cargo enxerga dentro deles). */
export async function abrirTodosOsHubs(page: Page) {
  for (const hub of ['Operação', 'Gestão', 'Configurações']) {
    if (await tituloDoHub(page, hub).count()) await abrirHub(page, hub);
  }
}

export async function abrirConta(page: Page) {
  const botao = page.getByRole('button', { name: /^Conta:/ });
  if ((await botao.getAttribute('aria-expanded')) !== 'true') await botao.click();
  await expect(botao).toHaveAttribute('aria-expanded', 'true');
  return page.getByRole('menu');
}

export async function irPara(page: Page, rotulo: string) {
  if (rotulo === 'Chat com a TI') {
    // Casa única: aba da Ajuda do solicitante (saiu do menu da conta).
    await nav(page).getByRole('button', { name: 'Ajuda', exact: true }).click();
    await page.getByRole('navigation', { name: 'Ajuda' }).getByRole('button', { name: 'Chat com a TI' }).click();
    return;
  }
  if (DA_CONTA.has(rotulo)) {
    const menu = await abrirConta(page);
    await menu.getByRole('menuitem', { name: rotulo, exact: true }).click();
    return;
  }
  const hub = HUB_DO_ITEM[rotulo];
  if (hub) await abrirHub(page, hub);
  await nav(page).getByRole('button', { name: nomeDoItem(rotulo) }).click();
}

/** Abas da Entrada (E-mail | Chat) no topo do conteúdo. */
export async function abaDaEntrada(page: Page, aba: 'E-mail' | 'Chat') {
  await page.getByRole('navigation', { name: 'Entrada' }).getByRole('button', { name: new RegExp(`^${aba}`) }).click();
}

export async function sair(page: Page) {
  const menu = await abrirConta(page);
  await menu.getByRole('menuitem', { name: 'Sair' }).click();
}

/**
 * Pula a apresentação de boas-vindas (8.19: três slides antes do
 * cadastro, só na primeira visita) se ela estiver na tela, caindo no
 * login. Quem já viu ou já tem conta nem passa por aqui.
 */
export async function pularApresentacao(page: Page) {
  const pular = page.getByRole('button', { name: 'Pular apresentação' });
  // Espera um dos dois estados desenhar antes de decidir: count() na hora
  // devolvia 0 com o React ainda montando e o passo era pulado em
  // silêncio, com o teste seguinte passando sobre a tela de slides.
  await expect(
    pular
      .or(page.getByRole('heading', { name: 'Entrar', level: 1 }))
      .or(page.getByRole('heading', { name: 'Criar conta', level: 1 }))
      .or(page.getByRole('button', { name: /Só quero conhecer/ }))
      .first(),
  ).toBeVisible();
  if (await pular.count()) await pular.click();
}

/**
 * Entra na demonstração (v8.13: recolhida atrás do botão "Só quero
 * conhecer", abaixo da conta real). Expande se preciso e clica no perfil.
 */
export async function entrarDemo(page: Page, nome: string) {
  await pularApresentacao(page);
  const conhecer = page.getByRole('button', { name: /Só quero conhecer/ });
  if ((await conhecer.count()) && (await conhecer.getAttribute('aria-expanded')) !== 'true') {
    await conhecer.click();
  }
  await page.getByRole('button', { name: new RegExp(nome) }).click();
}
