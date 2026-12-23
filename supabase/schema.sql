-- HelpDesk Pro — esquema do Supabase (PostgreSQL)
-- ORDEM OBRIGATÓRIA: schema.sql → v4.sql → v6.sql → v7.sql →
-- v8-seguranca.sql POR ÚLTIMO (a v8 fecha o que as migrações abrem).
-- Execute no SQL Editor do projeto (ou via `supabase db push`). Pensado para rodar uma vez
-- em um projeto novo; os `if not exists` evitam erro ao reexecutar, mas policies/triggers
-- são recriados com `drop ... if exists`.
--
-- SEGURANÇA (auditoria 23/12/2026, ver SECURITY.md e supabase/v8-seguranca.sql):
-- conta nova nasce SEMPRE solicitante — ninguém se promove a técnico no cadastro.
-- Para promover: update public.perfis set papel = 'tecnico' where id = '<uuid>';
-- Leitura é restrita por dono (solicitante só vê os próprios chamados e o que
-- pertence a eles) e o bucket de anexos é privado (URL assinada temporária).
--
-- Os FKs de chamados usam os nomes padrão (chamados_solicitante_id_fkey, chamados_tecnico_id_fkey),
-- referenciados pelo cliente em src/lib/repositorioSupabase.ts.

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.papel_usuario as enum ('tecnico', 'solicitante');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------
create table if not exists public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null,
  papel public.papel_usuario not null default 'solicitante',
  departamento text not null default 'Administrativo',
  criado_em timestamptz not null default now()
);

create sequence if not exists public.chamados_codigo_seq start 1049;

-- Código legível: CH-1049, CH-1050, ...
create or replace function public.gerar_codigo_chamado()
returns text
language sql
volatile
as $$
  select 'CH-' || nextval('public.chamados_codigo_seq')::text;
$$;

create table if not exists public.chamados (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default public.gerar_codigo_chamado(),
  titulo text not null check (char_length(titulo) between 8 and 200),
  descricao text not null check (char_length(descricao) >= 20),
  categoria text not null check (categoria in
    ('Windows','Microsoft 365','Impressora','Rede','Active Directory','Hardware','Segurança','Telefonia','Sistemas','Backup','Outro')),
  prioridade text not null default 'media' check (prioridade in ('baixa','media','alta','critica')),
  status text not null default 'aberto' check (status in ('aberto','em_atendimento','resolvido','fechado')),
  solicitante_id uuid not null references public.perfis (id),
  tecnico_id uuid references public.perfis (id),
  departamento text not null default 'Administrativo',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  resolvido_em timestamptz,
  reaberturas integer not null default 0 check (reaberturas >= 0),
  resolucoes integer not null default 0 check (resolucoes >= 0),
  satisfacao integer check (satisfacao between 1 and 5)
);

create table if not exists public.comentarios (
  id uuid primary key default gen_random_uuid(),
  chamado_id uuid not null references public.chamados (id) on delete cascade,
  autor_id uuid not null references public.perfis (id),
  texto text not null check (char_length(texto) > 0),
  criado_em timestamptz not null default now()
);

create table if not exists public.historico (
  id uuid primary key default gen_random_uuid(),
  chamado_id uuid not null references public.chamados (id) on delete cascade,
  descricao text not null,
  criado_em timestamptz not null default now()
);

create table if not exists public.artigos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  categoria text not null,
  conteudo text not null,
  palavras_chave text[] not null default '{}',
  criado_em timestamptz not null default now()
);

-- Anexos de imagem: do chamado (comentario_id nulo) ou de um comentário.
create table if not exists public.anexos (
  id uuid primary key default gen_random_uuid(),
  chamado_id uuid not null references public.chamados (id) on delete cascade,
  comentario_id uuid references public.comentarios (id) on delete cascade,
  nome text not null,
  url text not null,
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Compatibilidade: se as tabelas já existiam de uma versão anterior do
-- esquema, o `create table if not exists` acima não as altera. Os comandos
-- abaixo adicionam as colunas que o cliente usa e relaxam colunas legadas
-- que o cliente não preenche. Idempotente: pode rodar de novo sem erro.
-- ---------------------------------------------------------------------------
alter table public.chamados
  add column if not exists codigo text,
  add column if not exists reaberturas integer not null default 0,
  add column if not exists resolucoes integer not null default 0,
  add column if not exists satisfacao integer;
alter table public.historico
  add column if not exists descricao text;
alter table public.anexos
  add column if not exists comentario_id uuid references public.comentarios (id) on delete cascade,
  add column if not exists url text;
alter table public.artigos
  add column if not exists palavras_chave text[] not null default '{}';

-- Preenche o código legível de chamados antigos que só tinham `numero`.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'chamados' and column_name = 'numero') then
    update public.chamados set codigo = 'CH-' || numero::text where codigo is null;
  end if;
  update public.chamados
     set codigo = public.gerar_codigo_chamado()
   where codigo is null;
