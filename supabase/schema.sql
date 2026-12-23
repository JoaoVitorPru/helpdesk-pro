-- HelpDesk Pro — esquema do Supabase (PostgreSQL)
-- ORDEM OBRIGATÓRIA: schema.sql → v4.sql → v6.sql → v7.sql →
-- v8-seguranca.sql → v9-seguranca.sql POR ÚLTIMO (v8/v9 fecham o que as
-- migrações abrem; as seções 6 e 7 abaixo espelham v8 e v9 para uma
-- instalação nova já nascer fechada, mas rode v8 e v9 por último mesmo
-- assim — são elas que fecham o que v4/v6/v7 criam depois deste arquivo).
-- Execute no SQL Editor do projeto (ou via `supabase db push`). Pensado para rodar uma vez
-- em um projeto novo; os `if not exists` evitam erro ao reexecutar, mas policies/triggers
-- são recriados com `drop ... if exists`.
--
-- SEGURANÇA (auditoria 23/12/2026, ver SECURITY.md e supabase/v8-seguranca.sql):
-- conta nova nasce SEMPRE solicitante — ninguém se promove a técnico no cadastro.
-- Para promover (papel E cargo): update public.perfis
--   set papel = 'tecnico', cargo = 'tecnico' where id = '<uuid>';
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
--    schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql → v9-seguranca.sql.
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


-- ===========================================================================
-- 7) Segurança rodada 3 (v7.3.0, 23/12/2026) — espelho de
--    supabase/v9-seguranca.sql. ORDEM OBRIGATÓRIA:
--    schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql →
--    v9-seguranca.sql POR ÚLTIMO. Esta seção é idempotente e detecta
--    colunas/tabelas das migrações opcionais; ela está espelhada aqui para
--    uma instalação nova já nascer fechada, mas a v9 continua obrigatória
--    por último (é ela que fecha o que v4/v6/v7 abrem depois do schema).
--    Promoção correta: papel E cargo (ver cabeçalho deste arquivo).
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1) Cargo garantido + coerência papel ⇄ cargo + eh_tecnico respeitando ativo
-- ---------------------------------------------------------------------------
-- Se a v7 não rodou, a coluna cargo nasce aqui (padrão seguro: solicitante;
-- o saneamento abaixo corrige quem já é técnico pelo papel).
alter table public.perfis
  add column if not exists cargo text not null default 'solicitante';
do $$ begin
  alter table public.perfis add constraint perfis_cargo_check
    check (cargo in ('admin', 'tecnico_senior', 'tecnico', 'atendente', 'solicitante', 'auditor'));
exception when duplicate_object then null; end $$;
alter table public.perfis alter column cargo set default 'solicitante';

-- Saneamento dos perfis já dessincronizados (antes do trigger, explícito).
update public.perfis set cargo = 'solicitante'
 where papel = 'solicitante' and cargo <> 'solicitante';
update public.perfis set cargo = 'tecnico'
 where papel = 'tecnico'
   and cargo not in ('admin', 'tecnico_senior', 'tecnico', 'atendente', 'auditor');

create or replace function public.coerencia_papel_cargo()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.papel = 'solicitante' then
    new.cargo := 'solicitante';
  elsif new.cargo is null
     or new.cargo not in ('admin', 'tecnico_senior', 'tecnico', 'atendente', 'auditor') then
    -- Promoção só pelo papel (procedimento antigo) não deixa cargo órfão:
    -- vira técnico comum; cargo fino maior é decisão explícita do admin.
    new.cargo := 'tecnico';
  end if;
  return new;
end $$;
revoke all on function public.coerencia_papel_cargo() from public, anon, authenticated;
drop trigger if exists coerencia_papel_cargo on public.perfis;
create trigger coerencia_papel_cargo before insert or update on public.perfis
  for each row execute function public.coerencia_papel_cargo();

-- eh_tecnico/eh_auditor respeitam ativo = false quando a coluna legada
-- existe. A variante é escolhida na migração (sem consultar o catálogo a
-- cada linha); se a coluna ativo for criada depois, rode a v9 de novo.
do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'perfis' and column_name = 'ativo') then
    execute $f$
      create or replace function public.eh_tecnico()
      returns boolean language sql stable security definer set search_path = '' as $fn$
        select exists (select 1 from public.perfis
                        where id = auth.uid() and papel = 'tecnico'
                          and coalesce(ativo, true));
      $fn$;
      create or replace function public.eh_auditor()
      returns boolean language sql stable security definer set search_path = '' as $fn$
        select exists (select 1 from public.perfis
                        where id = auth.uid() and cargo = 'auditor'
                          and coalesce(ativo, true));
      $fn$;
    $f$;
  else
    execute $f$
      create or replace function public.eh_tecnico()
      returns boolean language sql stable security definer set search_path = '' as $fn$
        select exists (select 1 from public.perfis
                        where id = auth.uid() and papel = 'tecnico');
      $fn$;
      create or replace function public.eh_auditor()
      returns boolean language sql stable security definer set search_path = '' as $fn$
        select exists (select 1 from public.perfis
                        where id = auth.uid() and cargo = 'auditor');
      $fn$;
    $f$;
  end if;
