-- HelpDesk Pro 7.0.1 — ENDURECIMENTO DE SEGURANÇA (auditoria de 23/12/2026).
-- Rode no SQL Editor do Supabase DEPOIS de schema.sql (v4/v6/v7 opcionais,
-- em qualquer ordem em relação a este arquivo — ele detecta a coluna
-- empresa_id da v6 e mantém o isolamento entre empresas).
-- Idempotente: pode executar mais de uma vez. Não apaga dados.
--
-- O que corrige (achados da auditoria, ver SECURITY.md):
--  1) CRÍTICO: qualquer pessoa podia criar conta escolhendo papel
--     "tecnico" e passar a ler/alterar TODOS os chamados. Agora conta nova
--     nasce SEMPRE solicitante; técnico só por promoção manual do admin:
--       update public.perfis set papel = 'tecnico' where id = '<uuid>';
--  2) CRÍTICO: policies de leitura de chamados/comentarios/historico/anexos
--     eram `using (true)` — qualquer conta logada lia tudo pela API, mesmo
--     a interface escondendo. Agora: técnico lê tudo; solicitante só os
--     próprios chamados e o que pertence a eles.
--  3) ALTO: bucket de anexos era público (quem tivesse a URL via a imagem,
--     sem login). Agora é privado; o app usa URL assinada temporária.
--  4) MÉDIO: autor podia editar o próprio comentário via API (inclusive
--     mover para outro chamado). A interface nunca editou comentário;
--     a policy de UPDATE foi removida.
--  5) MÉDIO: perfis de todo mundo eram legíveis por qualquer conta.
--     Agora solicitante lê o próprio perfil e os de técnicos (nomes que
--     aparecem nos chamados dele); técnico lê todos.

-- ---------------------------------------------------------------------------
-- 1) Conta nova nasce solicitante — papel NÃO vem do cadastro
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 2) Leitura restrita por dono (mantém multi-empresa se a v6 já rodou)
-- ---------------------------------------------------------------------------
do $$ begin
  drop policy if exists "chamados_leitura" on public.chamados;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'chamados'
               and column_name = 'empresa_id') then
    execute $p$
      create policy "chamados_leitura" on public.chamados
        for select to authenticated
        using (
          public.eh_tecnico()
          or (
            solicitante_id = auth.uid()
            and (empresa_id is null or empresa_id = public.minha_empresa())
          )
        )
    $p$;
  else
    execute $p$
      create policy "chamados_leitura" on public.chamados
        for select to authenticated
        using (public.eh_tecnico() or solicitante_id = auth.uid())
    $p$;
  end if;
end $$;

drop policy if exists "comentarios_leitura" on public.comentarios;
create policy "comentarios_leitura" on public.comentarios
  for select to authenticated
  using (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id));

drop policy if exists "historico_leitura" on public.historico;
create policy "historico_leitura" on public.historico
  for select to authenticated
  using (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id));

drop policy if exists "anexos_leitura" on public.anexos;
create policy "anexos_leitura" on public.anexos
  for select to authenticated
  using (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id));

-- Comentário não se edita pela API (a interface nunca ofereceu edição).
drop policy if exists "comentarios_edicao_autor" on public.comentarios;

-- Perfis: próprio + técnicos (para o solicitante) ou todos (para técnico).
drop policy if exists "perfis_leitura" on public.perfis;
create policy "perfis_leitura" on public.perfis
  for select to authenticated
  using (id = auth.uid() or papel = 'tecnico' or public.eh_tecnico());

-- Artigos: leitura só para autenticados (a central pública usa a base
-- embutida no app, não esta tabela).
drop policy if exists "artigos_leitura" on public.artigos;
create policy "artigos_leitura" on public.artigos
  for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- 3) Bucket de anexos privado + leitura só autenticada (URL assinada)
--    Caminhos novos usam UUID aleatório; a policy de leitura exige login.
--    Resíduo conhecido: qualquer conta logada que conheça o caminho exato
--    consegue assinar a URL — por isso o caminho é imprevisível.
-- ---------------------------------------------------------------------------
update storage.buckets set public = false where id = 'anexos';

