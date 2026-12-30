# Recriar o backend do zero (runbook)

Conta real = projeto Supabase (Postgres + Auth + Storage + Realtime).
A demonstração não precisa de nada disto. Sem custo: o plano gratuito basta.

## 1. Criar o projeto

1. Crie um projeto em [supabase.com](https://supabase.com) (região próxima,
   ex.: São Paulo).
2. Guarde a senha do banco fora do repositório. Nunca use a chave
   `service_role` no front-end, no build ou em commit.

## 2. Rodar os SQLs na ordem obrigatória

No **SQL Editor**, um arquivo por vez, nesta ordem:

1. `supabase/schema.sql` — tabelas-núcleo, RLS, bucket privado, blindagens
   (as seções 6 e 7 espelham v8 e v9 para a instalação nascer fechada).
2. `supabase/seed.sql` — os 45 artigos da central de ajuda.
3. `supabase/v4.sql` — origem/e-mail, catálogo, triagem, auditoria por trigger.
4. `supabase/v6.sql` — multi-empresa (`empresas`, `empresa_id`, isolamento).
5. `supabase/v7.sql` — ITIL (problemas/mudanças), plantão, cargo fino.
6. `supabase/v8-seguranca.sql` — fecha o que v4/v6/v7 abrem (auditor
   somente-leitura, DELETE fechado, blindagens, tetos).
7. `supabase/v9-seguranca.sql` — coerência papel⇄cargo,
   policies por cargo, `pode_ver_chamado` com empresa, quotas, DELETE de
   anexo, auditoria mascarada/restrita, `on delete`/LGPD, grants explícitos.
8. `supabase/v10.sql` → `v11.sql` → `v12.sql` → `v13.sql` → `v14.sql` —
   nota interna/merge, pausa de SLA, base governada/NPS, status/chat/
   CMDB/campo, governança/retenção.
9. `supabase/v15-revisao-banco.sql` — revisão completa: mata policies
   legadas permissivas, auditor somente-leitura em tudo, escrita por
   cargo, desativado perde cargo, blindagens e índices.
10. `supabase/v16-completude.sql` — cadastros da operação
    no banco (equipes/fila, ativos, catálogo, macros, regras, aprovações,
    contratos, caixa de e-mail, SLA/feriados, roteamento, cargos).
    Desde a 8.8 o app sincroniza essas telas (outbox + mescla de 3 vias);
    sem a v16, o app detecta, avisa uma vez e os cadastros ficam locais,
    subindo quando as tabelas existirem.
11. `supabase/v17-validar-constraints.sql` — valida as
    constraints que nasceram NOT VALID (v9 §7, v15 §9, v16: 42 na
    cadeia). Inventaria `pg_constraint` sem lista fixa, valida uma a uma
    com falha isolada e relatório final; dado antigo violador não é
    alterado nem forçado — a constraint dele segue NOT VALID, nomeada
    com a contagem de violadores. Idempotente: reexecutar depois de
    corrigir o dado fecha o que restou.
12. `supabase/v18-auditoria-onda3.sql` — varredura de
    segurança/qualidade sobre v8.1–v8.9: aprovação não nasce aprovada,
    chat não forja mensagem de sistema nem recebe em conversa encerrada,
    conta desativada não lê, leitura por cargo alinhada à matriz padrão
    (caixa de e-mail fora de atendente/auditor etc.), tetos de
    tags/pausas/seguidores e a RPC `anonimizar_chamado` da retenção LGPD
    (só admin/sênior, só chamado fechado; devolve os caminhos dos anexos
    para o app apagar do Storage).
13. `supabase/v17-validar-constraints.sql` **de novo** — segunda passada
    só de validação, para validar as 3 constraints novas que a v18 criou.
    É a única reexecução da cadeia e não reabre furo: a v17 não cria nem
    altera policy, só valida constraint. (No projeto publicado foi assim:
    v17 → v18 → v17, em 24/12/2026.)
