---
description: Executa uma onda de melhoria do HelpDesk Pro com lentes, testes e documentação
argument-hint: [tema da onda]
---

Tema da onda: $ARGUMENTS

Siga o método do projeto (ver `CLAUDE.md`):

1. **Diagnóstico antes de mexer:** leia o código e os testes da área;
   liste o que faz e o que não faz sentido, com evidência.
2. **Lentes independentes** quando o tema for amplo: delegue aos
   agentes em `.claude/agents/` (segurança/RLS, UI, testes) em
   paralelo e confira as afirmações antes de aceitar.
3. **Corrija com teste:** cada defeito ganha teste que prova o defeito
   e depois a correção. Simulação nunca finge ser real; custo real é
   documentado para decisão do dono.
4. **Verifique:** `npm run typecheck && npm run lint && npm test`;
   UI pede E2E + screenshot desktop/mobile, claro/escuro,
   técnico/solicitante; SQL pede `npm run test:banco` e arquivo
   versionado idempotente (executar no painel é decisão do dono).
5. **Documente:** CHANGELOG, README e docs afetados; declare escopo,
   limites e o que ficou aberto antes do placar.