end $$;
alter table public.chamados
  alter column codigo set default public.gerar_codigo_chamado();
create unique index if not exists idx_chamados_codigo on public.chamados (codigo);

-- Histórico antigo guardava o texto em `acao`; copia para `descricao`.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'historico' and column_name = 'acao') then
    update public.historico set descricao = acao where descricao is null;
    alter table public.historico alter column acao drop not null;
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'historico' and column_name = 'autor_id') then
    alter table public.historico alter column autor_id drop not null;
  end if;
end $$;
update public.historico set descricao = '' where descricao is null;
alter table public.historico alter column descricao set not null;

-- Anexos antigos guardavam o caminho em `caminho`; copia para `url` e
-- relaxa as colunas legadas que o cliente não preenche.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'anexos' and column_name = 'caminho') then
    update public.anexos set url = caminho where url is null;
    alter table public.anexos alter column caminho drop not null;
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'anexos' and column_name = 'tipo') then
    alter table public.anexos alter column tipo drop not null;
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'anexos' and column_name = 'tamanho') then
    alter table public.anexos alter column tamanho drop not null;
  end if;
end $$;
update public.anexos set url = '' where url is null;
alter table public.anexos alter column url set not null;

-- Perfis antigos tinham `email`/`ativo`; o trigger atual não os preenche.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'perfis' and column_name = 'email') then
    alter table public.perfis alter column email drop not null;
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'perfis' and column_name = 'ativo') then
    alter table public.perfis alter column ativo set default true;
    alter table public.perfis alter column ativo drop not null;
  end if;
end $$;

-- Constraints de domínio de uma versão anterior podem barrar os valores que
-- o cliente usa (ex.: status 'em_atendimento'). Recria com os valores atuais.
alter table public.chamados drop constraint if exists chamados_status_check;
alter table public.chamados add constraint chamados_status_check
  check (status in ('aberto','em_atendimento','resolvido','fechado'));
alter table public.chamados drop constraint if exists chamados_prioridade_check;
alter table public.chamados add constraint chamados_prioridade_check
  check (prioridade in ('baixa','media','alta','critica'));
alter table public.chamados drop constraint if exists chamados_categoria_check;
alter table public.chamados add constraint chamados_categoria_check
  check (categoria in
    ('Windows','Microsoft 365','Impressora','Rede','Active Directory','Hardware','Segurança','Telefonia','Sistemas','Backup','Outro'));
alter table public.chamados drop constraint if exists chamados_satisfacao_check;
alter table public.chamados add constraint chamados_satisfacao_check
  check (satisfacao is null or satisfacao between 1 and 5);

create index if not exists idx_chamados_status on public.chamados (status);
create index if not exists idx_chamados_solicitante on public.chamados (solicitante_id);
create index if not exists idx_chamados_tecnico on public.chamados (tecnico_id);
create index if not exists idx_comentarios_chamado on public.comentarios (chamado_id);
create index if not exists idx_historico_chamado on public.historico (chamado_id);
create index if not exists idx_anexos_chamado on public.anexos (chamado_id);

-- ---------------------------------------------------------------------------
-- Funções e triggers
-- ---------------------------------------------------------------------------

-- Cria o perfil automaticamente quando um usuário é criado no Auth.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfis (id, nome, papel, departamento)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'nome'), ''), split_part(new.email, '@', 1)),
    'solicitante'::public.papel_usuario,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'departamento'), ''), 'Administrativo')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- O usuário logado é técnico? (security definer evita recursão nas policies de perfis)
create or replace function public.eh_tecnico()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.perfis where id = auth.uid() and papel = 'tecnico'
  );
