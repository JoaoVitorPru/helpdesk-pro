# Qualidade medida — Onda 6 do sprint (v8.29.0, 29/12/2026)

Escopo e limites antes do placar: tudo aqui foi medido **nesta máquina,
localmente**, na demonstração e na lógica pura. Não foi exercitado: conta
real logada, painel do Supabase, iPhone do dono, leitor de tela de
verdade, latência do banco publicado nem muitos usuários reais ao mesmo
tempo. SQL novo: nenhum (a v23 segue versionada, aguardando o dono
executar no painel).

## Cobertura (Vitest, `src/lib`)

| Métrica | Antes (8.28) | Depois (8.29) |
|---|---|---|
| Statements | 73,46% | **75,47%** (6.340/8.401) |
| Functions | 71,37% | **73,26%** (1.449/1.978) |
| Branches | 66,57% | **68,31%** (5.433/7.954) |

Buracos fechados onde importava (eram 0% ou quase): `util.ts` 0% → 97,6%
(tempo relativo, foco preso, foco no título, download), `mfa.ts` 18,4% →
92,2%, `pessoalSync.ts` 0% → 100%, `pessoalSyncMotor.ts` 0% → 87,5%.
Piso travado em `vitest.config.ts` (74/71/67/74) para não regredir em
silêncio. O que continua puxando o número para baixo é cola de
navegador/Supabase (`auth`, `contaReal`, `repositorio*`,
`sincronizacao*`, `imagem`/canvas): provado por E2E e `test:banco`, não
por mock que finge rede — inflar cobertura com dublê de servidor seria
simulação fingindo real.

Defeitos que os testes novos provaram antes da correção:

1. **`tempoRelativo` com data inválida mostrava "há NaN dias"** nas
   notificações, caixa de e-mail e fila. Agora: "data inválida", igual
   ao `formatarData`.
2. **MFA podia falhar aberto num caminho estreito**: servidor dizendo
   aal1→aal2 (desafio necessário) mas a lista de fatores sem nenhum
   verificado devolvia `null` e a pessoa entrava sem código. Agora
   lança e cai na tela fail-closed de tentar de novo.
3. **Flush pessoal atrasava chamado em 60 s**: marcar notificação como
   lida com um chamado pendente na mesma fila respondia "adiar" para a
   operação de chamado, que ia para o fim da fila com espera. O
   `flushOutbox` ganhou o filtro `apenas` — operação alheia nem é
   tocada (ordem e espera intactas).

## Acessibilidade (axe-core, Playwright)

A varredura cobria 12 telas/estados (apresentação, login, caminho
principal dos dois papéis, ajuda pública), só tema claro e só desktop.
Agora são **31 varreduras**: serviços, ajuda, chat, equipamentos, perfil,
segurança, aplicativo e meus dados do solicitante; entrada (e-mail e
chat), quadro, base, relatórios e automação do técnico; diálogos de
notificações e busca global; widget público; tema escuro; celular 390px.
Falha em violação serious/critical (WCAG 2.0/2.1/2.2 A e AA).

A ampliação achou 6 violações graves reais, todas corrigidas:

- **Contraste**: texto azul pequeno (`--primaria-texto` #2563eb) sobre
  `--superficie-2` dava 4,46:1, abaixo do AA 4,5:1 (coluna do quadro,
  cartões). Um tom abaixo no tema claro (#1d4ed8, 5,78:1); o teste de
  contraste agora confere esse fundo e o de seleção nos dois temas.
- **Alvo de toque < 24px** (WCAG 2.5.8): botão "expandir" das
  notificações, `summary` de details e o × dos chips de visão/filtro.
- **Nome acessível sem o texto visível** (label-in-name): botão
  "Resolver" com aria-label "Marcar como resolvido: CH-…". O nome agora
  começa pelo rótulo visível ("Resolver CH-…"), também no quadro.

Limite honesto: axe verifica ~30–40% dos critérios (contraste, nome
acessível, ARIA, rótulos, alvos). Ordem de leitura com sentido, foco
lógico em fluxo e uso real com leitor de tela continuam fora — teste
manual, não declarado como feito.

## Carga e estresse locais (`src/lib/carga.test.ts`)

Massa com semente fixa, repetível: **10.000 chamados** e outbox no teto.
Medianas de 3 rodadas nesta máquina:

| Operação | Tempo |
|---|---|
| Busca global 10k (fria, monta cache de texto) | ~133 ms |
| Busca global 10k (cache quente) | ~13 ms |
| Filtrar + ordenar por SLA 10k | ~55 ms |
| Ordenar 10k (antigos / novos / prioridade / atualizados) | ~29 / ~33 / ~43 / ~44 ms |
| Flush de 200 operações mistas (ok + recusa permanente) | ~38 ms |

Invariantes provadas sob volume: busca acha exatamente o gabarito (100
de 10.000; código sem hífen acha 1), ativos antes de encerrados,
ninguém some nem duplica em nenhuma ordem, teto de 200 operações
respeitado ao enfileirar 250, nenhuma operação executada duas vezes,
recusadas visíveis com teto próprio, falha transitória na cabeça para
o flush preservando a ordem das 200.

A medição também achou desperdício: ordenar parseava as datas ISO
dentro do comparador (~122 ms em "antigos" para 10k). Instantes
pré-calculados uma vez por chamado: ~29 ms. Isso **não** é teste de
concorrência real: duas abas disputando a mesma fila e N usuários no
banco publicado seguem sem prova — o segundo seria gasto/risco no
projeto do dono, decisão dele.

## Performance no navegador e bundle

E2E novo (`e2e/desempenho.spec.ts`): demonstração com **2.000 chamados**
gravados, abrir a fila (100 renderizados de 2.000) e buscar — tempos
medidos do lado do teste, com o custo do próprio Playwright dentro:
fila ~0,4 s, busca ~0,35 s nesta máquina. Teto do teste: 5 s (regressão
de ordem de grandeza, não cronômetro de precisão).

Bundle inicial medido de novo (`npm run build && npm run
orcamento:bundle`): JS **677.689 B crus / 216.577 B gzip** (teto
680.000 / 218.000), CSS **179.800 / 33.219** (teto 180.000 / 33.400).
Folga pequena demais para apertar o orçamento sem otimização de
verdade — o teto fica como está, declarado, em vez de apertado no
papel e estourado na próxima tela.

## Hooks e skills do Claude Code

Hook determinístico novo (`.claude/hooks/proteger-caminhos.mjs`,
PreToolUse): bloqueia escrita em `.env*` (exceto `.env.example`) e em
`.github/workflows/`, `git push` e leitura de `.env` via shell — as
regras 6 e 7 do `CLAUDE.md` que as permissões sozinhas não cobriam.
Testado com 9 entradas simuladas (bloqueia/libera conforme o caso;
entrada ilegível libera, para nunca travar a sessão). Hook de projeto
só vale depois do diálogo de confiança do Claude Code na pasta.
Teste a cada edição ficou de fora de propósito: lento e barulhento;
fechamento continua `typecheck && lint && test`.

Auditoria das skills instaladas na máquina do dono
(`~/.claude/skills`, fora do repo): 33 skills, 6 com scripts. Nenhuma
pede credencial no texto. Rede só onde é a função: o auditor de supply
chain consulta registros públicos (npm/PyPI/OSV — manda nomes de
pacotes) e o semgrep pode baixar rulesets de terceiros se configurado.
Limite: varredura por padrão de texto, não leitura linha a linha dos
500+ arquivos; a pasta `synced/` (skills sincronizadas do Muse) ficou
fora do escopo.

Reconfirmado na Onda 7 (v8.30.0, 30/12/2026): as suítes rodaram de
novo nesta sessão com os mesmos números (956 unitários + 214 E2E +
223 verificações de banco, typecheck limpo, lint 0 erros); nenhuma
medição acima mudou, porque a 8.30 é só documentação.
