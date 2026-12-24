-- HelpDesk Pro 8.3.0 — ONDA 3 (base governada, NPS/CES, fechamento de loop).
-- ORDEM no SQL Editor do Supabase:
--   schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql →
--   v9-seguranca.sql → v10.sql → v11.sql → v12.sql POR ÚLTIMO.
-- Idempotente: pode executar mais de uma vez. Não apaga dados.
-- NÃO executado automaticamente pelo app: quem roda é o dono do projeto.
--
-- O que entra:
--  1) artigos.dono / validade_em / estado (rascunho|publicado|arquivado) /
--     empresa_id (null = todas) / origem_chamado_codigo — governança da base.
--  2) buscas_sem_resultado — o que procuraram e não acharam (pública/interna).
--  3) avaliacoes_extra — NPS (0–10) e CES (1–5) além do CSAT 1–5.
--  4) tarefas_loop — nota baixa vira tarefa com responsável e prazo.
-- AutoQA e voz do cliente são cálculo local no app (lib/onda3.ts), sem tabela.

begin;

alter table public.artigos
  add column if not exists dono text not null default 'Equipe de suporte',
  add column if not exists validade_em date,
  add column if not exists estado text not null default 'publicado',
  add column if not exists empresa_id text,
  add column if not exists origem_chamado_codigo text,
  add column if not exists atualizado_em timestamptz not null default now();

do $$ begin
  alter table public.artigos add constraint artigos_estado_check
    check (estado in ('rascunho', 'publicado', 'arquivado'));
exception when duplicate_object then null; end $$;

-- Artigos que já existiam ganham validade de 6 meses para não quebrar a regra.
update public.artigos set validade_em = current_date + 180
  where estado = 'publicado' and validade_em is null;

-- Publicado exige dono e validade (a mesma regra do app).
do $$ begin
  alter table public.artigos add constraint artigos_publicado_governado
    check (estado <> 'publicado' or (length(trim(dono)) >= 2 and validade_em is not null));
exception when duplicate_object then null; end $$;

create table if not exists public.buscas_sem_resultado (
  id uuid primary key default gen_random_uuid(),
  termo text not null check (length(termo) between 3 and 120),
  origem text not null check (origem in ('publica', 'interna')),
  vezes integer not null default 1 check (vezes >= 1),
  ultima_em timestamptz not null default now(),
  unique (termo, origem)
);

create table if not exists public.avaliacoes_extra (
  id uuid primary key default gen_random_uuid(),
  chamado_id uuid not null references public.chamados (id) on delete cascade,
  nps integer check (nps between 0 and 10),
  ces integer check (ces between 1 and 5),
  comentario text not null default '' check (length(comentario) <= 2000),
  criado_em timestamptz not null default now(),
  unique (chamado_id),
  check (nps is not null or ces is not null)
);

create table if not exists public.tarefas_loop (
  id uuid primary key default gen_random_uuid(),
  chamado_id uuid not null references public.chamados (id) on delete cascade,
  responsavel text not null,
  prazo_em timestamptz not null,
  motivo text not null,
  estado text not null default 'aberta' check (estado in ('aberta', 'concluida')),
  criada_em timestamptz not null default now(),
  concluida_em timestamptz
);

alter table public.buscas_sem_resultado enable row level security;
alter table public.avaliacoes_extra enable row level security;
alter table public.tarefas_loop enable row level security;

-- Busca sem resultado: equipe lê e registra a interna; a pública entra por
-- RPC/Edge Function com service role (anon não escreve direto).
drop policy if exists buscas_sem_resultado_equipe on public.buscas_sem_resultado;
create policy buscas_sem_resultado_equipe on public.buscas_sem_resultado
  for all using (public.eh_tecnico()) with check (public.eh_tecnico());

-- NPS/CES: quem abriu o chamado responde uma vez; equipe lê.
drop policy if exists avaliacoes_extra_leitura on public.avaliacoes_extra;
create policy avaliacoes_extra_leitura on public.avaliacoes_extra
  for select using (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id));
drop policy if exists avaliacoes_extra_responder on public.avaliacoes_extra;
create policy avaliacoes_extra_responder on public.avaliacoes_extra
  for insert with check (public.eh_solicitante_do_chamado(chamado_id));

-- Tarefas de loop: só a equipe.
drop policy if exists tarefas_loop_equipe on public.tarefas_loop;
create policy tarefas_loop_equipe on public.tarefas_loop
  for all using (public.eh_tecnico()) with check (public.eh_tecnico());

create index if not exists idx_artigos_estado_validade on public.artigos (estado, validade_em);
create index if not exists idx_tarefas_loop_abertas on public.tarefas_loop (estado, prazo_em);

commit;