$$;

-- O usuário logado é o solicitante do chamado?
create or replace function public.eh_solicitante_do_chamado(p_chamado uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.chamados where id = p_chamado and solicitante_id = auth.uid()
  );
$$;

-- Novo comentário atualiza a data do chamado (solicitantes não têm permissão de UPDATE).
create or replace function public.tocar_chamado()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.chamados set atualizado_em = now() where id = new.chamado_id;
  return new;
end;
$$;

drop trigger if exists comentario_atualiza_chamado on public.comentarios;
create trigger comentario_atualiza_chamado
  after insert on public.comentarios
  for each row execute function public.tocar_chamado();

-- O solicitante avalia o atendimento (1 a 5) depois de resolvido/fechado — uma única vez.
create or replace function public.avaliar_chamado(p_chamado uuid, p_nota integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if p_nota is null or p_nota < 1 or p_nota > 5 then
    raise exception 'A nota deve ser de 1 a 5.';
  end if;
  select status into v_status
    from public.chamados
   where id = p_chamado and solicitante_id = auth.uid() and satisfacao is null
   for update;
  if v_status is null then
    raise exception 'Chamado não encontrado, já avaliado ou você não é o solicitante.';
  end if;
  if v_status not in ('resolvido', 'fechado') then
    raise exception 'Só é possível avaliar chamados resolvidos ou fechados.';
  end if;
  update public.chamados
     set satisfacao = p_nota, atualizado_em = now()
   where id = p_chamado;
  insert into public.historico (chamado_id, descricao)
  values (p_chamado, 'Atendimento avaliado pelo solicitante: ' || p_nota || ' de 5');
end;
$$;

revoke all on function public.avaliar_chamado(uuid, integer) from public, anon;
grant execute on function public.avaliar_chamado(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.perfis      enable row level security;
alter table public.chamados    enable row level security;
alter table public.comentarios enable row level security;
alter table public.historico   enable row level security;
alter table public.artigos     enable row level security;
alter table public.anexos      enable row level security;

-- perfis: solicitante lê o próprio e os de técnicos; técnico lê todos.
drop policy if exists "perfis_leitura" on public.perfis;
create policy "perfis_leitura" on public.perfis
  for select to authenticated
  using (id = auth.uid() or papel = 'tecnico' or public.eh_tecnico());

-- chamados
drop policy if exists "chamados_leitura" on public.chamados;
create policy "chamados_leitura" on public.chamados
  for select to authenticated
  using (public.eh_tecnico() or solicitante_id = auth.uid());

drop policy if exists "chamados_criacao_solicitante" on public.chamados;
create policy "chamados_criacao_solicitante" on public.chamados
  for insert to authenticated
  with check (solicitante_id = auth.uid());

drop policy if exists "chamados_atualizacao_tecnico" on public.chamados;
create policy "chamados_atualizacao_tecnico" on public.chamados
  for update to authenticated
  using (public.eh_tecnico()) with check (public.eh_tecnico());

-- comentarios
drop policy if exists "comentarios_leitura" on public.comentarios;
create policy "comentarios_leitura" on public.comentarios
  for select to authenticated
  using (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id));

drop policy if exists "comentarios_criacao" on public.comentarios;
create policy "comentarios_criacao" on public.comentarios
  for insert to authenticated
  with check (
    autor_id = auth.uid()
    and (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id))
  );

-- Comentário não se edita pela API (auditoria 23/12/2026).
drop policy if exists "comentarios_edicao_autor" on public.comentarios;

-- historico: leitura geral; registro por técnico ou pelo solicitante do chamado
drop policy if exists "historico_leitura" on public.historico;
create policy "historico_leitura" on public.historico
  for select to authenticated
  using (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id));

drop policy if exists "historico_criacao" on public.historico;
create policy "historico_criacao" on public.historico
  for insert to authenticated
  with check (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id));

-- anexos
drop policy if exists "anexos_leitura" on public.anexos;
create policy "anexos_leitura" on public.anexos
  for select to authenticated
  using (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id));

