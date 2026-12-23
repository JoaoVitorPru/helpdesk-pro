-- HelpDesk Pro 7.3.0 — SEGURANÇA RODADA 3 (auditoria de 23/12/2026, frente B).
-- ORDEM OBRIGATÓRIA no SQL Editor do Supabase:
--   schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql → v9-seguranca.sql POR ÚLTIMO.
-- A v9 pressupõe a v8 executada (blindagens, auditor somente-leitura, bucket
-- privado). Rodar a v9 antes da v8 deixa furos: a v8 recria policies e
-- triggers por cima dos daqui. Idempotente: pode executar mais de uma vez.
-- Não apaga dados (a única função de expurgo é manual, seção 9).
-- Transacional: BEGIN/COMMIT — falha no meio não deixa migração pela metade.
--
-- PROMOÇÃO CORRETA (papel E cargo, os dois campos — a v9 mantém os dois
-- coerentes por trigger, mas o cargo fino é decisão do admin):
--   update public.perfis
--      set papel = 'tecnico', cargo = 'tecnico'   -- ou admin/tecnico_senior/atendente/auditor
--    where id = '<uuid>';
-- Para rebaixar: set papel = 'solicitante', cargo = 'solicitante'.
-- Para desligar sem apagar: set ativo = false (se a coluna existir) E banir
-- no painel Auth — a v9 faz eh_tecnico() respeitar ativo = false.
--
-- O que corrige (achados da rodada 3, frente B, §11–§20):
--  1) ALTA: papel × cargo dessincronizavam pelo procedimento oficial de
--     promoção (técnico no banco com cargo de solicitante na tela).
--  2) ALTA: atendente N1 era quase admin no banco (empresas, ITIL com
--     auto-aprovação, artigos, auditoria inteira).
--  3) ALTA: auditoria vazava por jsonb o e-mail revogado por coluna.
--  4) MÉDIA: sub-recursos (comentários/histórico/anexos) ignoravam a empresa.
--  5) MÉDIA: ativo = false não desligava técnico; upload/comentário/histórico
--     sem quota; anexo impossível de apagar; técnico gravava quase tudo em
--     INSERT/UPDATE (código, datas, contadores, empresa, nota sem RPC).
--  6) MÉDIA: excluir usuário era impossível sem cirurgia (FKs sem on delete).
--  7) BAIXA: search_path = public em 4 funções legadas; grants implícitos;
--     tetos faltando em v6/v7; artigos legíveis por qualquer conta; anexo de
--     técnico apontando para arquivo alheio; nome reservado no cadastro;
--     prefixo de automação case-sensitive.
--
-- NOTA DE ORDEM (load-bearing): os triggers blindar_* são BEFORE INSERT e
-- rodam ANTES do WITH CHECK das policies — é isso que faz forçar
-- empresa_id/autor_id/código no trigger satisfazer a policy. Não trocar
-- para AFTER.

begin;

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

commit;