14. `supabase/v19-perfil.sql` — perfil — perfil da conta (8.14):
    coluna `perfis.avatar_caminho` (constraint impede apontar para a pasta
    de outra pessoa), bucket **privado** `avatares` (1 MB, só JPEG — o app
    recorta/reduz antes), leitura só autenticada via URL assinada, escrita
    só em `<uid>/avatar.jpg` com a conta ativa, e edição do próprio perfil
    com grant por coluna (só `nome`/`avatar_caminho`) + policy da própria
    linha. Sem ela, "Meu perfil" abre e e-mail/senha/tema funcionam;
    salvar nome/foto avisa que falta executar a v19.
15. `supabase/v20-cargo-admin.sql` — cargo de pessoa (8.15):
    RPC `definir_cargo_pessoa` restrita a admin ativo para trocar papel+cargo
    de outra pessoa por id (bloqueia o próprio cargo e rebaixar o último
    admin). Sem ela, a tela de Cargos mostra o cargo real do servidor e a
    troca avisa que falta ativar no servidor, sem fingir que trocou.
16. `supabase/v21-performance-rls.sql` — performance (8.17): índices nas
    FKs sem índice líder + policies reescritas para
    `(select auth.uid())`/`(select helper())` via `ALTER POLICY`
    programático e idempotente, sem mudar semântica. Sem ela tudo
    funciona, só mais lento conforme a base cresce.
17. `supabase/v22-anexos-pdf-log.sql` — anexos (8.18): o
    bucket privado `anexos` passa a aceitar `application/pdf` e
    `text/plain` além de imagem (mesmo teto de 5 MB, mesmas policies).
    Executada em 27/12/2026; a parte do cliente ligou na 8.23 (validação
    de conteúdo: assinatura `%PDF-`, texto sem binário/HTML disfarçado;
    galeria mostra PDF/log como cartão de arquivo com URL assinada).
18. `supabase/v23-conversao-e-matriz.sql` **por último** — conversão e
    matriz (8.25): RPC `criar_chamado_convertido` (chamado de e-mail/chat
    nasce na conta ativa de quem pediu — no e-mail, só conta com
    e-mail confirmado; no chat, o dono é o `visitante_id` autenticado
    da conversa, nunca o e-mail digitado; sem conta, no nome de quem
    converteu, com `vinculado=false`) e `tenho_permissao` +
    policies restritivas que amarram a escrita das áreas listadas à
    matriz editável — retirar permissão na tela fecha no servidor,
    conceder além do piso continua não liberando (ADR 0006). Matriz
    padrão semeada só onde não há linha. **Ainda não executada no
    projeto publicado** (pendente do dono, 28/12/2026): sem ela, o app
    converte do jeito antigo e avisa.

Rodar fora da ordem deixa furos, e **reexecutar arquivo antigo depois dos
novos reabre furos** (policy permissiva soma por OR) — a única exceção é a
segunda passada da v17 depois da v18 (passo 13), que só valida constraints
e não toca em policy. Fora isso, o último arquivo executado deve ser
sempre o mais novo; a cadeia termina na v23. No projeto publicado ela já
foi executada até a v22: schema–v9 em 23/12/2026; v10–v14, v15+v16 e
v17→v18→v17 em 24/12/2026; v19 e v20 em 26/12/2026 (v20 executada às
23h28, com templates de convite/reautenticação reaplicados no painel);
v21 e v22 executadas em 27/12/2026; a v23 aguarda execução do dono.
v8 em diante são transacionais;
schema/v4/v6/v7 não têm begin/commit. Validação reproduzível da cadeia
inteira (duas passadas + RLS por papel, Postgres local): `npm run test:banco`.

## 3. Configurar o Auth no painel

- **Authentication → URL Configuration**: Site URL = URL pública do app;
  Redirect URLs incluem a mesma URL (recuperação de senha e OAuth voltam
  para ela, sem query herdada).
- **Authentication → Policies**: senha mínima 8+; ligar **Secure password
  change** (troca de senha exige reautenticação recente).
- Confirmação de e-mail: ligada é o padrão seguro; o app avisa para
  confirmar antes do primeiro acesso. Templates em
  `supabase/email-templates/` (colar no painel, ver o README de lá): os 5
  com link apontam para `#/confirmar?token_hash={{ .TokenHash }}&type=…`
  e só concluem no clique do botão (`verifyOtp`), sem consumir no GET.
  Link mágico, troca de e-mail e reautenticação **não têm tela no app
  hoje** — são só via painel/futuro (ver o README dos templates).
