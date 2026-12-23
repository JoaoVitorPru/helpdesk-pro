# Changelog — HelpDesk Pro

Todas as versões, em ordem. Cada versão tem tag e release no GitHub com as
mesmas notas. Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/),
versionamento semântico.

## [7.0.2] — 2026-12-23

Segunda varredura de segurança, guiada por 5 skills instaladas no Claude Code
(Claude Security/Anthropic, OWASP, Supabase oficial, Cloudflare security-audit
e Trail of Bits supply-chain) — frentes front-end, SQL/RLS e infra/deps/PWA.

### Segurança
- **Storage**: policy de leitura permitia a qualquer conta logada listar e
  baixar TODOS os anexos (o UUID não protegia caminho enumerável). Agora só
  dono da pasta, técnico ou solicitante do chamado do anexo (v8, seção 5).
- **INSERT/UPDATE blindados por trigger**: solicitante não cria chamado já
  resolvido/com nota 5/técnico/código escolhido; ninguém reescreve
  solicitante/código/criação nem forja satisfação fora da RPC de avaliação.
- Anexo amarrado ao comentário/chamado certos e à pasta do autor; histórico
  com autor e data do servidor; comentário não finge canal automático;
  tetos de texto; empresas só da própria conta; cargo auditor não escreve
  pela API; privilégios revogados de `anon`.
- Front: backup restaurado com validação estrutural (item null/status
  forjado/duplicado recusados) + error boundary; ReDoS do parser `.eml`
  removido (tempo linear) com tetos e limite de 20 arquivos; cargo por nome
  não vale na conta real (só por id); exportação LGPD com allowlist exata;
  salvar ativo/contrato filtrado por empresa não apaga as outras; anexo
  https só do Storage (sem pixel de rastreio); catálogo/base respeitam a
  permissão da matriz; webhook recusa destino interno/credencial.
- Infra: headers do nginx agora saem de verdade (herança de `add_header`);
  CSP no topo do HTML e estreitada para o projeto Supabase; service worker
  só cacheia HTML válido e assets; `.gitignore` cobre `.env.*`;
  `npm ci --ignore-scripts`; Dependabot também para Docker.
- 382 testes unitários + 59 E2E. A v8 estendida continua precisando ser
  executada no SQL Editor do projeto publicado.

## [7.0.1] — 2026-12-23

Auditoria de código, documentação e cibersegurança (ver `SECURITY.md`).

### Segurança
- **Crítico corrigido no código/SQL**: conta nova não escolhe mais o papel
  "técnico" no cadastro — nasce sempre solicitante e técnico só por promoção
  manual do administrador. O app também parou de confiar no metadado de papel.
- **Crítico corrigido no SQL**: leitura de chamados/comentários/histórico/
  anexos deixou de ser `using (true)` (qualquer conta logada lia tudo pela
  API) e passou a ser restrita ao dono/técnico.
- Bucket de anexos privado, caminho com UUID imprevisível e URL assinada
  temporária (antes: bucket público, URL permanente).
- Comentário não é mais editável pela API; perfis de solicitantes não são
  mais legíveis por qualquer conta.
- CSP no `index.html` (script inline removido) e no nginx do Docker.
- Anexo só aceita PNG/JPG/GIF/WebP (SVG recusado); URL de anexo validada
  antes de renderizar; restauração de backup com teto de 10 MB/5.000 chamados.
- Senha de conta nova: mínimo de 8 caracteres na interface.
- Migração pronta para o projeto publicado: `supabase/v8-seguranca.sql`
  (**precisa ser executada no SQL Editor** — o código sozinho não muda o banco).

### Qualidade/documentação
- TypeScript em modo `strict` (passou sem erro).
- CI no GitHub Actions (testes, lint e build a cada push/PR) e Dependabot.
- Este changelog, `SECURITY.md`, tags e releases de todas as versões.
- 374 testes unitários + 59 E2E.

## [7.0.0] — 2026-12-23

Onda 4: ITIL (problema com causa raiz e mudança com risco × impacto, janela
sem conflito, plano de retorno e aprovação), escala de plantão com atribuição
automática de chamado urgente ao plantonista, permissões finas por cargo
(admin, sênior, técnico, atendente, solicitante, auditor somente-leitura),
backup versionado com restauração validada e PWA instalável levado ao máximo
(atalhos, offline, notificação local). 369 testes + 59 E2E.
Migração opcional: `supabase/v7.sql` (não executada no projeto publicado).

## [6.0.0] — 2026-12-23

Onda 3: assistente do técnico (resumo automático, casos parecidos com
solução, sugestão de resposta com fontes, previsão de estouro de SLA e de
volume, busca aproximada), multi-empresa com isolamento testado, login
corporativo Google/Microsoft (simulado e rotulado na demo) e marketplace de
integrações com estado honesto. 342 testes + 51 E2E.
Migração opcional: `supabase/v6.sql` (não executada).

## [5.0.0] — 2026-12-23

Auditoria aba por aba (44 screenshots, correções de mobile e documentação) +
onda 2: chat ao vivo que vira chamado, equipes e filas por departamento,
contratos e horas com alerta de saldo, aprovação em etapas e relatórios
personalizáveis com visões salvas. 315 testes + 45 E2E.

## [4.0.0] — 2026-12-23

Top 10 diferenciais da análise de 109 produtos concorrentes: e-mail →
chamado (caixa simulada rotulada + importação `.eml` real), macros com ações,
SLA em horário comercial com feriados e primeira resposta, catálogo de
serviços, ativos, API documentada + webhooks, motor de regras, triagem
automática com acurácia medida, central de ajuda pública com governança da
base, Docker e auditoria/LGPD. 258 testes + 39 E2E.
Migração opcional: `supabase/v4.sql`.

## [3.2.0] — 2026-12-22

Experiências separadas por papel, inclusive na demonstração: solicitante com
tela própria (meus chamados em linguagem simples, abrir, acompanhar, avaliar)
e técnico com a operação completa. 113 testes + 27 E2E.

## [3.1.0] — 2026-12-22

Escalonamento automático de SLA, rascunho/sugestão de resposta, PWA
instalável, relatório do período em PDF e code-splitting das telas.
Login dual: demonstração sem cadastro + conta real no Supabase.

## [3.0.0] — 2026-12-22

Front-end completo: login vitrine, quadro kanban arrastar-e-soltar, ações
rápidas, notificações, skeleton/animações, base de conhecimento completa com
45 artigos em 10 categorias, mobile otimizado.

## [2.0.0] — 2026-12-22

Camada de dados plugável com Supabase (Auth, Postgres, RLS, Realtime,
Storage), base de conhecimento, anexos, avaliação de satisfação, filtros
salvos, modo escuro, busca global e E2E com Playwright.

## [1.0.0] — 2026-12-22

Primeira versão: regras de negócio de chamados/SLA/métricas testadas,
interface completa (login demo, dashboard, fila, detalhe, novo chamado),
dashboard de gestão com período, reabertura e ranking de técnicos.
