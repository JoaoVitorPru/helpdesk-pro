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
7. `supabase/v9-seguranca.sql` **por último** — coerência papel⇄cargo,
   policies por cargo, `pode_ver_chamado` com empresa, quotas, DELETE de
   anexo, auditoria mascarada/restrita, `on delete`/LGPD, grants explícitos.

Rodar v8/v9 antes das outras deixa furos. Todos são idempotentes e
transacionais (v8/v9): rodar de novo não apaga dados.

## 3. Configurar o Auth no painel

- **Authentication → URL Configuration**: Site URL = URL pública do app;
  Redirect URLs incluem a mesma URL (recuperação de senha e OAuth voltam
  para ela, sem query herdada).
- **Authentication → Policies**: senha mínima 8+; ligar **Secure password
  change** (troca de senha exige reautenticação recente).
- Confirmação de e-mail: ligada é o padrão seguro; o app avisa para
  confirmar antes do primeiro acesso.
- SSO (Google/Microsoft): só ligue o provedor se for usar; confira o
  vínculo automático por e-mail verificado antes de abrir para domínio
  externo. Sem provedor ligado, os botões da demonstração são simulação
  rotulada.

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
