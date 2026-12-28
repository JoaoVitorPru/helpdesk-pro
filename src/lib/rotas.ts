// Rotas por hash do app logado: voltar/recarregar mantém tela e chamado,
// e o link do chamado pode ser colado no chat da equipe.
// Formato: #/<tela> e #/chamado/CH-1048 (detalhe). A central pública
// (#/ajuda) e os atalhos do PWA (#/atalho/...) têm rotas próprias.

import type { TelaApp } from './papeis';

export const TODAS_TELAS: TelaApp[] = [
  'inicio', 'dashboard', 'chamados', 'novo', 'conhecimento', 'caixa', 'macros',
  'catalogo', 'ativos', 'automacao', 'expediente', 'integracoes', 'auditoria',
  'chat', 'equipes', 'aprovacoes', 'contratos', 'relatorios', 'empresas',
  'itil', 'plantao', 'permissoes', 'backup', 'status', 'campo', 'cmdb', 'importar',
  'aplicativo', 'equipamentos',
  'conversa', 'privacidade', 'seguranca', 'perfil', 'campos', 'retencao', 'assistente',
];

export interface RotaApp {
  tela?: TelaApp;
  /** Código do chamado aberto no detalhe (ex.: CH-1048). */
  chamadoCodigo?: string;
}

/** Lê a rota do hash; null se não é rota do app (ajuda/atalho/vazio/lixo). */
export function lerRotaApp(hash: string): RotaApp | null {
  const m = /^#\/([a-z-]+)(?:\/([^/?#]+))?\/?$/.exec(hash);
  if (!m) return null;
  const [, primeira, segunda] = m;
  if (primeira === 'chamado') {
    if (!segunda) return null;
    try {
      const codigo = decodeURIComponent(segunda).toUpperCase();
      return /^CH-[\w-]{1,30}$/.test(codigo) ? { chamadoCodigo: codigo } : null;
    } catch {
      return null;
    }
  }
  if (segunda) return null;
  // #/status é a página pública (sem login); a tela interna do técnico usa
  // #/pagina-status, senão recarregar o link interno caía no público.
  if (primeira === 'pagina-status') return { tela: 'status' };
  if (primeira === 'status') return null;
  return TODAS_TELAS.includes(primeira as TelaApp) ? { tela: primeira as TelaApp } : null;
}

/** Hash da tela/detalhe atual (detalhe vence: é onde a pessoa está). */
export function hashDaRota(tela: TelaApp, chamadoCodigo?: string | null): string {
  if (chamadoCodigo) return `#/chamado/${encodeURIComponent(chamadoCodigo)}`;
  return tela === 'status' ? '#/pagina-status' : `#/${tela}`;
}
