-- HelpDesk Pro 8.1.0 — ONDA 1 (operação de fila madura).
-- ORDEM no SQL Editor do Supabase:
--   schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql → v9-seguranca.sql → v10.sql POR ÚLTIMO.
-- Idempotente: pode executar mais de uma vez. Não apaga dados.
--
-- O que entra:
--  1) comentarios.interna / mencoes — nota interna da equipe com @menção.
--     A RLS abaixo é a garantia de verdade: solicitante NÃO lê nota interna
--     nem chamando a API direto, e só técnico cria nota interna.
--  2) chamados.pai_id / mesclado_em_id / seguidores — pai/filho, merge de
--     duplicado e seguidores/CC.
--  3) Presença (collision detection) entre aparelhos diferentes: NÃO usa
--     tabela — é o Supabase Realtime Presence. Passo manual no painel:
--     Database → Replication não é necessário para Presence; basta o app
--     abrir um canal `presence:chamado:<id>` com `supabase.channel(...)`
--     e `track({ nome, acao })`. Enquanto esse passo não é ligado no app,
--     a presença funciona entre abas/perfis do mesmo navegador
--     (localStorage + BroadcastChannel) e a tela rotula isso com honestidade.

begin;

-- 0) perfis.ativo de verdade: a v9 só respeitava ativo=false se a coluna
-- legada já existisse — num projeto novo ela nunca nascia e "desativar
-- técnico" não desligava nada. Agora a coluna nasce aqui (default true,
-- fora do SELECT do cliente: o grant por coluna da v9 não a inclui) e os
-- helpers passam a respeitá-la sempre.
alter table public.perfis
  add column if not exists ativo boolean not null default true;

create or replace function public.eh_tecnico()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis
                  where id = auth.uid() and papel = 'tecnico'
                    and coalesce(ativo, true));
$$;
create or replace function public.eh_auditor()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis
                  where id = auth.uid() and cargo = 'auditor'
                    and coalesce(ativo, true));
$$;
revoke all on function public.eh_tecnico() from public, anon;
grant execute on function public.eh_tecnico() to authenticated;
revoke all on function public.eh_auditor() from public, anon;
grant execute on function public.eh_auditor() to authenticated;

alter table public.comentarios
  add column if not exists interna boolean not null default false,
  add column if not exists mencoes text[] not null default '{}';

alter table public.chamados
  add column if not exists pai_id uuid references public.chamados (id) on delete set null,
  add column if not exists mesclado_em_id uuid references public.chamados (id) on delete set null,
  add column if not exists seguidores text[] not null default '{}';

do $$ begin
  alter table public.chamados add constraint chamados_pai_nao_e_ele_mesmo
    check (pai_id is null or pai_id <> id);
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.chamados add constraint chamados_mesclado_nao_e_ele_mesmo
    check (mesclado_em_id is null or mesclado_em_id <> id);
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.chamados add constraint chamados_seguidores_teto
    check (coalesce(array_length(seguidores, 1), 0) <= 50);
exception when duplicate_object then null; end $$;

create index if not exists idx_chamados_pai on public.chamados (pai_id);
create index if not exists idx_chamados_mesclado on public.chamados (mesclado_em_id);

-- Nota interna: leitura e criação só da equipe técnica.
-- pode_ver_chamado (v9) preserva a coerência de empresa do solicitante;
-- eh_solicitante_do_chamado sozinho reabriria chamado de outra empresa.
-- Auditor (somente leitura) não cria comentário, como na v9.
drop policy if exists "comentarios_leitura" on public.comentarios;
create policy "comentarios_leitura" on public.comentarios
  for select to authenticated
  using (
    public.eh_tecnico()
    or (not interna and public.pode_ver_chamado(chamado_id))
  );

drop policy if exists "comentarios_criacao" on public.comentarios;
create policy "comentarios_criacao" on public.comentarios
  for insert to authenticated
  with check (
    autor_id = auth.uid()
    and not public.eh_auditor()
    and (
      public.eh_tecnico()
      or (not interna and public.pode_ver_chamado(chamado_id))
    )
  );

commit;
