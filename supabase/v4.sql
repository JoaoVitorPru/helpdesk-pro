-- HelpDesk Pro 4.0 — migração opcional do Supabase (rode DEPOIS de schema.sql).
-- ORDEM OBRIGATÓRIA: schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql → v9-seguranca.sql POR ÚLTIMO (rode v8 e v9 depois desta).
-- Idempotente: pode ser executada mais de uma vez. Não apaga dados.
--
-- O app detecta sozinho se estas colunas existem (repositorioSupabase.ts →
-- temRecursosEstendidos). Sem esta migração a conta real continua funcionando:
-- só não guarda origem por e-mail, serviço do catálogo, equipamento vinculado,
-- triagem e canal/autoria automática dos comentários.
--
-- O que NÃO está no banco (fica no navegador de cada técnico, por escolha de escopo):
-- macros, serviços do catálogo, cadastro de ativos, regras de automação, webhooks
-- simulados, expediente/feriados e a caixa de e-mail simulada. O README explica.

-- ---------------------------------------------------------------------------
-- 1) Colunas novas em chamados e comentarios
-- ---------------------------------------------------------------------------
alter table public.chamados
  add column if not exists origem text not null default 'portal',
  add column if not exists email_remetente text,
  add column if not exists servico_id text,
  add column if not exists servico_nome text,
  add column if not exists campos_servico jsonb not null default '[]'::jsonb,
  add column if not exists sla_horas numeric,
  add column if not exists ativo_id text,
  add column if not exists triagem jsonb;

do $$ begin
  alter table public.chamados
    add constraint chamados_origem_check check (origem in ('portal', 'email', 'catalogo'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.chamados
    add constraint chamados_sla_horas_check check (sla_horas is null or (sla_horas > 0 and sla_horas <= 720));
exception when duplicate_object then null; end $$;

alter table public.comentarios
  add column if not exists canal text not null default 'portal',
  add column if not exists automatico boolean not null default false;

do $$ begin
  alter table public.comentarios
    add constraint comentarios_canal_check check (canal in ('portal', 'email'));
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 2) Trilha de auditoria no servidor (independente do navegador)
--    Gravada por trigger: o cliente não consegue forjar nem apagar registros.
-- ---------------------------------------------------------------------------
create table if not exists public.auditoria (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  ator_id uuid references public.perfis (id) on delete set null,
  tabela text not null,
  operacao text not null,
  registro_id uuid,
  antes jsonb,
  depois jsonb
);

create index if not exists auditoria_em_idx on public.auditoria (em desc);

alter table public.auditoria enable row level security;

drop policy if exists "auditoria_leitura_tecnico" on public.auditoria;
create policy "auditoria_leitura_tecnico" on public.auditoria
  for select to authenticated using (public.eh_tecnico());
-- Sem policies de insert/update/delete: só o trigger (security definer) escreve.

create or replace function public.registrar_auditoria()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.auditoria (ator_id, tabela, operacao, registro_id, antes, depois)
  values (
    auth.uid(),
    tg_table_name,
    tg_op,
    case when tg_op = 'DELETE' then old.id else new.id end,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

drop trigger if exists auditoria_chamados on public.chamados;
create trigger auditoria_chamados
  after insert or update or delete on public.chamados
  for each row execute function public.registrar_auditoria();

drop trigger if exists auditoria_comentarios on public.comentarios;
create trigger auditoria_comentarios
  after insert or delete on public.comentarios
  for each row execute function public.registrar_auditoria();

-- ---------------------------------------------------------------------------
-- 3) Webhook de mudança de status (opcional — exemplo, não executado)
--
-- Caminho recomendado, sem SQL: Dashboard → Database → Webhooks → Create a new hook
--   tabela public.chamados, eventos INSERT e UPDATE, método POST, URL do seu sistema
--   e um cabeçalho de segredo (ex.: Authorization: Bearer <segredo>).
--   O corpo enviado traz { type, table, schema, record, old_record }.
--
-- Alternativa em SQL com pg_net (habilite a extensão antes). Descomente e ajuste:
--
-- create extension if not exists pg_net;
-- create or replace function public.avisar_status()
-- returns trigger language plpgsql security definer set search_path = public as $$
-- begin
--   if new.status is distinct from old.status then
--     perform net.http_post(
--       url := 'https://seu-sistema.example/webhooks/helpdesk',
--       headers := jsonb_build_object('Content-Type', 'application/json',
--                                     'Authorization', 'Bearer <segredo-guardado-no-vault>'),
--       body := jsonb_build_object('evento', 'chamado.status_alterado',
--                                  'codigo', new.codigo, 'de', old.status, 'para', new.status)
--     );
--   end if;
--   return new;
-- end; $$;
-- drop trigger if exists avisar_status on public.chamados;
-- create trigger avisar_status after update on public.chamados
--   for each row execute function public.avisar_status();
