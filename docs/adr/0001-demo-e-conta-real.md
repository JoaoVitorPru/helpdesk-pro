# ADR 0001 — Demonstração local e conta real no mesmo app

**Contexto.** O projeto precisa ser avaliável por um recrutador sem
cadastro e, ao mesmo tempo, funcionar como sistema de verdade com login,
banco e vários aparelhos. Dois apps separados dobrariam a manutenção e a
demo divergiria do produto.

**Decisão.** Um app, dois repositórios atrás da mesma interface
(`src/lib/repositorio.ts`): demo em `localStorage` com dados de exemplo e
conta real no Supabase. A escolha vem do login/sessão. Regras de domínio
(`src/lib/`) são as mesmas nos dois modos. O que é simulado é rotulado na
tela nos dois modos (e-mail de saída, caixa de e-mail, disparo de webhook
pelo app, marketplace) — a demo nunca finge ser a conta real, nem o
contrário: selo "Demo" só na demo, URL do projeto só na conta real.

**Custo aceito.** Estado local precisa de validação profunda na leitura
(`src/lib/validacao.ts`: storage é entrada não confiável) e de separação
por escopo+pessoa (rascunho, filtros, votos e recentes de busca não vazam
entre contas na mesma aba). A demo não prova RLS — quem prova é o
`npm run test:banco` contra a cadeia SQL.

**Mudaria se** a demo virasse produto multiusuário de verdade: aí ela
sairia do bundle e viraria um tenant descartável no servidor.