end $$;
revoke all on function public.eh_tecnico() from public, anon;
grant execute on function public.eh_tecnico() to authenticated;
revoke all on function public.eh_auditor() from public, anon;
grant execute on function public.eh_auditor() to authenticated;

-- Cadastro: nome reservado não vira identidade ("Equipe de Suporte" etc.).
-- O nome informado é prefixado, não recusado — cadastro nunca quebra por isso.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_nome text;
begin
  v_nome := left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'nome'), ''),
                          nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'Usuário'), 120);
  if lower(regexp_replace(v_nome, '\s+', ' ', 'g')) in (
       'equipe de suporte', 'suporte', 'suporte ti', 'admin', 'administrador',
       'administração', 'administracao', 'sistema', 'helpdesk', 'help desk',
       'ti', 'tecnico', 'técnico', 'auditor', 'auditoria') then
    v_nome := left('Usuário ' || v_nome, 120);
  end if;
  insert into public.perfis (id, nome, papel, departamento, cargo)
  values (
    new.id,
    v_nome,
    'solicitante'::public.papel_usuario,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'departamento'), ''), 'Administrativo'), 80),
    'solicitante'
  )
  on conflict (id) do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 2) Funções legadas com search_path = '' e nomes qualificados
-- ---------------------------------------------------------------------------
create or replace function public.tocar_chamado()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.chamados set atualizado_em = now() where id = new.chamado_id;
  return new;
end $$;
revoke all on function public.tocar_chamado() from public, anon, authenticated;

create or replace function public.avaliar_chamado(p_chamado uuid, p_nota integer)
returns void language plpgsql security definer set search_path = '' as $$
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
end $$;
revoke all on function public.avaliar_chamado(uuid, integer) from public, anon;
grant execute on function public.avaliar_chamado(uuid, integer) to authenticated;

create or replace function public.meu_cargo()
returns text language sql stable security definer set search_path = '' as $$
  select cargo from public.perfis where id = auth.uid();
$$;
revoke all on function public.meu_cargo() from public, anon;
grant execute on function public.meu_cargo() to authenticated;

-- minha_empresa só existe com a v6 (empresas/empresa_id); sem ela, devolve
-- null para as policies daqui funcionarem do mesmo jeito.
do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'perfis' and column_name = 'empresa_id') then
    execute $f$
      create or replace function public.minha_empresa()
      returns text language sql stable security definer set search_path = '' as $fn$
        select empresa_id from public.perfis where id = auth.uid();
      $fn$;
    $f$;
  else
    execute $f$
      create or replace function public.minha_empresa()
      returns text language sql stable security definer set search_path = '' as $fn$
        select null::text;
      $fn$;
    $f$;
  end if;
end $$;
revoke all on function public.minha_empresa() from public, anon;
grant execute on function public.minha_empresa() to authenticated;

-- ---------------------------------------------------------------------------
-- 3) pode_ver_chamado: técnico OU dono com empresa coerente (sub-recursos)
-- ---------------------------------------------------------------------------
-- Chamado sem empresa continua visível ao dono (comportamento atual);
-- solicitante com empresa definida não vê chamado de outra empresa — nem o
-- conteúdo dele (comentários/histórico/anexos), que era o vazamento.
do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'chamados' and column_name = 'empresa_id') then
    execute $f$
      create or replace function public.pode_ver_chamado(p_chamado uuid)
      returns boolean language sql stable security definer set search_path = '' as $fn$
        select public.eh_tecnico() or exists (
          select 1 from public.chamados c
           where c.id = p_chamado
             and c.solicitante_id = auth.uid()
             and (c.empresa_id is null or c.empresa_id = public.minha_empresa())
        );
      $fn$;
    $f$;
  else
    execute $f$
      create or replace function public.pode_ver_chamado(p_chamado uuid)
      returns boolean language sql stable security definer set search_path = '' as $fn$
        select public.eh_tecnico() or exists (
          select 1 from public.chamados c
           where c.id = p_chamado and c.solicitante_id = auth.uid()
        );
      $fn$;
    $f$;
  end if;
end $$;
revoke all on function public.pode_ver_chamado(uuid) from public, anon;
grant execute on function public.pode_ver_chamado(uuid) to authenticated;

drop policy if exists "comentarios_leitura" on public.comentarios;
create policy "comentarios_leitura" on public.comentarios
  for select to authenticated using (public.pode_ver_chamado(chamado_id));
