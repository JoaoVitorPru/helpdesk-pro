#!/usr/bin/env node
// Hook PreToolUse do Claude Code (Onda 6, v8.29): trava determinística
// das regras 6 e 7 do CLAUDE.md — .env* (exceto .env.example) e
// .github/workflows/ ficam fora, e git push é do dono. As permissões em
// settings.json já negam Read(.env) e Bash(git push *); este hook cobre
// o que elas não cobrem: escrita em .env/workflows e leitura de .env via
// comando de shell. Rápido, sem rede, sem rodar teste: qualquer erro de
// leitura da entrada cai em saída 0 para nunca travar a sessão.
// Saída 2 bloqueia a ferramenta e devolve a mensagem ao agente.
let bruto = '';
process.stdin.on('data', (d) => (bruto += d));
process.stdin.on('end', () => {
  let entrada;
  try {
    entrada = JSON.parse(bruto);
  } catch {
    process.exit(0);
  }
  const input = entrada?.tool_input ?? {};
  const caminho = typeof input.file_path === 'string' ? input.file_path : '';
  const comando = typeof input.command === 'string' ? input.command : '';

  const ehEnv = (p) => /(^|\/)\.env(\.|$)/.test(p) && !/(^|\/)\.env\.example$/.test(p);
  const ehWorkflow = (p) => /(^|\/)\.github\/workflows\//.test(p);

  if (caminho && (ehEnv(caminho) || ehWorkflow(caminho))) {
    process.stderr.write(
      'Bloqueado pelo hook do projeto: .env e .github/workflows ficam fora (CLAUDE.md, regras 6 e 7).',
    );
    process.exit(2);
  }
  if (comando) {
    // git push é do dono (settings.json também nega; aqui pega variações
    // com caminho/flags que o padrão de permissão não casa).
    if (/\bgit\b[^|;&]*\bpush\b/.test(comando)) {
      process.stderr.write('Bloqueado pelo hook do projeto: git push é do dono (CLAUDE.md, regra 7).');
      process.exit(2);
    }
    // Leitura de .env via shell (cat/head/grep/redirecionamento).
    const tokens = comando.split(/[\s|;&<>()'"]+/);
    if (tokens.some((t) => ehEnv(t))) {
      process.stderr.write('Bloqueado pelo hook do projeto: segredos fora do repo (CLAUDE.md, regra 6).');
      process.exit(2);
    }
  }
  process.exit(0);
});