- **Email OTP expiration = 86400** (24 horas, Authentication → Sign In /
  Providers → Email): é a validade que app e templates prometem para
  todos os links de e-mail (confirmação, convite, recuperação, link
  mágico, troca de e-mail). Só o link mais novo vale; reenviar invalida
  o anterior.
- Site URL **sem barra no final** (os templates montam
  `{{ .SiteURL }}#/confirmar?…`).
- Se o SMTP é o Resend, desligue open/click tracking do domínio: o
  rastreio reescreve o link e pode consumir/expirar a confirmação.
- SSO (Google/Microsoft): só ligue o provedor se for usar; confira o
  vínculo automático por e-mail verificado antes de abrir para domínio
  externo. Os botões ficam só na conta real; não há SSO simulado.

## 4. Ligar o app

Copie `.env.example` para `.env.local` (ou defina no build de produção):

```bash
VITE_SUPABASE_URL=https://<projeto>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key pública>
# opcional: restringe cadastro/login a domínios da empresa
VITE_DOMINIOS_PERMITIDOS=empresa.com.br
```

A anon key é pública por design; quem protege os dados é o RLS.
Quando o painel oferecer **publishable key** (`sb_publishable_…`), prefira
ela à anon key legada (JWT longo): é revogável sem trocar o JWT secret.
Rotacionar o JWT secret invalida todas as sessões — planeje janela.

## 5. Promover o primeiro técnico (papel E cargo)

Conta nova nasce **solicitante** sempre. Depois de criar a conta pelo app:

```sql
update public.perfis
   set papel = 'tecnico', cargo = 'admin'
 where id = '<uuid do usuário>'; -- Authentication → Users
```

Cargos: `admin`, `tecnico_senior`, `tecnico`, `atendente`, `auditor`
(todos com papel `tecnico`) e `solicitante`. O trigger da v9 mantém
papel⇄cargo coerentes; promover só pelo papel vira técnico comum.
Para desligar alguém: `ativo = false` (se a coluna existir) **e** banir no
painel Auth. Para rebaixar: `papel = 'solicitante', cargo = 'solicitante'`.

Empresas (v6): cadastre em `empresas` e informe `empresa_id` nos perfis
dos solicitantes; chamado novo do solicitante herda a empresa do perfil.

## 6. Verificação pós-migração

```sql
-- v9 aplicada?
select proname from pg_proc where proname in ('pode_ver_chamado', 'expurgar_auditoria');
-- policies: compare com o esperado e apague legada com outro nome
select tablename, policyname, cmd, roles from pg_policies
 where schemaname in ('public', 'storage') order by 1, 2;
-- papel × cargo coerentes?
select nome, papel, cargo from public.perfis
 where (papel = 'solicitante') <> (cargo = 'solicitante');
-- objetos órfãos no Storage (conferir antes de apagar qualquer coisa)
select o.name, o.created_at from storage.objects o
 where o.bucket_id = 'anexos'
   and o.created_at < now() - interval '24 hours'
   and not exists (select 1 from public.anexos a where a.url = o.name);
```

Teste manual mínimo: criar conta solicitante (só vê os próprios chamados),
promover um técnico (vê todos), abrir chamado com anexo (URL assinada
abre), avaliar depois de resolvido, e conferir que atendente não edita
empresas nem aprova a própria mudança pela API.

## 7. Operação

- **Retenção da auditoria** (manual, sem cron): `select public.expurgar_auditoria(365);`
- **Eliminação LGPD**: procedimento completo no fim de
  `supabase/v9-seguranca.sql` (Storage → anexos → anonimizar perfil →
  apagar conta no Auth).
- **Deploy da demo**: build limpo (`npm run build`) publicado na branch
  `gh-pages`; nunca publicar a partir de um `dist/` antigo versionado.
- **Backup do banco**: o plano gratuito do Supabase **não** tem backup
  automático. O exportar/restaurar JSON do app cobre os cadastros
  locais e não substitui backup do banco; plano pago ou `pg_dump`
  agendado são decisão/custo do dono, documentados e não simulados.