drop policy if exists "historico_leitura" on public.historico;
create policy "historico_leitura" on public.historico
  for select to authenticated using (public.pode_ver_chamado(chamado_id));
drop policy if exists "anexos_leitura" on public.anexos;
create policy "anexos_leitura" on public.anexos
  for select to authenticated using (public.pode_ver_chamado(chamado_id));

drop policy if exists "comentarios_criacao" on public.comentarios;
create policy "comentarios_criacao" on public.comentarios
  for insert to authenticated
  with check (autor_id = auth.uid() and not public.eh_auditor()
    and public.pode_ver_chamado(chamado_id));
drop policy if exists "historico_criacao" on public.historico;
create policy "historico_criacao" on public.historico
  for insert to authenticated
  with check (not public.eh_auditor() and public.pode_ver_chamado(chamado_id));

-- Anexo: caminho sempre uid/arquivo sem '..' e sem subpasta. Técnico só
-- anexa arquivo da própria pasta ou já vinculado a chamado que ele atende
-- (não aponta anexo alheio para liberar leitura ao solicitante).
drop policy if exists "anexos_criacao" on public.anexos;
create policy "anexos_criacao" on public.anexos
  for insert to authenticated
  with check (
    not public.eh_auditor()
    and public.pode_ver_chamado(chamado_id)
    and url ~ '^[0-9a-fA-F-]{36}/[^/]+$'
    and url not like '%..%'
    and (comentario_id is null or exists (
      select 1 from public.comentarios cm
       where cm.id = comentario_id and cm.chamado_id = anexos.chamado_id
         and (public.eh_tecnico() or cm.autor_id = auth.uid())))
    and (
      url like auth.uid()::text || '/%'
      or (public.eh_tecnico() and exists (
        select 1 from public.anexos a2
          join public.chamados c2 on c2.id = a2.chamado_id
         where a2.url = anexos.url
           and (c2.tecnico_id = auth.uid() or c2.solicitante_id = auth.uid())))
    )
  );

-- DELETE de anexo: dono do chamado ou técnico não-auditor (print enviado
-- por engano sai pela API). UPDATE continua sem policy (negado).
drop policy if exists "anexos_exclusao" on public.anexos;
create policy "anexos_exclusao" on public.anexos
  for delete to authenticated
  using (not public.eh_auditor() and public.pode_ver_chamado(chamado_id));
grant delete on public.anexos to authenticated;

drop policy if exists "anexos_storage_exclusao" on storage.objects;
create policy "anexos_storage_exclusao" on storage.objects
  for delete to authenticated
  using (bucket_id = 'anexos' and not public.eh_auditor()
    and ((storage.foldername(name))[1] = auth.uid()::text or public.eh_tecnico()));

-- Upload: pasta própria, sem '..', sem subpasta (path traversal preventivo).
drop policy if exists "anexos_storage_upload" on storage.objects;
create policy "anexos_storage_upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'anexos' and not public.eh_auditor()
    and (storage.foldername(name))[1] = auth.uid()::text
    and name not like '%..%'
    and array_length(storage.foldername(name), 1) = 1);

