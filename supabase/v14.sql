-- HelpDesk Pro 8.5.0 — ONDA 5 (governança do assistente, retenção LGPD).
-- ORDEM no SQL Editor do Supabase:
--   schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql →
--   v9-seguranca.sql → v10.sql → v11.sql → v12.sql → v13.sql → v14.sql.
-- Idempotente: pode executar mais de uma vez. Não apaga dados.
-- NÃO executado automaticamente pelo app: quem roda é o dono do projeto.
-- Até executar, essas configurações ficam neste navegador (o app diz isso).
--
-- MFA TOTP NÃO precisa de SQL: é do Supabase Auth. Se o cadastro de
-- autenticador responder que está desligado, ligue em
-- Authentication → MFA (TOTP) no painel do projeto.
--
-- O que entra:
--  1) governanca_assistente — assistente local ligado/desligado por empresa
--     (empresa_id '' = chamados sem empresa; PK não aceita null, e o app
--     traduz a chave local 'sem-empresa' para '' ao sincronizar).
--  2) politica_retencao — prazo e ação da retenção de chamados fechados.
--     A execução continua exigindo confirmação do administrador no app;
--     esta tabela só guarda a política, nenhum job apaga/anonimiza sozinho.

begin;

create table if not exists public.governanca_assistente (
  empresa_id text primary key default '' check (length(empresa_id) <= 100),
  ligado boolean not null default true,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id)
);

create table if not exists public.politica_retencao (
  id int primary key check (id = 1),
  ativa boolean not null default false,
  meses int not null default 24 check (meses between 1 and 240),
  acao text not null default 'anonimizar' check (acao in ('arquivar', 'anonimizar')),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id)
);

insert into public.politica_retencao (id) values (1) on conflict (id) do nothing;

alter table public.governanca_assistente enable row level security;
alter table public.politica_retencao enable row level security;

-- Leitura e escrita só da equipe: public.eh_tecnico() respeita
-- ativo=false (técnico desativado perde o acesso). Solicitante não vê nem altera
-- governança; o app ainda recorta por cargo (assistente.gerenciar /
-- retencao.gerenciar) antes de mostrar os controles.
drop policy if exists governanca_assistente_tecnico on public.governanca_assistente;
create policy governanca_assistente_tecnico on public.governanca_assistente
  for all to authenticated
  using (public.eh_tecnico()) with check (public.eh_tecnico());

drop policy if exists politica_retencao_tecnico on public.politica_retencao;
create policy politica_retencao_tecnico on public.politica_retencao
  for all to authenticated
  using (public.eh_tecnico()) with check (public.eh_tecnico());

-- Grants explícitos (RLS só é alcançada com grant). Anon não acessa.
revoke all on public.governanca_assistente from anon;
revoke all on public.politica_retencao from anon;
grant select, insert, update, delete on public.governanca_assistente to authenticated;
grant select, insert, update on public.politica_retencao to authenticated;

commit;
