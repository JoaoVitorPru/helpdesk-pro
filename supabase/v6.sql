-- HelpDesk Pro 6.0 — multi-empresa no banco (rode DEPOIS de schema.sql; v4.sql é opcional).
-- ORDEM OBRIGATÓRIA: schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql → v9-seguranca.sql POR ÚLTIMO (rode v8 e v9 depois desta).
-- Idempotente: pode ser executada mais de uma vez. Não apaga dados.
--
-- O app detecta sozinho se a coluna empresa_id existe
-- (repositorioSupabase.ts → temMultiEmpresa). Sem esta migração a conta real
-- continua funcionando com uma empresa só; o isolamento entre empresas fica
-- só nas regras da interface. Com ela, o isolamento vira policy de RLS:
-- solicitante só lê chamados da própria empresa, técnico lê todas.
--
-- NÃO foi executada no projeto publicado — quem administra roda quando quiser,
-- no SQL Editor do Supabase. Depois de rodar, cadastre as empresas na tabela
-- `empresas` e informe empresa_id nos perfis dos solicitantes.

-- ---------------------------------------------------------------------------
-- 1) Tabela de empresas e coluna empresa_id em perfis e chamados
-- ---------------------------------------------------------------------------
create table if not exists public.empresas (
  id text primary key,
  nome text not null,
  segmento text not null default '',
  cidade text not null default '',
  plano text not null default 'Essencial' check (plano in ('Essencial', 'Profissional', 'Enterprise')),
  ativa boolean not null default true,
  criado_em timestamptz not null default now()
);

alter table public.perfis
  add column if not exists empresa_id text references public.empresas (id) on delete set null;

alter table public.chamados
  add column if not exists empresa_id text references public.empresas (id) on delete set null;

create index if not exists chamados_empresa_idx on public.chamados (empresa_id);
create index if not exists perfis_empresa_idx on public.perfis (empresa_id);

-- ---------------------------------------------------------------------------
-- 2) Empresa de quem está logado (null para técnico/sem empresa)
-- ---------------------------------------------------------------------------
create or replace function public.minha_empresa()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select empresa_id from public.perfis where id = auth.uid();
$$;

revoke all on function public.minha_empresa() from public, anon;
grant execute on function public.minha_empresa() to authenticated;

-- ---------------------------------------------------------------------------
-- 3) RLS: leitura de chamados respeita a empresa do solicitante.
--    Técnico continua vendo tudo; solicitante, só os próprios chamados E da
--    própria empresa (chamado antigo sem empresa continua visível ao dono).
-- ---------------------------------------------------------------------------
drop policy if exists "chamados_leitura" on public.chamados;
create policy "chamados_leitura" on public.chamados
  for select to authenticated
  using (
    public.eh_tecnico()
    or (
      solicitante_id = auth.uid()
      and (empresa_id is null or empresa_id = public.minha_empresa())
    )
  );

-- Criação: solicitante só cria chamado para a própria empresa (ou sem empresa,
-- para não quebrar clientes antigos); técnico cria para qualquer uma.
drop policy if exists "chamados_criacao_solicitante" on public.chamados;
create policy "chamados_criacao_solicitante" on public.chamados
  for insert to authenticated
  with check (
    solicitante_id = auth.uid()
    and (
      public.eh_tecnico()
      or empresa_id is null
      or empresa_id = public.minha_empresa()
    )
  );

-- Empresas: leitura para autenticados; escrita só para técnico.
alter table public.empresas enable row level security;

drop policy if exists "empresas_leitura" on public.empresas;
create policy "empresas_leitura" on public.empresas
  for select to authenticated
  using (true);

drop policy if exists "empresas_escrita_tecnico" on public.empresas;
create policy "empresas_escrita_tecnico" on public.empresas
  for all to authenticated
  using (public.eh_tecnico()) with check (public.eh_tecnico());