drop policy if exists "anexos_storage_leitura" on storage.objects;
create policy "anexos_storage_leitura" on storage.objects
  for select to authenticated
  using (bucket_id = 'anexos');

-- Upload continua só na própria pasta (auth.uid()).
drop policy if exists "anexos_storage_upload" on storage.objects;
create policy "anexos_storage_upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'anexos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- 4) Funções auxiliares: sem execução para anon/public
-- ---------------------------------------------------------------------------
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'meu_cargo') then
    execute 'revoke all on function public.meu_cargo() from public, anon';
    execute 'grant execute on function public.meu_cargo() to authenticated';
  end if;
end $$;
revoke all on function public.eh_tecnico() from public, anon;
grant execute on function public.eh_tecnico() to authenticated;
revoke all on function public.eh_solicitante_do_chamado(uuid) from public, anon;
grant execute on function public.eh_solicitante_do_chamado(uuid) to authenticated;

-- ===========================================================================
-- 5) Segunda varredura (23/12/2026, skills de segurança) — INSERT/UPDATE e
--    Storage. A primeira versão desta v8 olhava quase só SELECT e cadastro;
--    os furos abaixo são do mesmo padrão (API direta contornando a tela).
-- ===========================================================================

-- 5a) Storage: a policy antiga (bucket_id='anexos' p/ autenticado) permitia
--     LISTAR as pastas de todo mundo e baixar qualquer anexo — o UUID do
--     caminho não protegia nada se o caminho era enumerável. Agora: dono da
--     pasta, técnico, ou solicitante do chamado ao qual o anexo pertence.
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
-- Anexos antigos podem guardar URL pública completa em vez do caminho:
-- normaliza para o join acima funcionar (e para o app assinar direto).
update public.anexos
   set url = regexp_replace(url, '^.*/storage/v1/object/(public|sign)/anexos/', '')
 where url like '%/storage/v1/object/%/anexos/%';

-- 5b) INSERT de chamado blindado: solicitante não cria chamado já resolvido,
--     com nota 5, técnico atribuído, código escolhido ou datas forjadas.
create or replace function public.blindar_chamado_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.eh_tecnico() then
    new.status := 'aberto';
    new.tecnico_id := null;
    new.satisfacao := null;
    new.resolvido_em := null;
    new.reaberturas := 0;
    new.resolucoes := 0;
    new.criado_em := now();
    new.atualizado_em := now();
    new.codigo := public.gerar_codigo_chamado();
  end if;
  return new;
end $$;
drop trigger if exists blindar_chamado_insert on public.chamados;
create trigger blindar_chamado_insert before insert on public.chamados
  for each row execute function public.blindar_chamado_insert();

-- 5c) UPDATE blindado: ninguém reescreve solicitante/código/criação, e nota
--     de satisfação só entra pela RPC avaliar_chamado (dono, uma vez).
create or replace function public.blindar_chamado_update()
returns trigger language plpgsql security definer set search_path = public as $$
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
drop trigger if exists blindar_chamado_update on public.chamados;
create trigger blindar_chamado_update before update on public.chamados
  for each row execute function public.blindar_chamado_update();

-- 5d) Anexo amarrado ao chamado/comentário certos e à pasta do autor
--     (sem URL externa = pixel de rastreio, sem injetar em comentário alheio).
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

-- 5e) Histórico com autor e data do servidor (linha forjada fica atribuível).
alter table public.historico add column if not exists autor_id uuid references public.perfis(id);
create or replace function public.blindar_historico_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.autor_id := auth.uid();
  new.criado_em := now();
  return new;
end $$;
drop trigger if exists blindar_historico_insert on public.historico;
create trigger blindar_historico_insert before insert on public.historico
  for each row execute function public.blindar_historico_insert();