drop policy if exists "anexos_criacao" on public.anexos;
create policy "anexos_criacao" on public.anexos
  for insert to authenticated
  with check (
    (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id))
    and (comentario_id is null or exists (
      select 1 from public.comentarios cm
       where cm.id = comentario_id and cm.chamado_id = anexos.chamado_id))
    and (public.eh_tecnico() or url like auth.uid()::text || '/%')
  );

-- artigos: todos leem; só técnico escreve
drop policy if exists "artigos_leitura" on public.artigos;
create policy "artigos_leitura" on public.artigos
  for select to authenticated using (true);

drop policy if exists "artigos_escrita_tecnico" on public.artigos;
create policy "artigos_escrita_tecnico" on public.artigos
  for all to authenticated
  using (public.eh_tecnico()) with check (public.eh_tecnico());

-- ---------------------------------------------------------------------------
-- Realtime (postgres_changes) em chamados e comentarios
-- ---------------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.chamados;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.comentarios;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Storage: bucket PRIVADO 'anexos'; leitura autenticada via URL assinada
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anexos', 'anexos', false, 5242880, array['image/png','image/jpeg','image/gif','image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Leitura só do dono da pasta, técnico ou solicitante do chamado do anexo
-- (policy só por bucket permitia listar/baixar anexos de todo mundo).
drop policy if exists "anexos_storage_leitura" on storage.objects;
create policy "anexos_storage_leitura" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'anexos' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.eh_tecnico()
      or exists (
        select 1 from public.anexos a
          join public.chamados c on c.id = a.chamado_id
         where a.url = storage.objects.name
           and c.solicitante_id = auth.uid()
      )
    )
  );
-- Triggers de blindagem INSERT/UPDATE, histórico com autor, tetos de texto
-- e privilégios: ver seção 5 de supabase/v8-seguranca.sql (rode depois).

drop policy if exists "anexos_storage_upload" on storage.objects;
create policy "anexos_storage_upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'anexos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Funções auxiliares sem execução para anon/public.
revoke all on function public.eh_tecnico() from public, anon;
grant execute on function public.eh_tecnico() to authenticated;
revoke all on function public.eh_solicitante_do_chamado(uuid) from public, anon;
grant execute on function public.eh_solicitante_do_chamado(uuid) to authenticated;

-- ===========================================================================
-- 6) Consolidação das 10 varreduras (v7.1.0, 23/12/2026) — ORDEM OBRIGATÓRIA:
--    schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql POR ÚLTIMO.
--    Esta seção é idempotente e detecta colunas/tabelas das migrações
--    opcionais; ela também está espelhada no fim do schema.sql para uma
--    instalação nova já nascer fechada, mas a v8 continua obrigatória por
--    último (é ela que fecha o que v4/v6/v7 abrem).
-- ===========================================================================

-- 6a) Quem é auditor (cargo da v7; sem a coluna, ninguém é).
create or replace function public.eh_auditor()
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'perfis' and column_name = 'cargo') then
    return exists (select 1 from public.perfis where id = auth.uid() and cargo = 'auditor');
  end if;
  return false;
end $$;
revoke all on function public.eh_auditor() from public, anon;
grant execute on function public.eh_auditor() to authenticated;

-- Cargo padrão seguro: conta nova é solicitante também no cargo fino.
do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'perfis' and column_name = 'cargo') then
    execute 'alter table public.perfis alter column cargo set default ''solicitante''';
    execute $u$update public.perfis set cargo = 'solicitante'
                where papel = 'solicitante' and cargo = 'tecnico'$u$;
  end if;
end $$;

-- 6b) Cadastro: nome/departamento truncados, e-mail nulo tratado, cargo
--     definido pelo servidor (nunca pelo cadastro).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, nome, papel, departamento)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'nome'), ''),
                  nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'Usuário'), 120),
    'solicitante'::public.papel_usuario,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'departamento'), ''), 'Administrativo'), 80)
  )
  on conflict (id) do nothing;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'perfis' and column_name = 'cargo') then
    execute 'update public.perfis set cargo = ''solicitante'' where id = $1' using new.id;
  end if;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 6c) Funções auxiliares com search_path vazio e nomes qualificados.
