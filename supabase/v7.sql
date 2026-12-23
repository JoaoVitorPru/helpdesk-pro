-- HelpDesk Pro 7.0 — onda 4 no banco: ITIL (problema/mudança), plantão e
-- ORDEM OBRIGATÓRIA: schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql → v9-seguranca.sql POR ÚLTIMO (rode v8 e v9 depois desta).
-- cargos finos. Rode DEPOIS de schema.sql (v4/v6 são opcionais e independentes).
-- Idempotente: pode ser executada mais de uma vez. Não apaga dados.
--
-- NÃO foi executada no projeto publicado — quem administra roda quando quiser,
-- no SQL Editor do Supabase. Sem ela, a conta real continua funcionando e os
-- cadastros da onda 4 ficam no navegador do técnico (a interface avisa).
-- Com ela: problemas, mudanças e turnos moram no banco com RLS (técnico lê e
-- escreve; solicitante não acessa) e o perfil ganha a coluna `cargo`.

-- ---------------------------------------------------------------------------
-- 1) Cargo fino no perfil
-- ---------------------------------------------------------------------------
alter table public.perfis
  add column if not exists cargo text not null default 'tecnico'
  check (cargo in ('admin', 'tecnico_senior', 'tecnico', 'atendente', 'solicitante', 'auditor'));

comment on column public.perfis.cargo is
  'Cargo fino (onda 4): admin, tecnico_senior, tecnico, atendente, solicitante, auditor. A matriz de permissões vive no app (src/lib/permissoes.ts).';

create or replace function public.meu_cargo()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select cargo from public.perfis where id = auth.uid()
$$;

revoke all on function public.meu_cargo() from public, anon;
grant execute on function public.meu_cargo() to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Problemas (ITIL): agrupam chamados recorrentes
-- ---------------------------------------------------------------------------
create table if not exists public.problemas (
  id text primary key,
  codigo text not null unique,
  titulo text not null,
  descricao text not null default '',
  status text not null default 'investigando'
    check (status in ('investigando', 'causa_identificada', 'contorno_aplicado', 'resolvido', 'fechado')),
  prioridade text not null default 'alta' check (prioridade in ('baixa', 'media', 'alta', 'critica')),
  responsavel text not null default '',
  chamados text[] not null default '{}', -- códigos CH- ligados
  causa_raiz text not null default '',
  solucao_contorno text not null default '',
  solucao_definitiva text not null default '',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  fechado_em timestamptz
);

-- ---------------------------------------------------------------------------
-- 3) Mudanças (ITIL): risco/impacto, janela, aprovação, resultado
-- ---------------------------------------------------------------------------
create table if not exists public.mudancas (
  id text primary key,
  codigo text not null unique,
  titulo text not null,
  descricao text not null default '',
  plano_retorno text not null default '',
  risco text not null default 'medio' check (risco in ('baixo', 'medio', 'alto')),
  impacto text not null default 'medio' check (impacto in ('baixo', 'medio', 'alto')),
  status text not null default 'rascunho'
    check (status in ('rascunho', 'aguardando_aprovacao', 'aprovada', 'recusada',
                      'em_execucao', 'concluida', 'falhou', 'cancelada')),
  responsavel text not null default '',
  janela_inicio timestamptz not null,
  janela_fim timestamptz not null check (janela_fim > janela_inicio),
  vinculos text[] not null default '{}', -- códigos CH-/PB- ligados
  aprovada_por text,
  aprovada_em timestamptz,
  comentario_aprovacao text not null default '',
  resultado text not null default '',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4) Escala de plantão
-- ---------------------------------------------------------------------------
create table if not exists public.plantoes (
  id text primary key,
  tecnico text not null,
  equipe_id text not null,
  inicio timestamptz not null,
  fim timestamptz not null check (fim > inicio),
  observacao text not null default '',
  trocado_com text,
  criado_em timestamptz not null default now()
);

create index if not exists plantoes_periodo_idx on public.plantoes (inicio, fim);
create index if not exists plantoes_equipe_idx on public.plantoes (equipe_id, inicio);

-- ---------------------------------------------------------------------------
-- 5) RLS: técnico opera; auditor só lê; solicitante não acessa
-- ---------------------------------------------------------------------------
alter table public.problemas enable row level security;
alter table public.mudancas enable row level security;
alter table public.plantoes enable row level security;

drop policy if exists problemas_tecnico_le on public.problemas;
create policy problemas_tecnico_le on public.problemas
  for select to authenticated using (public.eh_tecnico());

drop policy if exists problemas_tecnico_escreve on public.problemas;
create policy problemas_tecnico_escreve on public.problemas
  for all to authenticated using (public.eh_tecnico() and public.meu_cargo() <> 'auditor')
  with check (public.eh_tecnico() and public.meu_cargo() <> 'auditor');

drop policy if exists mudancas_tecnico_le on public.mudancas;
create policy mudancas_tecnico_le on public.mudancas
  for select to authenticated using (public.eh_tecnico());

drop policy if exists mudancas_tecnico_escreve on public.mudancas;
create policy mudancas_tecnico_escreve on public.mudancas
  for all to authenticated using (public.eh_tecnico() and public.meu_cargo() <> 'auditor')
  with check (public.eh_tecnico() and public.meu_cargo() <> 'auditor');

drop policy if exists plantoes_tecnico_le on public.plantoes;
create policy plantoes_tecnico_le on public.plantoes
  for select to authenticated using (public.eh_tecnico());

drop policy if exists plantoes_tecnico_escreve on public.plantoes;
create policy plantoes_tecnico_escreve on public.plantoes
  for all to authenticated using (public.eh_tecnico() and public.meu_cargo() in ('admin', 'tecnico_senior'))
  with check (public.eh_tecnico() and public.meu_cargo() in ('admin', 'tecnico_senior'));
