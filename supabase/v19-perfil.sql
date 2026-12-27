-- HelpDesk Pro 8.14.0 — PERFIL da conta: nome de exibição e foto.
-- ORDEM: ... v17 (constraints) → v18-auditoria-onda3.sql → v19-perfil.sql
-- POR ÚLTIMO. Idempotente e transacional: pode executar mais de uma vez.
--
-- O que nasce aqui:
--   1. public.perfis.avatar_caminho — caminho da foto no Storage
--      ('<uid>/avatar.jpg'), com constraint que impede apontar para a
--      pasta de outra pessoa.
--   2. Bucket PRIVADO 'avatares' (1 MB, só image/jpeg — o app recorta em
--      quadrado e converte antes de enviar). Leitura só autenticada, via
--      URL assinada temporária: foto de perfil é dado de exibição para
--      quem está logado (comentários, listas, chamados), nunca pública.
--   3. Escrita no bucket só na própria pasta e só no nome fixo
--      '<uid>/avatar.jpg' (insert/update/delete): ninguém altera nem
--      apaga a foto de outro usuário, nem usa o bucket como depósito.
--   4. Edição do próprio perfil: grant por COLUNA (só nome e
--      avatar_caminho) + policy de UPDATE só na própria linha e com a
--      conta ativa. Papel, cargo, empresa, e-mail e ativo continuam fora
--      do alcance do cliente (v8/v9/v15/v18 seguem valendo).
--
-- Sem este arquivo, a tela "Meu perfil" abre e e-mail/senha/tema
-- funcionam; salvar nome/foto avisa que falta executar a v19.
-- Reexecutar arquivo antigo depois deste reabre furos (policy permissiva
-- soma por OR; a v9 revoga os grants de perfis): o último executado deve
-- ser sempre o mais novo.

begin;

-- ---------------------------------------------------------------------------
-- 1) Coluna da foto + coerência do caminho com o dono da linha
-- ---------------------------------------------------------------------------
alter table public.perfis
  add column if not exists avatar_caminho text;

do $$ begin
  alter table public.perfis
    add constraint perfis_avatar_caminho_dono
    check (
      avatar_caminho is null
      or avatar_caminho = id::text || '/avatar.jpg'
    ) not valid;
exception when duplicate_object then null; end $$;

-- Nome de exibição: o teto de 120 já existe (v8); aqui entra o piso.
-- NOT VALID: linha antiga fora do padrão não trava a migração nem é
-- alterada; linha nova/alterada já obedece.
do $$ begin
  alter table public.perfis
    add constraint perfis_nome_minimo
    check (char_length(btrim(nome)) >= 2) not valid;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 2) Bucket privado das fotos (leitura autenticada via URL assinada)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatares', 'avatares', false, 1048576, array['image/jpeg'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Leitura: qualquer conta logada assina a URL (a foto aparece para a
-- equipe nos comentários/listas). Anônimo não lê nada.
drop policy if exists "avatares_leitura" on storage.objects;
create policy "avatares_leitura" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatares');

-- Escrita: só o dono, só '<uid>/avatar.jpg', só com a conta ativa.
-- conta_ativa() existe desde a v15; sem ela, a policy não nasce e o
-- arquivo inteiro falha — execute a cadeia na ordem (docs/backend.md).
drop policy if exists "avatares_envio" on storage.objects;
create policy "avatares_envio" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatares'
    and name = auth.uid()::text || '/avatar.jpg'
    and public.conta_ativa()
  );

drop policy if exists "avatares_troca" on storage.objects;
create policy "avatares_troca" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatares'
    and name = auth.uid()::text || '/avatar.jpg'
  )
  with check (
    bucket_id = 'avatares'
    and name = auth.uid()::text || '/avatar.jpg'
    and public.conta_ativa()
  );

drop policy if exists "avatares_exclusao" on storage.objects;
create policy "avatares_exclusao" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatares'
    and name = auth.uid()::text || '/avatar.jpg'
  );

-- ---------------------------------------------------------------------------
-- 3) Editar o próprio perfil: grant por coluna + policy da própria linha
-- ---------------------------------------------------------------------------
-- SELECT da coluna nova (a lista da v9 não a conhecia; e-mail/ativo
-- continuam fora). UPDATE só em nome/avatar_caminho: mesmo com a policy,
-- papel/cargo/empresa/ativo/e-mail não têm grant e a API recusa.
grant select (avatar_caminho) on public.perfis to authenticated;
grant update (nome, avatar_caminho) on public.perfis to authenticated;
revoke update (nome, avatar_caminho) on public.perfis from anon;

drop policy if exists "perfis_edicao_propria" on public.perfis;
create policy "perfis_edicao_propria" on public.perfis
  for update to authenticated
  using (id = auth.uid() and public.conta_ativa())
  with check (id = auth.uid());

commit;

-- Conferência rápida (opcional, no SQL Editor):
--   select id, public, file_size_limit, allowed_mime_types
--     from storage.buckets where id = 'avatares';
--   select policyname, cmd from pg_policies
--     where schemaname = 'storage' and policyname like 'avatares%'
--     order by 1;
--   select policyname, cmd from pg_policies
--     where schemaname = 'public' and tablename = 'perfis' order by 1;