-- ---------------------------------------------------------------------------
-- 4) Policies por cargo (matriz de src/lib/permissoes.ts no banco)
-- ---------------------------------------------------------------------------
-- empresas.gerenciar = admin/sênior; itil.gerenciar = admin/sênior (leitura
-- de técnico continua); artigos = admin/sênior/técnico; auditoria.ver =
-- admin/sênior/auditor. Atendente N1 volta a ser N1 também pela API.
do $$ begin
  if to_regclass('public.empresas') is not null then
    execute 'drop policy if exists "empresas_insercao_tecnico" on public.empresas';
    execute $p$create policy "empresas_insercao_tecnico" on public.empresas
      for insert to authenticated
      with check (public.meu_cargo() in ('admin', 'tecnico_senior'))$p$;
    execute 'drop policy if exists "empresas_atualizacao_tecnico" on public.empresas';
    execute $p$create policy "empresas_atualizacao_tecnico" on public.empresas
      for update to authenticated
      using (public.meu_cargo() in ('admin', 'tecnico_senior'))
      with check (public.meu_cargo() in ('admin', 'tecnico_senior'))$p$;
  end if;
  if to_regclass('public.problemas') is not null then
    execute 'drop policy if exists problemas_tecnico_insere on public.problemas';
    execute $p$create policy problemas_tecnico_insere on public.problemas
      for insert to authenticated
      with check (public.meu_cargo() in ('admin', 'tecnico_senior'))$p$;
    execute 'drop policy if exists problemas_tecnico_atualiza on public.problemas';
    execute $p$create policy problemas_tecnico_atualiza on public.problemas
      for update to authenticated
      using (public.meu_cargo() in ('admin', 'tecnico_senior'))
      with check (public.meu_cargo() in ('admin', 'tecnico_senior'))$p$;
  end if;
  if to_regclass('public.mudancas') is not null then
    execute 'drop policy if exists mudancas_tecnico_insere on public.mudancas';
    execute $p$create policy mudancas_tecnico_insere on public.mudancas
      for insert to authenticated
      with check (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'))$p$;
    execute 'drop policy if exists mudancas_tecnico_atualiza on public.mudancas';
    execute $p$create policy mudancas_tecnico_atualiza on public.mudancas
      for update to authenticated
      using (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'))
      with check (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'))$p$;
  end if;
end $$;

-- Mudança ITIL: aprovar/recusar é decisão de admin/sênior, carimbada pelo
-- servidor (aprovada_por = nome de quem decidiu, aprovada_em = agora).
-- Ninguém aprova a própria mudança pela API.
do $$ begin
  if to_regclass('public.mudancas') is not null then
    execute $f$
      create or replace function public.blindar_mudanca_update()
      returns trigger language plpgsql security definer set search_path = '' as $fn$
      begin
        if auth.uid() is not null
           and new.status in ('aprovada', 'recusada')
           and old.status is distinct from new.status then
          if public.meu_cargo() not in ('admin', 'tecnico_senior') then
            raise exception 'Só administrador ou técnico sênior aprova ou recusa mudança.';
          end if;
          select nome into new.aprovada_por from public.perfis where id = auth.uid();
          new.aprovada_em := now();
        end if;
        new.atualizado_em := now();
        return new;
      end $fn$;
    $f$;
    execute 'revoke all on function public.blindar_mudanca_update() from public, anon, authenticated';
    execute 'drop trigger if exists blindar_mudanca_update on public.mudancas';
    execute 'create trigger blindar_mudanca_update before update on public.mudancas for each row execute function public.blindar_mudanca_update()';
  end if;
end $$;

-- Artigos: público por padrão (central de ajuda); artigo interno marca
-- publico = false e só técnico lê. Escrita sem atendente/auditor.
alter table public.artigos add column if not exists publico boolean not null default true;
drop policy if exists "artigos_leitura" on public.artigos;
create policy "artigos_leitura" on public.artigos
  for select to authenticated using (publico or public.eh_tecnico());
drop policy if exists "artigos_escrita_tecnico" on public.artigos;
drop policy if exists "artigos_insercao_tecnico" on public.artigos;
create policy "artigos_insercao_tecnico" on public.artigos
  for insert to authenticated
  with check (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'));
drop policy if exists "artigos_atualizacao_tecnico" on public.artigos;
create policy "artigos_atualizacao_tecnico" on public.artigos
  for update to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'))
  with check (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'));

-- ---------------------------------------------------------------------------
-- 5) Blindagem do técnico em chamados (INSERT e UPDATE)
-- ---------------------------------------------------------------------------
-- Código/datas/contadores/resolvido_em sempre do servidor, para todo mundo
-- com sessão. Empresa só admin muda em UPDATE. tecnico_id precisa ser
-- perfil técnico. Nota só do solicitante, uma vez, resolvido/fechado
-- (mesma regra da RPC — UPDATE direto não fura mais).
create or replace function public.blindar_chamado_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_hoje integer;
  v_tecnico boolean := public.eh_tecnico();
begin
  if auth.uid() is null then
    -- Seed/service_role/SQL Editor: só garante o código.
    if new.codigo is null then
      new.codigo := public.gerar_codigo_chamado();
    end if;
    return new;
  end if;

  new.codigo := public.gerar_codigo_chamado();
  new.criado_em := now();
  new.atualizado_em := now();
  new.satisfacao := null;
  new.reaberturas := 0;

  if not v_tecnico then
    select count(*) into v_hoje from public.chamados
     where solicitante_id = auth.uid() and criado_em > now() - interval '1 day';
    if v_hoje >= 50 then
      raise exception 'Limite de 50 chamados por dia atingido. Fale com a equipe de suporte.';
    end if;
    new.status := 'aberto';
    new.tecnico_id := null;
    new.resolvido_em := null;
    new.resolucoes := 0;
    select left(coalesce(nullif(trim(departamento), ''), 'Administrativo'), 80)
      into new.departamento from public.perfis where id = auth.uid();
  else
    -- Técnico pode abrir já em atendimento/resolvido (registro retroativo de
    -- atendimento feito), mas os carimbos são do servidor.
    if new.status in ('resolvido', 'fechado') then
      new.resolvido_em := now();
      new.resolucoes := 1;
    else
      new.resolvido_em := null;
      new.resolucoes := 0;
    end if;
    if new.tecnico_id is not null and not exists (
         select 1 from public.perfis where id = new.tecnico_id and papel = 'tecnico') then
      new.tecnico_id := null;
    end if;
  end if;

  -- Colunas da v4 (via json: não quebra sem a v4).
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'chamados' and column_name = 'origem') then
    new := jsonb_populate_record(new, jsonb_build_object(
      'origem', case
                  when (to_jsonb(new) ->> 'origem') = 'catalogo' then 'catalogo'
                  when v_tecnico and (to_jsonb(new) ->> 'origem') = 'email' then 'email'
                  else 'portal' end,
      'email_remetente', case when v_tecnico then left(to_jsonb(new) ->> 'email_remetente', 254) end,
      'triagem', case when v_tecnico then to_jsonb(new) -> 'triagem' end,
      'sla_horas', case when (to_jsonb(new) ->> 'sla_horas') is null then null
                        else least(greatest((to_jsonb(new) ->> 'sla_horas')::numeric, 1), 720) end,
      'ativo_id', left(to_jsonb(new) ->> 'ativo_id', 120),
      'servico_id', left(to_jsonb(new) ->> 'servico_id', 120),
      'servico_nome', left(to_jsonb(new) ->> 'servico_nome', 200),
      'campos_servico', case when pg_column_size(new) > 20000 then '[]'::jsonb
                             else coalesce(to_jsonb(new) -> 'campos_servico', '[]'::jsonb) end
    ));
  end if;
  if not v_tecnico and exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'chamados' and column_name = 'empresa_id') then
    new := jsonb_populate_record(new, jsonb_build_object(
      'empresa_id', (select empresa_id from public.perfis where id = auth.uid())
    ));
  end if;
  return new;
end $$;
revoke all on function public.blindar_chamado_insert() from public, anon, authenticated;
drop trigger if exists blindar_chamado_insert on public.chamados;
create trigger blindar_chamado_insert before insert on public.chamados
  for each row execute function public.blindar_chamado_insert();

create or replace function public.blindar_chamado_update()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_empresa_old text;
  v_empresa_new text;
begin
  new.solicitante_id := old.solicitante_id;
  new.codigo := old.codigo;
  new.criado_em := old.criado_em;

  if auth.uid() is null then
    return new; -- SQL Editor/service_role: correção manual continua possível.
  end if;

  new.atualizado_em := now();

  -- Contadores e resolvido_em derivam da transição, não do corpo enviado
  -- (o app manda os valores sempre; iguais aos daqui no fluxo legítimo).
  new.reaberturas := old.reaberturas
    + case when old.status in ('resolvido', 'fechado')
            and new.status in ('aberto', 'em_atendimento') then 1 else 0 end;
  new.resolucoes := old.resolucoes
    + case when old.status in ('aberto', 'em_atendimento')
            and new.status in ('resolvido', 'fechado') then 1 else 0 end;
  if new.status in ('resolvido', 'fechado') and old.status in ('aberto', 'em_atendimento') then
    new.resolvido_em := now();
  elsif new.status in ('aberto', 'em_atendimento') then
    new.resolvido_em := null;
  else
    new.resolvido_em := old.resolvido_em;
  end if;

  -- Nota: só solicitante, uma vez, com chamado resolvido/fechado.
  if new.satisfacao is distinct from old.satisfacao
     and not (old.satisfacao is null
              and auth.uid() = old.solicitante_id
              and old.status in ('resolvido', 'fechado')) then
    new.satisfacao := old.satisfacao;
  end if;

  -- tecnico_id precisa ser perfil técnico (senão mantém o anterior).
  if new.tecnico_id is not null and not exists (
       select 1 from public.perfis where id = new.tecnico_id and papel = 'tecnico') then
    new.tecnico_id := old.tecnico_id;
  end if;

  -- Empresa só admin altera (mover chamado entre empresas é decisão de
  -- gestão; valor inalterado enviado pelo app passa sem efeito).
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'chamados' and column_name = 'empresa_id') then
    v_empresa_old := to_jsonb(old) ->> 'empresa_id';
    v_empresa_new := to_jsonb(new) ->> 'empresa_id';
    if v_empresa_new is distinct from v_empresa_old
       and coalesce(public.meu_cargo(), '') <> 'admin' then
      new := jsonb_populate_record(new, jsonb_build_object('empresa_id', v_empresa_old));
    end if;
  end if;
  return new;
end $$;
revoke all on function public.blindar_chamado_update() from public, anon, authenticated;
drop trigger if exists blindar_chamado_update on public.chamados;
create trigger blindar_chamado_update before update on public.chamados
  for each row execute function public.blindar_chamado_update();

-- Histórico: prefixo de automação barrado também com caixa/espaço diferente
-- (comparação normalizada), quota na seção 6.
create or replace function public.blindar_historico_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_desc text;
begin
  if auth.uid() is not null then
    new.autor_id := auth.uid();
    new.criado_em := now();
    if not public.eh_tecnico() then
      v_desc := lower(ltrim(new.descricao));
      if v_desc like 'automação%' or v_desc like 'automacao%'
         or v_desc like 'aviso da automação%' or v_desc like 'aviso da automacao%'
         or v_desc like 'escalonamento automático%' or v_desc like 'escalonamento automatico%'
         or v_desc like '%[regra:%' then
        new.descricao := 'Solicitante: ' || new.descricao;
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.blindar_historico_insert() from public, anon, authenticated;
drop trigger if exists blindar_historico_insert on public.historico;
create trigger blindar_historico_insert before insert on public.historico
  for each row execute function public.blindar_historico_insert();

-- ---------------------------------------------------------------------------
-- 6) Quotas por usuário/dia: comentários, histórico e uploads
-- ---------------------------------------------------------------------------
-- Mesmo padrão dos 50 chamados/dia. Tetos folgados para uso legítimo
-- (técnico em dia cheio comenta dezenas de vezes; 200 é teto anti-abuso,
-- não meta). Mensagem começa com "Limite" — o app repassa como está.
create or replace function public.quota_comentario()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and (
       select count(*) from public.comentarios
        where autor_id = auth.uid() and criado_em > now() - interval '1 day') >= 200 then
    raise exception 'Limite de 200 comentários por dia atingido. Fale com a equipe de suporte.';
  end if;
  return new;
