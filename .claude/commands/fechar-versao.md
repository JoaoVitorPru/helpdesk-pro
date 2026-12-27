---
description: Fecha uma versão do HelpDesk Pro (versão, changelog, README, tag e release)
argument-hint: [versão, ex. 8.19.0]
---

Feche a versão $ARGUMENTS do HelpDesk Pro:

1. Rode a verificação completa e registre os números reais:
   `npm run typecheck`, `npm run lint`, `npm test`,
   `npm run test:e2e`, `npm run test:banco`, `npm run build`,
   `npm run orcamento:bundle`. Não declare verde o que não rodou.
2. Atualize `package.json` (versão), `CHANGELOG.md` (notas com
   evidência e limites) e `README.md` (números e estado do SQL).
3. Commit, tag `v$ARGUMENTS`, push e release no GitHub com as mesmas
   notas do changelog. Deploy da demo e conferência do bundle no ar.
4. SQL novo: deixe o arquivo versionado e liste para o dono executar
   no painel — não execute por conta própria.
5. Não suba `.github/workflows/` (falta escopo `workflow` no token).