create or replace function public.eh_tecnico()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis where id = auth.uid() and papel = 'tecnico');
$$;
create or replace function public.eh_solicitante_do_chamado(p_chamado uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chamados where id = p_chamado and solicitante_id = auth.uid());
$$;
revoke all on function public.eh_tecnico() from public, anon;
grant execute on function public.eh_tecnico() to authenticated;
revoke all on function public.eh_solicitante_do_chamado(uuid) from public, anon;
grant execute on function public.eh_solicitante_do_chamado(uuid) to authenticated;

-- Código do chamado só pelo servidor: sem EXECUTE para cliente e sem
-- default na coluna (o trigger de blindagem preenche). Queimar a sequência
-- ou escolher código pela API deixa de ser possível.
create or replace function public.gerar_codigo_chamado()
returns text language sql volatile security definer set search_path = '' as $$
  select 'CH-' || nextval('public.chamados_codigo_seq')::text;
$$;
revoke all on function public.gerar_codigo_chamado() from public, anon, authenticated;
revoke all on sequence public.chamados_codigo_seq from public, anon, authenticated;
alter table public.chamados alter column codigo drop default;

-- 6d) INSERT de chamado blindado por completo (inclui colunas da v4) +
--     quota mínima por usuário/dia para solicitante.
create or replace function public.blindar_chamado_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_hoje integer;
begin
  if auth.uid() is not null and not public.eh_tecnico() then
    select count(*) into v_hoje from public.chamados
     where solicitante_id = auth.uid() and criado_em > now() - interval '1 day';
    if v_hoje >= 50 then
      raise exception 'Limite de 50 chamados por dia atingido. Fale com a equipe de suporte.';
    end if;
    new.status := 'aberto';
    new.tecnico_id := null;
    new.satisfacao := null;
    new.resolvido_em := null;
    new.reaberturas := 0;
    new.resolucoes := 0;
    new.criado_em := now();
    new.atualizado_em := now();
    new.codigo := public.gerar_codigo_chamado();
    -- Departamento vem do perfil, não do corpo da requisição.
    select left(coalesce(nullif(trim(departamento), ''), 'Administrativo'), 80)
      into new.departamento from public.perfis where id = auth.uid();
    -- Colunas da v4 (via json: não quebra sem a v4). Origem 'email' é só da
    -- equipe; e-mail do remetente e triagem não são forjáveis; SLA fica na
    -- faixa; campos do catálogo têm teto de tamanho.
    if exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'chamados' and column_name = 'origem') then
      new := jsonb_populate_record(new, jsonb_build_object(
        'origem', case when (to_jsonb(new) ->> 'origem') = 'catalogo' then 'catalogo' else 'portal' end,
        'email_remetente', null,
        'triagem', null,
        'sla_horas', case when (to_jsonb(new) ->> 'sla_horas') is null then null
                          else least(greatest((to_jsonb(new) ->> 'sla_horas')::numeric, 1), 720) end,
        'ativo_id', left(to_jsonb(new) ->> 'ativo_id', 120),
        'servico_id', left(to_jsonb(new) ->> 'servico_id', 120),
        'servico_nome', left(to_jsonb(new) ->> 'servico_nome', 200),
        'campos_servico', case when pg_column_size(new) > 20000 then '[]'::jsonb
                               else coalesce(to_jsonb(new) -> 'campos_servico', '[]'::jsonb) end
      ));
    end if;
    if exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'chamados' and column_name = 'empresa_id') then
      new := jsonb_populate_record(new, jsonb_build_object(
        'empresa_id', (select empresa_id from public.perfis where id = auth.uid())
      ));
    end if;
  elsif new.codigo is null then
    new.codigo := public.gerar_codigo_chamado();
  end if;
  return new;
end $$;
revoke all on function public.blindar_chamado_insert() from public, anon, authenticated;
drop trigger if exists blindar_chamado_insert on public.chamados;
create trigger blindar_chamado_insert before insert on public.chamados
  for each row execute function public.blindar_chamado_insert();

create or replace function public.blindar_chamado_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.solicitante_id := old.solicitante_id;
  new.codigo := old.codigo;
  new.criado_em := old.criado_em;
  if new.satisfacao is distinct from old.satisfacao
     and not (old.satisfacao is null and auth.uid() = old.solicitante_id) then
    new.satisfacao := old.satisfacao;
  end if;
  return new;
end $$;
revoke all on function public.blindar_chamado_update() from public, anon, authenticated;
drop trigger if exists blindar_chamado_update on public.chamados;
create trigger blindar_chamado_update before update on public.chamados
  for each row execute function public.blindar_chamado_update();