-- 5f) Comentário de solicitante não finge canal automático nem data passada.
create or replace function public.blindar_comentario_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.criado_em := now();
  if not public.eh_tecnico() then
    if exists (select 1 from information_schema.columns
                where table_schema='public' and table_name='comentarios' and column_name='canal') then
      -- colunas da v4 acessadas via json para não quebrar sem a v4
      new := jsonb_populate_record(new, jsonb_build_object('canal','portal','automatico',false));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists blindar_comentario_insert on public.comentarios;
create trigger blindar_comentario_insert before insert on public.comentarios
  for each row execute function public.blindar_comentario_insert();

-- 5g) Tetos de texto (conta aberta sem teto = enchimento de banco).
do $$ begin
  alter table public.comentarios add constraint comentarios_texto_teto check (char_length(texto) <= 20000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.historico add constraint historico_descricao_teto check (char_length(descricao) <= 2000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.chamados add constraint chamados_descricao_teto check (char_length(descricao) <= 20000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.perfis add constraint perfis_nome_teto check (char_length(nome) <= 120);
exception when duplicate_object then null; end $$;

-- 5h) Empresas (v6): solicitante só vê a própria; técnico vê todas.
do $$ begin
  if to_regclass('public.empresas') is not null then
    execute 'drop policy if exists "empresas_leitura" on public.empresas';
    execute $p$create policy "empresas_leitura" on public.empresas
      for select to authenticated
      using (public.eh_tecnico() or id = public.minha_empresa())$p$;
  end if;
end $$;

-- 5i) Cargo auditor (v7) não escreve pela API nas tabelas-núcleo.
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
              where n.nspname='public' and p.proname='meu_cargo') then
    execute 'drop policy if exists "chamados_atualizacao_tecnico" on public.chamados';
    execute $p$create policy "chamados_atualizacao_tecnico" on public.chamados
      for update to authenticated
      using (public.eh_tecnico() and coalesce(public.meu_cargo(),'tecnico') <> 'auditor')
      with check (public.eh_tecnico() and coalesce(public.meu_cargo(),'tecnico') <> 'auditor')$p$;
    execute 'drop policy if exists "artigos_escrita_tecnico" on public.artigos';
    execute $p$create policy "artigos_escrita_tecnico" on public.artigos
      for all to authenticated
      using (public.eh_tecnico() and coalesce(public.meu_cargo(),'tecnico') <> 'auditor')
      with check (public.eh_tecnico() and coalesce(public.meu_cargo(),'tecnico') <> 'auditor')$p$;
    -- solicitante existente não nasce "tecnico" de cargo (armadilha da v7)
    execute $p$update public.perfis set cargo = 'solicitante'
                 where papel = 'solicitante' and cargo = 'tecnico'$p$;
  end if;
end $$;

-- 5j) Privilégios: anon sem nada nas tabelas; authenticated sem TRUNCATE etc.
--     (RLS continua sendo a barreira de linha; isto tira o resto.)
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.tocar_chamado() from public, anon, authenticated;
revoke all on function public.blindar_chamado_insert() from public, anon, authenticated;
revoke all on function public.blindar_chamado_update() from public, anon, authenticated;
revoke all on function public.blindar_historico_insert() from public, anon, authenticated;
revoke all on function public.blindar_comentario_insert() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
              where n.nspname='public' and p.proname='registrar_auditoria') then
    execute 'revoke all on function public.registrar_auditoria() from public, anon, authenticated';
  end if;
end $$;

-- 5k) Pressupostos recriados: trigger de cadastro, bucket com limites, RLS.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anexos', 'anexos', false, 5242880, array['image/png','image/jpeg','image/gif','image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
alter table public.perfis      enable row level security;
alter table public.chamados    enable row level security;
alter table public.comentarios enable row level security;
alter table public.historico   enable row level security;
alter table public.artigos     enable row level security;
alter table public.anexos      enable row level security;

-- CONFERÊNCIA depois de rodar (policy legada com outro nome sobrevive e
-- soma permissões — compare com o esperado e apague o que não estiver aqui):
--   select tablename, policyname, cmd, roles from pg_policies
--    where schemaname in ('public','storage') order by 1,2;
