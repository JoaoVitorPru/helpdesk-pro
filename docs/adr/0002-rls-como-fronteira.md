# ADR 0002 — RLS no Postgres é a fronteira de segurança

**Contexto.** O front-end é público (GitHub Pages) e a chave `anon` vai
no build. Qualquer pessoa pode chamar a API REST do PostgREST direto,
sem passar pela tela. Esconder botão não protege nada.

**Decisão.** Quem protege é o banco: Row Level Security em todas as
tabelas, policies por papel/cargo/empresa, triggers de blindagem
(quem cria é o solicitante, quota diária, campos congelados), RPCs
`security definer` estreitas para o que policy não expressa (avaliar,
anonimizar, trocar cargo, `conta_ativa`) e bucket privado com URL
assinada. A tela espelha a matriz de permissões para orientar (não
mostrar o que vai ser recusado), mas a recusa de verdade é do servidor —
e o cliente trata "0 linhas gravadas" separando conflito de versão de
sem-permissão. A cadeia SQL é versionada, idempotente quando possível e
provada em Postgres local (`npm run test:banco`: matriz negativa
papel × operação depois de cada migração relevante).

**Custo aceito.** Migração é operação manual no painel (sem CI de banco)
e reexecutar arquivo antigo depois dos novos reabre furos (policy
permissiva soma por OR) — o runbook em `docs/backend.md` é a única fonte
da ordem. Regra de negócio que só existe no navegador (aprovação de
catálogo, distribuição, motor de regras) pode ser pulada por quem chama
a API direto: está declarado no README, com o desenho de servidor no
ADR 0004.

**Mudaria se** houvesse backend próprio: a fronteira viraria a API, e o
RLS passaria a segunda camada.