end $$;
revoke all on function public.quota_comentario() from public, anon, authenticated;
drop trigger if exists quota_comentario on public.comentarios;
create trigger quota_comentario before insert on public.comentarios
  for each row execute function public.quota_comentario();

create or replace function public.quota_historico()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and (
       select count(*) from public.historico
        where autor_id = auth.uid() and criado_em > now() - interval '1 day') >= 200 then
    raise exception 'Limite de 200 registros de histórico por dia atingido. Fale com a equipe de suporte.';
  end if;
  return new;
end $$;
revoke all on function public.quota_historico() from public, anon, authenticated;
drop trigger if exists quota_historico on public.historico;
create trigger quota_historico before insert on public.historico
  for each row execute function public.quota_historico();

-- Upload desvinculado é o vetor de custo mais barato: 50 arquivos/dia por
-- conta (anexo legítimo é print de chamado, não álbum). Trigger em
-- storage.objects exige privilégio do SQL Editor; se o projeto negar, a
-- migração avisa e segue — confira o aviso e aplique pelo painel/role dono.
do $$ begin
  execute $f$
    create or replace function public.quota_upload_anexo()
    returns trigger language plpgsql security definer set search_path = '' as $fn$
    begin
      if new.bucket_id = 'anexos' and auth.uid() is not null and (
           select count(*) from storage.objects
            where bucket_id = 'anexos' and owner = auth.uid()
              and created_at > now() - interval '1 day') >= 50 then
        raise exception 'Limite de 50 anexos por dia atingido. Fale com a equipe de suporte.';
      end if;
      return new;
    end $fn$;
  $f$;
  execute 'revoke all on function public.quota_upload_anexo() from public, anon, authenticated';
  execute 'drop trigger if exists quota_upload_anexo on storage.objects';
  execute 'create trigger quota_upload_anexo before insert on storage.objects for each row execute function public.quota_upload_anexo()';
