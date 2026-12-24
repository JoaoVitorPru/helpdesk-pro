-- HelpDesk Pro 8.2.0 — ONDA 2 (aguardando solicitante, tags, campos).
-- ORDEM no SQL Editor do Supabase:
--   schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql →
--   v9-seguranca.sql → v10.sql → v11.sql POR ÚLTIMO.
-- Idempotente: pode executar mais de uma vez. Não apaga dados.
-- NÃO executado automaticamente pelo app: quem roda é o dono do projeto.
--
-- O que entra:
--  1) status 'aguardando_solicitante' na constraint de chamados.status —
--     o relógio de SLA pausa nesse status (cálculo no app, lib/domain.ts).
--  2) chamados.pausas_sla (jsonb) — intervalos de pausa do SLA.
--  3) chamados.tags (text[]) e chamados.campos_personalizados (jsonb).
-- SLA por empresa, OLA entre equipes, lembrete/auto-fechamento e a
-- definição dos campos personalizados são configuração do app (cadastro
-- local da operação, como macros/equipes); o banco guarda só o chamado.

begin;

alter table public.chamados
  add column if not exists pausas_sla jsonb not null default '[]'::jsonb,
  add column if not exists tags text[] not null default '{}',
  add column if not exists campos_personalizados jsonb not null default '{}'::jsonb;

alter table public.chamados drop constraint if exists chamados_status_check;
alter table public.chamados add constraint chamados_status_check
  check (status in ('aberto', 'em_atendimento', 'aguardando_solicitante', 'resolvido', 'fechado'));

do $$ begin
  alter table public.chamados add constraint chamados_tags_teto
    check (coalesce(array_length(tags, 1), 0) <= 20);
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.chamados add constraint chamados_pausas_sla_lista
    check (jsonb_typeof(pausas_sla) = 'array' and jsonb_array_length(pausas_sla) <= 100);
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.chamados add constraint chamados_campos_personalizados_objeto
    check (jsonb_typeof(campos_personalizados) = 'object');
exception when duplicate_object then null; end $$;

create index if not exists idx_chamados_tags on public.chamados using gin (tags);
create index if not exists idx_chamados_status on public.chamados (status);

commit;
