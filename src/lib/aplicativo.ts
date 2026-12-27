// Aplicativo instalável (onda 4) — PWA levado ao máximo, sem custo e sem loja.
//
// O que existe hoje de verdade: PWA instalável (manifest com atalhos, ícones,
// splash pela cor de fundo, service worker com app shell + central de ajuda
// offline, notificação local quando a pessoa permite). O que NÃO existe:
// aplicativo publicado em loja — a tela e o README mostram o caminho
// (TWA na Play Store, Capacitor nas duas) sem prometer publicação.

export interface AtalhoApp {
  nome: string;
  descricao: string;
  /** Hash de destino (mesmo valor do manifest). */
  url: string;
}

/** Atalhos do ícone do app (long-press no Android / menu no desktop). */
export const ATALHOS_APP: AtalhoApp[] = [
  { nome: 'Novo chamado', descricao: 'Abrir um chamado de suporte', url: './#/atalho/novo' },
  { nome: 'Meus chamados', descricao: 'Acompanhar os chamados abertos', url: './#/atalho/chamados' },
  { nome: 'Central de ajuda', descricao: 'Guias para resolver sozinho, sem login', url: './#/ajuda' },
  { nome: 'Chat com a TI', descricao: 'Conversar com um técnico agora', url: './#/atalho/chat' },
];

/**
 * Rota de atalho do PWA (#/atalho/...) → tela do app, por papel: o chat do
 * técnico é a fila da Entrada ('chat'), o do solicitante é a conversa com a
 * TI ('conversa'); "meus chamados" do solicitante é a Início. Sem o papel,
 * devolve o destino do solicitante (quem chama corrige ao saber quem entrou).
 */
export function telaDoAtalho(
  hash: string,
  papel?: 'tecnico' | 'solicitante',
): 'novo' | 'chamados' | 'inicio' | 'chat' | 'conversa' | null {
  const m = hash.match(/^#\/atalho\/(novo|chamados|chat)\/?$/);
  if (!m) return null;
  if (m[1] === 'chat') return papel === 'tecnico' ? 'chat' : 'conversa';
  if (m[1] === 'chamados') return papel === 'solicitante' ? 'inicio' : 'chamados';
  return 'novo';
}

export interface ItemChecklistApp {
  rotulo: string;
  estado: 'pronto' | 'depende' | 'loja';
  detalhe: string;
}

/** Checklist honesto do que o app instalável tem hoje e do que falta para loja. */
export const CHECKLIST_APP: ItemChecklistApp[] = [
  { rotulo: 'Instalável na tela inicial (Android, iPhone e desktop)', estado: 'pronto', detalhe: 'Prompt nativo no Chrome/Android e passo a passo no iPhone (Compartilhar → Adicionar à Tela de Início).' },
  { rotulo: 'Ícone, nome e tela de abertura próprios', estado: 'pronto', detalhe: 'Ícones 192/512 + maskable + Apple touch; splash gerada pelo sistema a partir do ícone e da cor de fundo.' },
  { rotulo: 'Atalhos no ícone (Novo chamado, Meus chamados, Ajuda, Chat)', estado: 'pronto', detalhe: 'Segure o ícone do app instalado para ver os atalhos (Android e desktop; iOS não oferece atalhos de PWA).' },
  { rotulo: 'Abre sem internet', estado: 'pronto', detalhe: 'App shell e central de ajuda ficam em cache; chamados da demonstração vivem no aparelho. Dados da conta real (Supabase) nunca são cacheados.' },
  { rotulo: 'Notificação no aparelho', estado: 'depende', detalhe: 'Notificação local quando você permite nesta tela. Push de verdade (servidor chamando o aparelho) exige serviço de push e chaves VAPID — não ligado.' },
  { rotulo: 'Publicado na Google Play', estado: 'loja', detalhe: 'Caminho: empacotar este PWA como TWA (Trusted Web Activity) com Bubblewrap/PWABuilder. Exige conta de desenvolvedor paga e revisão da loja.' },
  { rotulo: 'Publicado na App Store', estado: 'loja', detalhe: 'Caminho: empacotar com Capacitor (mesmo código web dentro de um app nativo). Exige conta Apple Developer paga, Mac para compilar e revisão.' },
];

export const ROTULO_ESTADO_APP: Record<ItemChecklistApp['estado'], string> = {
  pronto: 'Pronto hoje',
  depende: 'Depende de você/serviço',
  loja: 'Só com loja (custo)',
};

/** A notificação local deve disparar? Só com permissão e página em segundo plano. */
export function deveNotificarLocal(permissao: NotificationPermission | 'indisponivel', paginaVisivel: boolean): boolean {
  return permissao === 'granted' && !paginaVisivel;
}

export function permissaoNotificacaoAtual(): NotificationPermission | 'indisponivel' {
  if (typeof Notification === 'undefined') return 'indisponivel';
  return Notification.permission;
}

/**
 * Mostra uma notificação local (sem servidor). Retorna false se não houver
 * permissão/suporte — quem chama decide o que mostrar na interface.
 */
export async function notificarLocal(titulo: string, corpo: string): Promise<boolean> {
  if (permissaoNotificacaoAtual() !== 'granted') return false;
  try {
    const registro = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (registro) {
      await registro.showNotification(titulo, { body: corpo, icon: './icones/icone-192.png', badge: './icones/icone-192.png', lang: 'pt-BR' });
    } else {
      new Notification(titulo, { body: corpo, icon: './icones/icone-192.png' });
    }
    return true;
  } catch {
    return false;
  }
}