alter table public.historico add column if not exists autor_id uuid references public.perfis (id);

-- 6e) Histórico: autor/data do servidor e prefixo "Automação" só de
--     técnico/sistema (solicitante não forja linha de automação).
create or replace function public.blindar_historico_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.autor_id := auth.uid();
    new.criado_em := now();
    -- Prefixos de sistema e marcador de regra só de técnico/automação:
    -- solicitante não forja aviso, escalonamento nem idempotência.
    if not public.eh_tecnico() and (
      new.descricao like 'Automação%' or
      new.descricao like 'Aviso da automação%' or
      new.descricao like 'Escalonamento automático%' or
      new.descricao like '%[regra:%'
    ) then
      new.descricao := 'Solicitante: ' || new.descricao;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.blindar_historico_insert() from public, anon, authenticated;
drop trigger if exists blindar_historico_insert on public.historico;
create trigger blindar_historico_insert before insert on public.historico
  for each row execute function public.blindar_historico_insert();

-- 6f) Comentário: autor é quem está logado; solicitante não finge canal
--     e-mail nem comentário automático. Guarda auth.uid(): seed/service
--     role sem sessão não é reescrito.
create or replace function public.blindar_comentario_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.autor_id := auth.uid();
    new.criado_em := now();
    if not public.eh_tecnico()
       and exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'comentarios' and column_name = 'canal') then
      new := jsonb_populate_record(new, jsonb_build_object('canal', 'portal', 'automatico', false));
    end if;
  end if;
  return new;
end $$;
revoke all on function public.blindar_comentario_insert() from public, anon, authenticated;
drop trigger if exists blindar_comentario_insert on public.comentarios;
create trigger blindar_comentario_insert before insert on public.comentarios
  for each row execute function public.blindar_comentario_insert();

-- 6g) Policies de escrita: auditor não escreve em nada (INSERT incluído),
--     anexo só em comentário próprio, DELETE de ninguém pela API (a matriz
--     do app não apaga linha; policies "for all" viram insert/update).
do $$ begin
  drop policy if exists "chamados_criacao_solicitante" on public.chamados;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'chamados' and column_name = 'empresa_id') then
    execute $p$create policy "chamados_criacao_solicitante" on public.chamados
      for insert to authenticated
      with check (solicitante_id = auth.uid() and not public.eh_auditor()
        and (public.eh_tecnico() or empresa_id is null or empresa_id = public.minha_empresa()))$p$;
  else
    execute $p$create policy "chamados_criacao_solicitante" on public.chamados
      for insert to authenticated
      with check (solicitante_id = auth.uid() and not public.eh_auditor())$p$;
  end if;
end $$;

drop policy if exists "comentarios_criacao" on public.comentarios;
create policy "comentarios_criacao" on public.comentarios
  for insert to authenticated
  with check (autor_id = auth.uid() and not public.eh_auditor()
    and (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id)));

drop policy if exists "historico_criacao" on public.historico;
create policy "historico_criacao" on public.historico
  for insert to authenticated
  with check (not public.eh_auditor()
    and (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id)));

drop policy if exists "anexos_criacao" on public.anexos;
create policy "anexos_criacao" on public.anexos
  for insert to authenticated
  with check (
    not public.eh_auditor()
    and (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id))
    and (comentario_id is null or exists (
      select 1 from public.comentarios cm
       where cm.id = comentario_id and cm.chamado_id = anexos.chamado_id
         and (public.eh_tecnico() or cm.autor_id = auth.uid())))
    and (public.eh_tecnico() or url like auth.uid()::text || '/%')
  );

drop policy if exists "artigos_escrita_tecnico" on public.artigos;
drop policy if exists "artigos_insercao_tecnico" on public.artigos;
create policy "artigos_insercao_tecnico" on public.artigos
  for insert to authenticated
  with check (public.eh_tecnico() and not public.eh_auditor());
drop policy if exists "artigos_atualizacao_tecnico" on public.artigos;
create policy "artigos_atualizacao_tecnico" on public.artigos
  for update to authenticated
  using (public.eh_tecnico() and not public.eh_auditor())
  with check (public.eh_tecnico() and not public.eh_auditor());