exception when insufficient_privilege then
  raise notice 'v9: sem privilégio para trigger em storage.objects — quota de upload NÃO aplicada; crie quota_upload_anexo como dono do schema storage.';
end $$;

-- ---------------------------------------------------------------------------
-- 7) Tetos que faltavam (v6/v7 e arrays) — NOT VALID: vale para linha nova
--    sem falhar a migração por dado antigo; valide depois com
--    alter table ... validate constraint ... quando limpar os antigos.
--    to_regclass(...) em vez de cast ::regclass: tabela que ainda não
--    existe (empresas/problemas/mudancas/plantoes nascem em v6/v7) vira
--    null e o loop pula — o cast lançava 42P01 porque o AND do PostgreSQL
--    não garante curto-circuito (bug real na execução de 23/12/2026).
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('empresas',  'empresas_segmento_cidade_teto',
       'char_length(segmento) <= 200 and char_length(cidade) <= 200'),
      ('problemas', 'problemas_responsavel_array_teto',
       'char_length(responsavel) <= 200 and cardinality(chamados) <= 500'),
      ('mudancas',  'mudancas_responsavel_array_teto',
       'char_length(responsavel) <= 200 and cardinality(vinculos) <= 500 and char_length(coalesce(aprovada_por, '''')) <= 200 and char_length(comentario_aprovacao) <= 5000'),
      ('plantoes',  'plantoes_texto_teto',
       'char_length(tecnico) <= 200 and char_length(equipe_id) <= 200 and char_length(observacao) <= 5000'),
      ('artigos',   'artigos_categoria_palavras_teto',
       'char_length(categoria) <= 100 and cardinality(palavras_chave) <= 50'),
      ('anexos',    'anexos_url_formato',
       'url ~ ''^[0-9a-fA-F-]{36}/[^/]+$'' and url not like ''%..%'''),
      ('chamados',  'chamados_departamento_teto',
       'char_length(departamento) <= 200')
    ) as t(tabela, constraint_nome, regra)
  loop
    if to_regclass('public.' || r.tabela) is not null
       and not exists (select 1 from pg_constraint
                        where conname = r.constraint_nome
                          and conrelid = to_regclass('public.' || r.tabela)) then
      execute format('alter table public.%I add constraint %I check (%s) not valid',
                     r.tabela, r.constraint_nome, r.regra);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 8) on delete / LGPD: apagar usuário sem cirurgia; empresa não some calada
