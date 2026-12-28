# HelpDesk Pro — contexto para agentes de código

Sistema de chamados de suporte (React 19 + TypeScript + Vite + Supabase),
projeto de portfólio do João Vitor Prudencio. Demo pública no GitHub Pages;
conta real no Supabase (ref `xpgdnzollhgmyqzergpo`). Versão atual: ver
`package.json`. Este arquivo é curto de propósito: detalhe mora em
`README.md`, `DESIGN.md`, `SECURITY.md`, `docs/backend.md` e `docs/adr/`.

## Comandos

```bash
npm run dev            # desenvolvimento
npm run typecheck      # tsc -b
npm run lint           # oxlint
npm test               # vitest (unitários)
npm run test:e2e       # playwright
npm run test:banco     # harness RLS em Postgres local (tests/banco.mjs)
npm run build          # tsc -b && vite build
npm run orcamento:bundle
```

Fechamento de qualquer mudança: `typecheck && lint && test` no mínimo;
mudança de UI pede E2E e conferência visual (desktop/mobile, claro/escuro,
técnico/solicitante); mudança de SQL pede `test:banco`.

## Mapa

- `src/telas/` telas por papel; `src/lib/` núcleo puro testável;
  `src/useOperacao.ts` estado da operação + outbox; `src/design.css`
  última camada de CSS (regras de componente).
- `supabase/` cadeia SQL versionada + `email-templates/`.
- `e2e/` Playwright; `tests/banco.mjs` harness de RLS.

## Regras que não se quebram

1. **Evidência antes do placar.** Declare escopo e limites do que foi
   olhado antes de dizer que está certo. Nada de "tudo certo" de uma
   lente só; auditoria séria usa lentes independentes.
2. **Simulação nunca finge ser real.** O que é demo/local/simulado é
   rotulado na tela. Custo real (domínio, plano pago, WhatsApp oficial,
   IA paga) é documentado para decisão do dono — nunca gasto nem
   simulado como ligado.
3. **Demo × conta real.** Demo é 100% local e rotulada; conta real só
   com sessão Supabase. Solicitante vê só os próprios chamados, em
   linguagem simples, sem jargão de técnico.
4. **SQL só na ordem da cadeia** (`docs/backend.md` é a fonte da ordem).
   Nunca reexecute arquivo antigo depois dos novos: policy permissiva
   soma por OR e reabre furo de RLS. SQL novo entra como arquivo
   versionado idempotente; executar no painel é decisão do dono.
   Cadeia executada no projeto publicado até a v22 (27/12/2026); v23
   versionada e aguardando o dono executar no painel.
5. **Identidade aprovada:** emblema headset + azul do microfone
   (`--primaria: #2563eb` claro, `#60a5fa` escuro). Tela calma, uma ação
   principal por tela, nada poluído nem com cara de IA. Fonte dos
   valores é o CSS; `DESIGN.md` descreve. Briefs antigos em pastas de
   proactivity podem estar defasados (ex.: verde-petróleo) — não use.
6. **Segredos fora do repo.** `.env*` nunca versionado; no front só URL
   + anon key pública (quem protege é a RLS). Nunca `service_role`.
7. **Documentar sempre:** CHANGELOG + README a cada versão; versão nova
   tem tag e release. CI está pronto localmente mas fora do remoto por
   falta de escopo `workflow` — não tente subir `.github/workflows/`.

## Como trabalhar aqui

- Antes de editar, entenda perguntando ao código (busque, leia os testes
  da área). Plano antes de mudança grande; correção de defeito pede
  teste que prova o defeito e depois a correção.
- Dê ao agente um jeito de conferir o próprio trabalho: rode os testes
  da área e, em UI, screenshot comparando com a referência aprovada.
- Briefing de tarefa delegada: tarefa, contexto, restrições e critério
  de pronto/verificação explícitos.
- Agentes de revisão em `.claude/agents/` são somente leitura de
  propósito; quem implementa e commita é a sessão principal.
- Gestão de limite: modelo/esforço proporcionais à tarefa; lente
  pesada no início da janela de uso, não no fim.