do $$ begin
  if to_regclass('public.empresas') is not null then
    execute 'drop policy if exists "empresas_escrita_tecnico" on public.empresas';
    execute 'drop policy if exists "empresas_insercao_tecnico" on public.empresas';
    execute $p$create policy "empresas_insercao_tecnico" on public.empresas
      for insert to authenticated
      with check (public.eh_tecnico() and not public.eh_auditor())$p$;
    execute 'drop policy if exists "empresas_atualizacao_tecnico" on public.empresas';
    execute $p$create policy "empresas_atualizacao_tecnico" on public.empresas
      for update to authenticated
      using (public.eh_tecnico() and not public.eh_auditor())
      with check (public.eh_tecnico() and not public.eh_auditor())$p$;
  end if;
  -- ITIL/plantão (v7): escrita sem DELETE; plantão continua admin/sênior.
  if to_regclass('public.problemas') is not null then
    execute 'drop policy if exists problemas_tecnico_escreve on public.problemas';
    execute 'drop policy if exists problemas_tecnico_insere on public.problemas';
    execute $p$create policy problemas_tecnico_insere on public.problemas
      for insert to authenticated
      with check (public.eh_tecnico() and not public.eh_auditor())$p$;
    execute 'drop policy if exists problemas_tecnico_atualiza on public.problemas';
    execute $p$create policy problemas_tecnico_atualiza on public.problemas
      for update to authenticated
      using (public.eh_tecnico() and not public.eh_auditor())
      with check (public.eh_tecnico() and not public.eh_auditor())$p$;
  end if;
  if to_regclass('public.mudancas') is not null then
    execute 'drop policy if exists mudancas_tecnico_escreve on public.mudancas';
    execute 'drop policy if exists mudancas_tecnico_insere on public.mudancas';
    execute $p$create policy mudancas_tecnico_insere on public.mudancas
      for insert to authenticated
      with check (public.eh_tecnico() and not public.eh_auditor())$p$;
    execute 'drop policy if exists mudancas_tecnico_atualiza on public.mudancas';
    execute $p$create policy mudancas_tecnico_atualiza on public.mudancas
      for update to authenticated
      using (public.eh_tecnico() and not public.eh_auditor())
      with check (public.eh_tecnico() and not public.eh_auditor())$p$;
  end if;
  if to_regclass('public.plantoes') is not null then
    execute 'drop policy if exists plantoes_tecnico_escreve on public.plantoes';
    execute 'drop policy if exists plantoes_tecnico_insere on public.plantoes';
    execute $p$create policy plantoes_tecnico_insere on public.plantoes
      for insert to authenticated
      with check (public.eh_tecnico() and public.meu_cargo() in ('admin', 'tecnico_senior'))$p$;
    execute 'drop policy if exists plantoes_tecnico_atualiza on public.plantoes';
    execute $p$create policy plantoes_tecnico_atualiza on public.plantoes
      for update to authenticated
      using (public.eh_tecnico() and public.meu_cargo() in ('admin', 'tecnico_senior'))
      with check (public.eh_tecnico() and public.meu_cargo() in ('admin', 'tecnico_senior'))$p$;
  end if;
end $$;

drop policy if exists "anexos_storage_upload" on storage.objects;
create policy "anexos_storage_upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'anexos' and not public.eh_auditor()
    and (storage.foldername(name))[1] = auth.uid()::text);

