// Utilitários de interface sem JSX.

export function formatarData(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'data inválida';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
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

/** Baixa um CSV (com BOM para o Excel reconhecer UTF-8). */
export function baixarCsv(nomeArquivo: string, conteudo: string): void {
  const blob = new Blob(['\uFEFF', conteudo], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "agora", "há 5 min", "há 3 h", "há 2 dias" (ou "em …" para datas futuras). */
export function tempoRelativo(iso: string, agora: Date = new Date()): string {
  const diff = agora.getTime() - new Date(iso).getTime();
  const futuro = diff < 0;
  const min = Math.round(Math.abs(diff) / 60_000);
  if (min < 1) return 'agora';
  const texto = min < 60 ? `${min} min` : min < 48 * 60 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} dias`;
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
