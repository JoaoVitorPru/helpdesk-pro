// Utilitários de interface sem JSX.

export function formatarData(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function iniciais(nome: string): string {
  return nome
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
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

export function dataParaNomeArquivo(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

/** Funções de fechamento dos modais abertos; o último é o do modal no topo. */
export const pilhaEsc: (() => void)[] = [];
