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
