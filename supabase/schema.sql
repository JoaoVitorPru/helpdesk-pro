-- HelpDesk Pro — esquema do Supabase (PostgreSQL)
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