-- 6h) Tetos de texto restantes.
do $$ begin
  alter table public.artigos add constraint artigos_titulo_teto check (char_length(titulo) <= 300);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.artigos add constraint artigos_conteudo_teto check (char_length(conteudo) <= 50000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.anexos add constraint anexos_nome_teto check (char_length(nome) <= 300);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.anexos add constraint anexos_url_teto check (char_length(url) <= 1000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.perfis add constraint perfis_departamento_teto check (char_length(departamento) <= 80);
exception when duplicate_object then null; end $$;
do $$ begin
  if to_regclass('public.empresas') is not null then
    execute 'alter table public.empresas add constraint empresas_nome_teto check (char_length(nome) <= 200)';
  end if;
exception when duplicate_object then null; end $$;
do $$ begin
  if to_regclass('public.problemas') is not null then
    execute 'alter table public.problemas add constraint problemas_texto_teto check (char_length(titulo) <= 300 and char_length(descricao) <= 20000 and char_length(causa_raiz) <= 20000 and char_length(solucao_contorno) <= 20000 and char_length(solucao_definitiva) <= 20000)';
  end if;
exception when duplicate_object then null; end $$;
do $$ begin
  if to_regclass('public.mudancas') is not null then
    execute 'alter table public.mudancas add constraint mudancas_texto_teto check (char_length(titulo) <= 300 and char_length(descricao) <= 20000 and char_length(plano_retorno) <= 20000 and char_length(resultado) <= 5000)';
  end if;
exception when duplicate_object then null; end $$;

-- 6i) Auditoria (v4) cobre também perfis/artigos/empresas/ITIL/anexos/
--     histórico. registro_id tolera id de texto (empresas/ITIL).
do $$ begin
  if to_regclass('public.auditoria') is not null then
    execute $f$
      create or replace function public.registrar_auditoria()
      returns trigger language plpgsql security definer set search_path = '' as $fn$
      declare
        v_id uuid;
      begin
        begin
          v_id := (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end ->> 'id')::uuid;
        exception when invalid_text_representation then
          v_id := null;
        end;
        insert into public.auditoria (ator_id, tabela, operacao, registro_id, antes, depois)
        values (
          auth.uid(), tg_table_name, tg_op, v_id,
          case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
        );
        return coalesce(new, old);
      end $fn$;
    $f$;
    execute 'revoke all on function public.registrar_auditoria() from public, anon, authenticated';
    execute 'drop trigger if exists auditoria_perfis on public.perfis';
    execute 'create trigger auditoria_perfis after insert or update or delete on public.perfis for each row execute function public.registrar_auditoria()';
    execute 'drop trigger if exists auditoria_artigos on public.artigos';
    execute 'create trigger auditoria_artigos after insert or update or delete on public.artigos for each row execute function public.registrar_auditoria()';
    execute 'drop trigger if exists auditoria_anexos on public.anexos';
    execute 'create trigger auditoria_anexos after insert or delete on public.anexos for each row execute function public.registrar_auditoria()';
    execute 'drop trigger if exists auditoria_historico on public.historico';
    execute 'create trigger auditoria_historico after insert or delete on public.historico for each row execute function public.registrar_auditoria()';
    if to_regclass('public.empresas') is not null then
      execute 'drop trigger if exists auditoria_empresas on public.empresas';
      execute 'create trigger auditoria_empresas after insert or update or delete on public.empresas for each row execute function public.registrar_auditoria()';
    end if;
    if to_regclass('public.problemas') is not null then
      execute 'drop trigger if exists auditoria_problemas on public.problemas';
      execute 'create trigger auditoria_problemas after insert or update or delete on public.problemas for each row execute function public.registrar_auditoria()';
    end if;
    if to_regclass('public.mudancas') is not null then
      execute 'drop trigger if exists auditoria_mudancas on public.mudancas';
      execute 'create trigger auditoria_mudancas after insert or update or delete on public.mudancas for each row execute function public.registrar_auditoria()';
    end if;
    if to_regclass('public.plantoes') is not null then
      execute 'drop trigger if exists auditoria_plantoes on public.plantoes';
      execute 'create trigger auditoria_plantoes after insert or update or delete on public.plantoes for each row execute function public.registrar_auditoria()';
    end if;
  end if;
end $$;

-- 6j) Colunas legadas de perfis: e-mail/ativo fora do alcance do cliente
--     (o e-mail vive no Auth; ativo é decisão do admin no SQL Editor).
do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'perfis' and column_name = 'email') then
    execute 'revoke select (email), update (email) on public.perfis from anon, authenticated';
  end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'perfis' and column_name = 'ativo') then
    execute 'revoke update (ativo) on public.perfis from anon, authenticated';
  end if;
end $$;

-- 6k) Privilégios e padrões para objetos futuros.
revoke all on all tables in schema public from anon;
revoke delete, truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke delete, truncate, references, trigger on tables from authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

-- CONFERÊNCIA final (compare e apague policy legada que não estiver aqui):
--   select tablename, policyname, cmd, roles from pg_policies
--    where schemaname in ('public','storage') order by 1,2;