-- ---------------------------------------------------------------------------
-- tecnico/autor viram null (nome denormalizado no app mostra "Usuário
-- removido"). Solicitante NÃO vira null: chamado sem dono perde o sentido —
-- eliminação LGPD do solicitante é ANONIMIZAR o perfil (procedimento no
-- fim do arquivo), não apagar a linha. Empresa referenciada não é apagada
-- (restrict): excluir empresa não devolve visibilidade de chamado isolado.
do $$
declare
  r record;
  v_constraint text;
begin
  for r in
    select * from (values
      ('chamados',    'tecnico_id',  'perfis',   'set null'),
      ('comentarios', 'autor_id',    'perfis',   'set null'),
      ('historico',   'autor_id',    'perfis',   'set null'),
      ('perfis',      'empresa_id',  'empresas', 'restrict'),
      ('chamados',    'empresa_id',  'empresas', 'restrict')
    ) as t(tabela, coluna, referencia, acao)
  loop
    if to_regclass('public.' || r.tabela) is not null
       and to_regclass('public.' || r.referencia) is not null
       and exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = r.tabela
                      and column_name = r.coluna) then
      select con.conname into v_constraint
        from pg_constraint con
       where con.conrelid = to_regclass('public.' || r.tabela)
         and con.contype = 'f'
         and con.confrelid = to_regclass('public.' || r.referencia)
         and (select att.attname from pg_attribute att
               where att.attrelid = con.conrelid and att.attnum = con.conkey[1]) = r.coluna
       limit 1;
      if v_constraint is not null then
        execute format('alter table public.%I drop constraint %I', r.tabela, v_constraint);
      end if;
      execute format(
        'alter table public.%I add constraint %I foreign key (%I) references public.%I (id) on delete %s',
        r.tabela, r.tabela || '_' || r.coluna || '_fkey', r.coluna, r.referencia, r.acao);
    end if;
  end loop;
end $$;
-- Autor apagado vira null: a coluna precisa aceitar null.
alter table public.comentarios alter column autor_id drop not null;

-- ---------------------------------------------------------------------------
-- 9) Auditoria: máscara, leitura restrita, registro_ref, ator e retenção
-- ---------------------------------------------------------------------------
do $$ begin
  if to_regclass('public.auditoria') is not null then
    execute 'alter table public.auditoria add column if not exists registro_ref text';
    execute 'alter table public.auditoria add column if not exists ator_texto text';
    execute $f$
      create or replace function public.registrar_auditoria()
      returns trigger language plpgsql security definer set search_path = '' as $fn$
      declare
        v_antes jsonb;
        v_depois jsonb;
        v_ref text;
        v_id uuid;
      begin
        -- Máscara: e-mail (coluna revogada em perfis) e remetente não entram
        -- na cópia sombra; o resto fica para investigação de quem pode ler.
        v_antes := case when tg_op in ('UPDATE', 'DELETE')
                        then to_jsonb(old) - 'email' - 'email_remetente' end;
        v_depois := case when tg_op in ('INSERT', 'UPDATE')
                         then to_jsonb(new) - 'email' - 'email_remetente' end;
        v_ref := coalesce(v_depois ->> 'id', v_antes ->> 'id');
        begin
          v_id := v_ref::uuid;
        exception when invalid_text_representation then
          v_id := null; -- id textual (empresas/ITIL) fica em registro_ref
        end;
        insert into public.auditoria
          (ator_id, ator_texto, tabela, operacao, registro_id, registro_ref, antes, depois)
        values (
          auth.uid(),
          case when auth.uid() is null then session_user end,
          tg_table_name, tg_op, v_id, v_ref, v_antes, v_depois
        );
        return coalesce(new, old);
      end $fn$;
    $f$;
    execute 'revoke all on function public.registrar_auditoria() from public, anon, authenticated';
    execute 'drop policy if exists "auditoria_leitura_tecnico" on public.auditoria';
    execute $p$create policy "auditoria_leitura_tecnico" on public.auditoria
      for select to authenticated
      using (public.meu_cargo() in ('admin', 'tecnico_senior', 'auditor'))$p$;
    -- Retenção manual (sem cron pago): rode quando quiser, ex. a cada mês:
    --   select public.expurgar_auditoria(365);
    execute $f$
      create or replace function public.expurgar_auditoria(p_dias integer default 365)
      returns bigint language plpgsql security definer set search_path = '' as $fn$
      declare
        v_apagados bigint;
      begin
        if p_dias is null or p_dias < 30 then
          raise exception 'Retenção mínima de 30 dias.';
        end if;
        delete from public.auditoria where em < now() - make_interval(days => p_dias);
        get diagnostics v_apagados = row_count;
        return v_apagados;
      end $fn$;
    $f$;
    execute 'revoke all on function public.expurgar_auditoria(integer) from public, anon, authenticated';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 10) Grants explícitos (self-host não depende do default do Supabase)
