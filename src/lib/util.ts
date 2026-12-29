// Utilitários de interface sem JSX.

export function formatarData(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'data inválida';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export { iniciaisDoNome as iniciais } from './avatar';

/** true se o usuário pediu menos animação no sistema operacional. */
export function prefereMenosMovimento(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Foca o elemento assim que ele existir no DOM (útil quando a tela ainda mostra o skeleton). */
export function focarQuandoExistir(id: string, limiteMs = 2000): void {
  const inicio = Date.now();
  const tentar = () => {
    const el = document.getElementById(id);
    if (el) el.focus();
    else if (Date.now() - inicio < limiteMs) setTimeout(tentar, 40);
  };
  tentar();
}

/**
 * Troca de tela (SPA): leva o foco ao h1 da tela nova — o leitor de tela
 * anuncia o título; focar o <main> inteiro não era anunciado de forma
 * confiável. A tela pode ser lazy: espera o h1 aparecer (até 3 s) e cai no
 * <main> se não houver. Nunca rouba foco: se a pessoa já moveu o foco (clicou
 * num campo, autofoco da tela) ou se um modal está aberto, não mexe.
 * Devolve o cancelamento (troca rápida de tela).
 */
export function focarTituloDaTela(idConteudo = 'conteudo', limiteMs = 3000): () => void {
  const focoAntes = document.activeElement;
  const inicio = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancelado = false;
  const focoLivre = () => {
    const atual = document.activeElement;
    if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return false;
    return !atual || atual === document.body || atual === focoAntes;
  };
  const tentar = () => {
    if (cancelado || !focoLivre()) return;
    const conteudo = document.getElementById(idConteudo);
    const titulo = conteudo?.querySelector<HTMLElement>('h1');
    if (titulo) {
      if (!titulo.hasAttribute('tabindex')) titulo.setAttribute('tabindex', '-1');
      titulo.focus({ preventScroll: true });
      return;
    }
    if (Date.now() - inicio < limiteMs) timer = setTimeout(tentar, 40);
    else conteudo?.focus({ preventScroll: true });
  };
  tentar();
  return () => {
    cancelado = true;
    clearTimeout(timer);
  };
}

/**
 * Baixa um arquivo. No iPhone/PWA, `<a download>` de blob é pouco confiável:
 * usa a folha de compartilhamento com arquivo ("Salvar em Arquivos") quando
 * disponível; senão, o download clássico com revoke tardio.
 */
export function baixarArquivo(nomeArquivo: string, conteudo: BlobPart, tipo: string): void {
  const blob = new Blob([conteudo], { type: tipo });
  const nav = navigator as Navigator & {
    canShare?: (d: { files: File[] }) => boolean;
    share?: (d: { files: File[]; title?: string }) => Promise<void>;
  };
  try {
    const arquivo = new File([blob], nomeArquivo, { type: tipo });
    if (nav.canShare?.({ files: [arquivo] }) && nav.share) {
      void nav.share({ files: [arquivo], title: nomeArquivo }).catch(() => undefined);
      return;
    }
  } catch { /* cai no download clássico */ }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Baixa um CSV (com BOM para o Excel reconhecer UTF-8). */
export function baixarCsv(nomeArquivo: string, conteudo: string): void {
  baixarArquivo(nomeArquivo, `\uFEFF${conteudo}`, 'text/csv;charset=utf-8');
}

/** "agora", "há 5 min", "há 3 h", "há 2 dias" (ou "em …" para datas futuras). */
export function tempoRelativo(iso: string, agora: Date = new Date()): string {
  const diff = agora.getTime() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return 'data inválida';
  const futuro = diff < 0;
  const min = Math.round(Math.abs(diff) / 60_000);
  if (min < 1) return 'agora';
  const dias = Math.round(min / 1440);
  const texto = min < 60 ? `${min} min` : min < 48 * 60 ? `${Math.round(min / 60)} h` : dias === 1 ? '1 dia' : `${dias} dias`;
  return futuro ? `em ${texto}` : `há ${texto}`;
}

export function dataParaNomeArquivo(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

/** Funções de fechamento dos modais abertos; o último é o do modal no topo. */
export const pilhaEsc: (() => void)[] = [];

const FOCAVEIS_TRAP =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Prende o Tab dentro de um diálogo/gaveta (handler de onKeyDown). */
export function prenderFocoTab(e: { key: string; shiftKey: boolean; preventDefault: () => void; currentTarget: HTMLElement }): void {
  if (e.key !== 'Tab') return;
  const itens = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCAVEIS_TRAP)].filter(
    (el) => el.offsetParent !== null || el === document.activeElement,
  );
  if (!itens.length) { e.preventDefault(); return; }
  const primeiro = itens[0];
  const ultimo = itens[itens.length - 1];
  if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
  else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
}
