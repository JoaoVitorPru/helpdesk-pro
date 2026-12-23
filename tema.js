// Aplica o tema antes da primeira pintura (evita "flash" claro no modo escuro).
// Arquivo externo (não inline) para a CSP poder proibir script inline.
try {
  var t = localStorage.getItem('helpdesk-pro-tema');
  if (t !== 'claro' && t !== 'escuro')
    t = matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro';
  document.documentElement.dataset.tema = t;
} catch {
  /* sem localStorage: fica o tema padrão */
}