-- ---------------------------------------------------------------------------
-- perfis por coluna: e-mail/ativo fora do SELECT do cliente de verdade
-- (grant de tabela inteira reabriria a coluna revogada na v8 §6j).
revoke all on public.perfis from anon, authenticated;
do $$
declare
  v_colunas text := 'id, nome, papel, departamento, criado_em, cargo';
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'perfis' and column_name = 'empresa_id') then
    v_colunas := v_colunas || ', empresa_id';
  end if;
  execute format('grant select (%s) on public.perfis to authenticated', v_colunas);
end $$;

grant select, insert, update on public.chamados to authenticated;
grant select, insert on public.comentarios to authenticated;
grant select, insert on public.historico to authenticated;
grant select, insert, delete on public.anexos to authenticated;
grant select, insert, update on public.artigos to authenticated;
do $$ begin
  if to_regclass('public.empresas') is not null then
    execute 'grant select, insert, update on public.empresas to authenticated';
  end if;
  if to_regclass('public.problemas') is not null then
    execute 'grant select, insert, update on public.problemas to authenticated';
  end if;
  if to_regclass('public.mudancas') is not null then
    execute 'grant select, insert, update on public.mudancas to authenticated';
  end if;
  if to_regclass('public.plantoes') is not null then
    execute 'grant select, insert, update on public.plantoes to authenticated';
  end if;
  if to_regclass('public.auditoria') is not null then
    execute 'grant select on public.auditoria to authenticated';
    execute 'revoke insert, update, delete, truncate on public.auditoria from authenticated';
  end if;
end $$;
revoke all on all tables in schema public from anon;
revoke delete, truncate, references, trigger on all tables in schema public from authenticated;
grant delete on public.anexos to authenticated; -- única exceção (seção 3)

-- CONFERÊNCIA final (compare e apague policy legada que não estiver aqui):
--   select tablename, policyname, cmd, roles from pg_policies
--    where schemaname in ('public','storage') order by 1,2;
-- Objetos órfãos no Storage (sem linha em anexos há mais de 24 h) — confira
-- antes de apagar qualquer coisa; nada é apagado automaticamente:
--   select o.name, o.created_at from storage.objects o
--    where o.bucket_id = 'anexos'
--      and o.created_at < now() - interval '24 hours'
--      and not exists (select 1 from public.anexos a where a.url = o.name);
--
-- ELIMINAÇÃO LGPD de um solicitante (manual, nesta ordem):
--   1) apague os objetos dele no Storage (pasta <uuid>/...) pelo painel;
--   2) delete from public.anexos where chamado_id in
--        (select id from public.chamados where solicitante_id = '<uuid>');
--   3) anonimize o perfil (chamados dele ficam sem identidade):
--        update public.perfis set nome = 'Usuário removido',
--               departamento = '—', ativo = false where id = '<uuid>';
--      (se não houver coluna ativo, omita; cargo/papel o trigger coerencia)
--   4) apague a conta no painel Auth (Authentication → Users). Como
--      perfis.id cascateia de auth.users e chamados.solicitante_id é
--      restrict, apagar a conta com chamados falha de propósito: para
--      apagar de vez, apague antes os chamados dele (cascata limpa
--      comentários/histórico/anexos) e rode select public.expurgar_auditoria(30)
--      ou delete pontual na auditoria pelo registro_ref.
--
-- CHECKLIST MANUAL pós-execução (painel do Supabase, sem custo):
--   [ ] Authentication → Policies: ligar "Secure password change"
--       (troca de senha exige reautenticação recente);
--   [ ] conferir policies legadas com a consulta de conferência acima;
--   [ ] migrar a anon key legada (JWT até 2036) para publishable key
--       quando o painel oferecer; rotacionar o JWT secret invalida
--       todas as sessões — planejar janela;
--   [ ] confirmar que v8 e v9 rodaram nesta ordem no banco real
--       (select proname from pg_proc where proname = 'pode_ver_chamado').
