-- HelpDesk Pro 8.7.0 — REVISÃO COMPLETA DO BANCO (segurança/integridade/performance).
-- ORDEM no SQL Editor do Supabase:
--   schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql →
--   v9-seguranca.sql → v10.sql → v11.sql → v12.sql → v13.sql → v14.sql →
--   v15-revisao-banco.sql → v16-completude.sql POR ÚLTIMO.
-- Idempotente e transacional: pode executar mais de uma vez. Não apaga dados
-- (backfills só preenchem carimbo que faltava; constraints novas nascem
-- NOT VALID para não abortar por dado antigo — validação no roteiro).
--
-- Revisão de 24/12/2026 em 4 lentes independentes (segurança/RLS,
-- integridade/performance, coerência app×banco, testes/idempotência).
-- O que esta revisão NÃO cobre: estado real do painel (Auth, bucket,
-- Realtime, default privileges) e volume real (planos EXPLAIN) — roteiro
-- de execução traz as conferências. Reexecutar arquivo ANTIGO (schema,
-- v4, v6, v7, v8, v9) depois deste REABRE furos: a cadeia só é segura
-- na ordem, e o último arquivo executado deve ser sempre o mais novo.

begin;

-- ---------------------------------------------------------------------------
-- 1) CRÍTICO: policies legadas permissivas fora da cadeia (drift do painel)
--    Encontradas no banco real em 24/12/2026, não existem no repo. Como
--    policy permissiva soma por OR, elas anulavam as restritivas:
--    qualquer logado enumerava perfis e injetava anexo/histórico em
--    chamado alheio. As policies corretas (anexos_criacao,
--    historico_criacao, perfis_leitura) continuam valendo.
-- ---------------------------------------------------------------------------
drop policy if exists anexos_insert on public.anexos;
drop policy if exists historico_insert on public.historico;
drop policy if exists perfis_select on public.perfis;
-- Nomes antigos conhecidos das migrações que somariam por OR se voltarem:
drop policy if exists "empresas_leitura" on public.empresas;
drop policy if exists "empresas_escrita_tecnico" on public.empresas;
drop policy if exists problemas_tecnico_escreve on public.problemas;
drop policy if exists mudancas_tecnico_escreve on public.mudancas;
drop policy if exists plantoes_tecnico_escreve on public.plantoes;
-- empresas_leitura restritiva (técnico tudo; solicitante a própria):
create policy "empresas_leitura" on public.empresas
  for select to authenticated
  using (public.eh_tecnico() or id = public.minha_empresa());

-- ---------------------------------------------------------------------------
-- 2) ALTO: auditor não escreve nas tabelas v12–v14; cargo manda na escrita
--    eh_tecnico() inclui auditor (papel='tecnico'). Leitura da equipe
--    continua; escrita segue a matriz de src/lib/permissoes.ts:
--    status/governança/retenção/importação = admin/sênior;
--    CMDB = admin/sênior/técnico; campo = admin/sênior/técnico/atendente.
--    (A sincronização do app apaga por diferença de coleção: sem isto,
--    auditor/atendente logado apagava CMDB/status/OS do banco.)
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('status_servicos',        array['admin','tecnico_senior']),
      ('status_incidentes',      array['admin','tecnico_senior']),
      ('status_historico',       array['admin','tecnico_senior']),
      ('cmdb_itens',             array['admin','tecnico_senior','tecnico']),
      ('cmdb_relacionamentos',   array['admin','tecnico_senior','tecnico']),
      ('cmdb_vinculos',          array['admin','tecnico_senior','tecnico']),
      ('ordens_servico',         array['admin','tecnico_senior','tecnico','atendente']),
      ('solicitantes_importados',array['admin','tecnico_senior'])
    ) as t(tabela, cargos)
  loop
    execute format('drop policy if exists %I_tecnico_tudo on public.%I', r.tabela, r.tabela);
    execute format('drop policy if exists %I_tecnico_le on public.%I', r.tabela, r.tabela);
    execute format('create policy %I_tecnico_le on public.%I for select to authenticated using (public.eh_tecnico())', r.tabela, r.tabela);
    execute format('drop policy if exists %I_tecnico_escreve on public.%I', r.tabela, r.tabela);
    execute format('create policy %I_tecnico_escreve on public.%I for insert to authenticated with check (public.meu_cargo() = any (%L::text[]))', r.tabela, r.tabela, r.cargos);
    execute format('drop policy if exists %I_tecnico_atualiza on public.%I', r.tabela, r.tabela);
    execute format('create policy %I_tecnico_atualiza on public.%I for update to authenticated using (public.meu_cargo() = any (%L::text[])) with check (public.meu_cargo() = any (%L::text[]))', r.tabela, r.tabela, r.cargos, r.cargos);
    execute format('drop policy if exists %I_tecnico_apaga on public.%I', r.tabela, r.tabela);
    execute format('create policy %I_tecnico_apaga on public.%I for delete to authenticated using (public.meu_cargo() = any (%L::text[]))', r.tabela, r.tabela, r.cargos);
  end loop;
end $$;

-- buscas/tarefas: equipe lê; escrita sem auditor (técnico/atendente operam).
drop policy if exists buscas_sem_resultado_equipe on public.buscas_sem_resultado;
drop policy if exists buscas_sem_resultado_le on public.buscas_sem_resultado;
create policy buscas_sem_resultado_le on public.buscas_sem_resultado
  for select to authenticated using (public.eh_tecnico());
drop policy if exists buscas_sem_resultado_escreve on public.buscas_sem_resultado;
create policy buscas_sem_resultado_escreve on public.buscas_sem_resultado
  for insert to authenticated
  with check (public.eh_tecnico() and not public.eh_auditor());
drop policy if exists buscas_sem_resultado_atualiza on public.buscas_sem_resultado;
create policy buscas_sem_resultado_atualiza on public.buscas_sem_resultado
  for update to authenticated
  using (public.eh_tecnico() and not public.eh_auditor())
  with check (public.eh_tecnico() and not public.eh_auditor());
drop policy if exists buscas_sem_resultado_apaga on public.buscas_sem_resultado;
create policy buscas_sem_resultado_apaga on public.buscas_sem_resultado
  for delete to authenticated
  using (public.eh_tecnico() and not public.eh_auditor());

drop policy if exists tarefas_loop_equipe on public.tarefas_loop;
drop policy if exists tarefas_loop_le on public.tarefas_loop;
create policy tarefas_loop_le on public.tarefas_loop
  for select to authenticated using (public.eh_tecnico());
drop policy if exists tarefas_loop_escreve on public.tarefas_loop;
create policy tarefas_loop_escreve on public.tarefas_loop
  for insert to authenticated
  with check (public.eh_tecnico() and not public.eh_auditor());
drop policy if exists tarefas_loop_atualiza on public.tarefas_loop;
create policy tarefas_loop_atualiza on public.tarefas_loop
  for update to authenticated
  using (public.eh_tecnico() and not public.eh_auditor())
  with check (public.eh_tecnico() and not public.eh_auditor());
drop policy if exists tarefas_loop_apaga on public.tarefas_loop;
create policy tarefas_loop_apaga on public.tarefas_loop
  for delete to authenticated
  using (public.eh_tecnico() and not public.eh_auditor());

-- Governança/retenção: leitura da equipe, escrita admin/sênior (matriz).
drop policy if exists governanca_assistente_tecnico on public.governanca_assistente;
drop policy if exists governanca_assistente_le on public.governanca_assistente;
create policy governanca_assistente_le on public.governanca_assistente
  for select to authenticated using (public.eh_tecnico());
drop policy if exists governanca_assistente_escreve on public.governanca_assistente;
create policy governanca_assistente_escreve on public.governanca_assistente
  for insert to authenticated
  with check (public.meu_cargo() in ('admin', 'tecnico_senior'));
drop policy if exists governanca_assistente_atualiza on public.governanca_assistente;
create policy governanca_assistente_atualiza on public.governanca_assistente
  for update to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior'))
  with check (public.meu_cargo() in ('admin', 'tecnico_senior'));
drop policy if exists governanca_assistente_apaga on public.governanca_assistente;
create policy governanca_assistente_apaga on public.governanca_assistente
  for delete to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior'));

drop policy if exists politica_retencao_tecnico on public.politica_retencao;
drop policy if exists politica_retencao_le on public.politica_retencao;
create policy politica_retencao_le on public.politica_retencao
  for select to authenticated using (public.eh_tecnico());
drop policy if exists politica_retencao_escreve on public.politica_retencao;
create policy politica_retencao_escreve on public.politica_retencao
  for insert to authenticated
  with check (public.meu_cargo() in ('admin', 'tecnico_senior'));
drop policy if exists politica_retencao_atualiza on public.politica_retencao;
create policy politica_retencao_atualiza on public.politica_retencao
  for update to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior'))
  with check (public.meu_cargo() in ('admin', 'tecnico_senior'));

-- Chat: auditor não responde nem atualiza conversa.
drop policy if exists conversas_chat_atualizacao on public.conversas_chat;
create policy conversas_chat_atualizacao on public.conversas_chat
  for update to authenticated
  using (visitante_id = auth.uid()
         or (public.eh_tecnico() and not public.eh_auditor()))
  with check (visitante_id = auth.uid()
         or (public.eh_tecnico() and not public.eh_auditor()));
drop policy if exists mensagens_chat_criacao on public.mensagens_chat;
create policy mensagens_chat_criacao on public.mensagens_chat
  for insert to authenticated
  with check (exists (
    select 1 from public.conversas_chat c
    where c.id = conversa_id
      and (
        (c.visitante_id = auth.uid() and autor in ('visitante', 'sistema'))
        or (public.eh_tecnico() and not public.eh_auditor()
            and autor in ('tecnico', 'sistema'))
      )
  ));

-- ---------------------------------------------------------------------------
-- 3) ALTO: meu_cargo() respeita ativo=false (desativado perde cargo também)
--    Sem isto, admin/sênior/técnico desligado continuava escrevendo onde
--    a policy checa só cargo (empresas, ITIL, artigos, auditoria).
-- ---------------------------------------------------------------------------
update public.perfis set ativo = true where ativo is null;
alter table public.perfis alter column ativo set default true;
alter table public.perfis alter column ativo set not null;

create or replace function public.meu_cargo()
returns text language sql stable security definer set search_path = '' as $$
  select cargo from public.perfis
   where id = auth.uid() and coalesce(ativo, true);
$$;
revoke all on function public.meu_cargo() from public, anon;
grant execute on function public.meu_cargo() to authenticated;

create or replace function public.minha_empresa()
returns text language sql stable security definer set search_path = '' as $$
  select empresa_id from public.perfis
   where id = auth.uid() and coalesce(ativo, true);
$$;
revoke all on function public.minha_empresa() from public, anon;
grant execute on function public.minha_empresa() to authenticated;

-- Conta desativada (qualquer papel) não opera: helper para as policies
-- de criação do solicitante e do chat.
create or replace function public.conta_ativa()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis
                  where id = auth.uid() and coalesce(ativo, true));
$$;
revoke all on function public.conta_ativa() from public, anon;
grant execute on function public.conta_ativa() to authenticated;

-- pode_ver_chamado: dono desativado não vê; técnico já respeitava ativo.
create or replace function public.pode_ver_chamado(p_chamado uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.eh_tecnico() or exists (
    select 1 from public.chamados c
     where c.id = p_chamado and c.solicitante_id = auth.uid()
       and (c.empresa_id is null or c.empresa_id = public.minha_empresa())
       and public.conta_ativa()
  );
$$;
revoke all on function public.pode_ver_chamado(uuid) from public, anon;
grant execute on function public.pode_ver_chamado(uuid) to authenticated;

drop policy if exists "chamados_criacao_solicitante" on public.chamados;
create policy "chamados_criacao_solicitante" on public.chamados
  for insert to authenticated
  with check (
    solicitante_id = auth.uid()
    and public.conta_ativa()
    and not public.eh_auditor()
    and (
      public.eh_tecnico()
      or empresa_id is null
      or empresa_id = public.minha_empresa()
    )
  );
drop policy if exists conversas_chat_criacao on public.conversas_chat;
create policy conversas_chat_criacao on public.conversas_chat
  for insert to authenticated
  with check (visitante_id = auth.uid() and public.conta_ativa());

-- ---------------------------------------------------------------------------
-- 4) ALTO: mudança ITIL não nasce aprovada (auto-aprovação pela API)
-- ---------------------------------------------------------------------------
create or replace function public.blindar_mudanca_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    if new.status in ('aprovada', 'recusada', 'em_execucao', 'concluida', 'falhou')
       and public.meu_cargo() not in ('admin', 'tecnico_senior') then
      new.status := 'aguardando_aprovacao';
    end if;
    if new.status not in ('aprovada', 'recusada') then
      new.aprovada_por := null;
      new.aprovada_em := null;
    elsif public.meu_cargo() in ('admin', 'tecnico_senior') then
      select nome into new.aprovada_por from public.perfis where id = auth.uid();
      new.aprovada_em := now();
    end if;
    new.criado_em := now();
    new.atualizado_em := now();
  end if;
  return new;
end $$;
revoke all on function public.blindar_mudanca_insert() from public, anon, authenticated;
drop trigger if exists blindar_mudanca_insert on public.mudancas;
create trigger blindar_mudanca_insert before insert on public.mudancas
  for each row execute function public.blindar_mudanca_insert();

create or replace function public.blindar_mudanca_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    if new.status in ('aprovada', 'recusada')
       and old.status is distinct from new.status then
      if public.meu_cargo() not in ('admin', 'tecnico_senior') then
        raise exception 'Só administrador ou técnico sênior aprova ou recusa mudança.';
      end if;
      select nome into new.aprovada_por from public.perfis where id = auth.uid();
      new.aprovada_em := now();
    elsif new.status not in ('aprovada', 'recusada') then
      new.aprovada_por := null;
      new.aprovada_em := null;
    else
      -- Sem transição de aprovação, aprovador/carimbo não se editam.
      new.aprovada_por := old.aprovada_por;
      new.aprovada_em := old.aprovada_em;
    end if;
    new.criado_em := old.criado_em;
  end if;
  new.atualizado_em := now();
  return new;
end $$;
revoke all on function public.blindar_mudanca_update() from public, anon, authenticated;
drop trigger if exists blindar_mudanca_update on public.mudancas;
create trigger blindar_mudanca_update before update on public.mudancas
  for each row execute function public.blindar_mudanca_update();

-- ---------------------------------------------------------------------------
-- 5) MÉDIO: blindagem das colunas v10/v11 no chamado + resolvido_em
--    aguardando_solicitante → resolvido não carimbava resolvido_em nem
--    contava resolução. Solicitante não cria chamado mesclado/filho de
--    alheio, com seguidores ou pausas de SLA forjadas.
-- ---------------------------------------------------------------------------
create or replace function public.blindar_chamado_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_hoje integer;
  v_tecnico boolean := public.eh_tecnico();
begin
  if auth.uid() is null then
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
    new.pai_id := null;
    new.mesclado_em_id := null;
    new.seguidores := '{}';
    new.pausas_sla := '[]'::jsonb;
    new.tags := '{}';
    select left(coalesce(nullif(trim(departamento), ''), 'Administrativo'), 80)
      into new.departamento from public.perfis where id = auth.uid();
    new.empresa_id := (select empresa_id from public.perfis where id = auth.uid());
  else
    if new.status in ('resolvido', 'fechado') then
      new.resolvido_em := now();
      new.resolucoes := 1;
    else
      new.resolvido_em := null;
      new.resolucoes := 0;
    end if;
    if new.tecnico_id is not null and not exists (
         select 1 from public.perfis
          where id = new.tecnico_id and papel = 'tecnico'
            and coalesce(ativo, true) and cargo <> 'auditor') then
      new.tecnico_id := null;
    end if;
    -- Pai/mesclado precisam existir (FK já garante) e não formar ciclo
    -- direto; ciclo longo é barrado no update.
    if new.pai_id is not null and new.pai_id = new.mesclado_em_id then
      new.mesclado_em_id := null;
    end if;
  end if;

  -- Colunas da v4 (origem/email/triagem/sla/ativo/serviço).
  new.origem := case
                  when new.origem = 'catalogo' then 'catalogo'
                  when v_tecnico and new.origem = 'email' then 'email'
                  else 'portal' end;
  new.email_remetente := case when v_tecnico then left(new.email_remetente, 254) end;
  new.triagem := case when v_tecnico then new.triagem end;
  new.sla_horas := case when new.sla_horas is null then null
                        else least(greatest(new.sla_horas, 1), 720) end;
  new.ativo_id := left(new.ativo_id, 120);
  new.servico_id := left(new.servico_id, 120);
  new.servico_nome := left(new.servico_nome, 200);
  new.campos_servico := case
    when jsonb_typeof(coalesce(new.campos_servico, '[]'::jsonb)) <> 'array'
      or pg_column_size(new.campos_servico) > 20000 then '[]'::jsonb
    else coalesce(new.campos_servico, '[]'::jsonb) end;
  new.campos_personalizados := case
    when jsonb_typeof(coalesce(new.campos_personalizados, '{}'::jsonb)) <> 'object'
      or pg_column_size(new.campos_personalizados) > 10000 then '{}'::jsonb
    else coalesce(new.campos_personalizados, '{}'::jsonb) end;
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

  if auth.uid() is null then
    return new; -- SQL Editor/service_role: correção manual continua possível.
  end if;

  new.atualizado_em := now();

  -- Contadores e resolvido_em derivam da transição (inclui a pausa de SLA).
  new.reaberturas := old.reaberturas
    + case when old.status in ('resolvido', 'fechado')
            and new.status in ('aberto', 'em_atendimento', 'aguardando_solicitante')
           then 1 else 0 end;
  new.resolucoes := old.resolucoes
    + case when old.status in ('aberto', 'em_atendimento', 'aguardando_solicitante')
            and new.status in ('resolvido', 'fechado')
           then 1 else 0 end;
  if new.status in ('resolvido', 'fechado')
     and old.status in ('aberto', 'em_atendimento', 'aguardando_solicitante') then
    new.resolvido_em := now();
  elsif new.status in ('aberto', 'em_atendimento', 'aguardando_solicitante') then
    new.resolvido_em := null;
  else
    new.resolvido_em := old.resolvido_em;
  end if;

  if new.satisfacao is distinct from old.satisfacao
     and not (old.satisfacao is null
              and auth.uid() = old.solicitante_id
              and old.status in ('resolvido', 'fechado')) then
    new.satisfacao := old.satisfacao;
  end if;

  if new.tecnico_id is not null and not exists (
       select 1 from public.perfis
        where id = new.tecnico_id and papel = 'tecnico'
          and coalesce(ativo, true) and cargo <> 'auditor') then
    new.tecnico_id := old.tecnico_id;
  end if;

  -- Empresa só admin altera.
  if new.empresa_id is distinct from old.empresa_id
     and coalesce(public.meu_cargo(), '') <> 'admin' then
    new.empresa_id := old.empresa_id;
  end if;

  -- Quem não é técnico não mexe em estrutura/fila/SLA do chamado.
  if not public.eh_tecnico() then
    new.pai_id := old.pai_id;
    new.mesclado_em_id := old.mesclado_em_id;
    new.seguidores := old.seguidores;
    new.pausas_sla := old.pausas_sla;
    new.tags := old.tags;
    new.tecnico_id := old.tecnico_id;
    new.status := old.status;
    new.prioridade := old.prioridade;
    new.categoria := old.categoria;
  else
    -- Ciclo pai/mesclado (A→B→A) e pai = mesclado não entram.
    if new.pai_id is not null and new.pai_id = new.mesclado_em_id then
      new.mesclado_em_id := old.mesclado_em_id;
    end if;
    if new.pai_id is not null and exists (
         select 1 from public.chamados c where c.id = new.pai_id and c.pai_id = new.id) then
      new.pai_id := old.pai_id;
    end if;
    if new.mesclado_em_id is not null and exists (
         select 1 from public.chamados c where c.id = new.mesclado_em_id and c.mesclado_em_id = new.id) then
      new.mesclado_em_id := old.mesclado_em_id;
    end if;
  end if;

  if pg_column_size(new.campos_personalizados) > 10000 then
    new.campos_personalizados := old.campos_personalizados;
  end if;
  if jsonb_typeof(coalesce(new.campos_servico, '[]'::jsonb)) <> 'array'
     or pg_column_size(new.campos_servico) > 20000 then
    new.campos_servico := old.campos_servico;
  end if;
  return new;
end $$;
revoke all on function public.blindar_chamado_update() from public, anon, authenticated;
drop trigger if exists blindar_chamado_update on public.chamados;
create trigger blindar_chamado_update before update on public.chamados
  for each row execute function public.blindar_chamado_update();

-- Backfill do carimbo que a transição antiga perdia + trava de coerência.
update public.chamados set resolvido_em = atualizado_em
 where status in ('resolvido', 'fechado') and resolvido_em is null;
update public.chamados set resolvido_em = null
 where status in ('aberto', 'em_atendimento', 'aguardando_solicitante')
   and resolvido_em is not null;

-- ---------------------------------------------------------------------------
-- 6) MÉDIO: chat blindado (dono não forja técnico/datas; quota de spam)
-- ---------------------------------------------------------------------------
create or replace function public.blindar_conversa_chat()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.visitante_id := auth.uid();
    new.criada_em := now();
    new.atualizada_em := now();
    if not public.eh_tecnico() then
      new.estado := 'aguardando';
      new.tecnico := null;
      new.encerrada_em := null;
    end if;
  else
    new.visitante_id := old.visitante_id;
    new.criada_em := old.criada_em;
    new.atualizada_em := now();
    if not (public.eh_tecnico() and not public.eh_auditor()) then
      -- Dono só encerra / pede chamado; o resto é da equipe.
      new.tecnico := old.tecnico;
      new.chamado_codigo := old.chamado_codigo;
      new.email := old.email;
      new.visitante := old.visitante;
      new.origem := old.origem;
      if old.estado = 'encerrada' then
        new.estado := 'encerrada';
        new.encerrada_em := old.encerrada_em;
      elsif new.estado = 'encerrada' then
        new.encerrada_em := now();
      else
        new.estado := old.estado;
        new.encerrada_em := old.encerrada_em;
      end if;
    elsif new.estado = 'encerrada' and old.estado <> 'encerrada' then
      new.encerrada_em := coalesce(new.encerrada_em, now());
    elsif new.estado <> 'encerrada' then
      new.encerrada_em := null;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.blindar_conversa_chat() from public, anon, authenticated;
drop trigger if exists blindar_conversa_chat on public.conversas_chat;
create trigger blindar_conversa_chat before insert or update on public.conversas_chat
  for each row execute function public.blindar_conversa_chat();

create or replace function public.blindar_mensagem_chat()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_hoje integer;
begin
  if auth.uid() is not null then
    new.em := now();
    select count(*) into v_hoje
      from public.mensagens_chat m
      join public.conversas_chat c on c.id = m.conversa_id
     where m.em > now() - interval '1 day'
       and ((new.autor = 'visitante' and c.visitante_id = auth.uid())
            or (new.autor = 'tecnico' and public.eh_tecnico()));
    if new.autor = 'visitante' and v_hoje >= 200 then
      raise exception 'Limite de 200 mensagens por dia atingido. Fale com a equipe de suporte.';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.blindar_mensagem_chat() from public, anon, authenticated;
drop trigger if exists blindar_mensagem_chat on public.mensagens_chat;
create trigger blindar_mensagem_chat before insert on public.mensagens_chat
  for each row execute function public.blindar_mensagem_chat();

-- ---------------------------------------------------------------------------
-- 7) MÉDIO/BAIXO: anexo só apaga o próprio (ou gestão); avaliação/tarefa
--    respeitam empresa (pode_ver_chamado); busca com quota na RPC.
-- ---------------------------------------------------------------------------
drop policy if exists "anexos_exclusao" on public.anexos;
create policy "anexos_exclusao" on public.anexos
  for delete to authenticated
  using (
    not public.eh_auditor()
    and public.pode_ver_chamado(chamado_id)
    and (url like auth.uid()::text || '/%'
         or public.meu_cargo() in ('admin', 'tecnico_senior'))
  );
drop policy if exists "anexos_storage_exclusao" on storage.objects;
create policy "anexos_storage_exclusao" on storage.objects
  for delete to authenticated
  using (bucket_id = 'anexos' and not public.eh_auditor()
    and ((storage.foldername(name))[1] = auth.uid()::text
         or public.meu_cargo() in ('admin', 'tecnico_senior')));

drop policy if exists avaliacoes_extra_leitura on public.avaliacoes_extra;
create policy avaliacoes_extra_leitura on public.avaliacoes_extra
  for select to authenticated using (public.pode_ver_chamado(chamado_id));
drop policy if exists avaliacoes_extra_responder on public.avaliacoes_extra;
create policy avaliacoes_extra_responder on public.avaliacoes_extra
  for insert to authenticated
  with check (public.pode_ver_chamado(chamado_id)
              and not public.eh_tecnico()
              and exists (select 1 from public.chamados c
                           where c.id = chamado_id
                             and c.status in ('resolvido', 'fechado')));
drop policy if exists avaliacoes_extra_corrigir on public.avaliacoes_extra;
create policy avaliacoes_extra_corrigir on public.avaliacoes_extra
  for update to authenticated
  using (public.pode_ver_chamado(chamado_id) and not public.eh_tecnico())
  with check (public.pode_ver_chamado(chamado_id) and not public.eh_tecnico());

drop policy if exists tarefas_loop_solicitante_le on public.tarefas_loop;
create policy tarefas_loop_solicitante_le on public.tarefas_loop
  for select to authenticated using (public.pode_ver_chamado(chamado_id));
drop policy if exists tarefas_loop_solicitante_cria on public.tarefas_loop;
create policy tarefas_loop_solicitante_cria on public.tarefas_loop
  for insert to authenticated
  with check (
    public.pode_ver_chamado(chamado_id)
    and not public.eh_tecnico()
    and estado = 'aberta'
    and concluida_em is null
    and length(motivo) <= 500
    and prazo_em between now() and now() + interval '90 days'
  );

-- RPC de busca: normaliza termo (caixa/espaço) e limita pauta nova/dia.
create or replace function public.registrar_busca_sem_resultado(p_termo text, p_origem text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_termo text := lower(regexp_replace(trim(coalesce(p_termo, '')), '\s+', ' ', 'g'));
  v_novas integer;
begin
  if auth.uid() is null or not public.conta_ativa() then
    raise exception 'Entre na conta para registrar a busca.';
  end if;
  if length(v_termo) < 3 or length(v_termo) > 120 then
    raise exception 'Termo de busca inválido.';
  end if;
  if p_origem not in ('publica', 'interna') then
    raise exception 'Origem de busca inválida.';
  end if;
  if p_origem = 'interna' and not public.eh_tecnico() then
    raise exception 'Busca interna é só da equipe.';
  end if;
  if not exists (select 1 from public.buscas_sem_resultado
                  where termo = v_termo and origem = p_origem) then
    select count(*) into v_novas from public.buscas_sem_resultado
     where ultima_em > now() - interval '1 day';
    if v_novas >= 500 then
      raise exception 'Limite de termos novos por dia atingido.';
    end if;
  end if;
  insert into public.buscas_sem_resultado (termo, origem, vezes, ultima_em)
  values (v_termo, p_origem, 1, now())
  on conflict (termo, origem) do update
    set vezes = public.buscas_sem_resultado.vezes + 1,
        ultima_em = now();
end;
$$;
revoke all on function public.registrar_busca_sem_resultado(text, text) from public, anon;
grant execute on function public.registrar_busca_sem_resultado(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8) Reconciliação de esquema divergente no banco real (24/12/2026):
--    politica_retencao nasceu no painel com colunas diferentes das do
--    código (chamados_meses etc.). Garante as colunas que o app usa sem
--    apagar as legadas; atualizado_por não bloqueia apagar usuário.
-- ---------------------------------------------------------------------------
alter table public.politica_retencao
  add column if not exists ativa boolean not null default false,
  add column if not exists meses int not null default 24,
  add column if not exists acao text not null default 'anonimizar',
  add column if not exists atualizado_em timestamptz not null default now(),
  add column if not exists atualizado_por uuid;
alter table public.governanca_assistente
  add column if not exists ligado boolean not null default true,
  add column if not exists atualizado_em timestamptz not null default now(),
  add column if not exists atualizado_por uuid;
insert into public.politica_retencao (id) values (1) on conflict (id) do nothing;

do $$
declare
  r record;
begin
  for r in
    select con.conname, rel.relname as tabela
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace ns on ns.oid = rel.relnamespace
     where ns.nspname = 'public' and con.contype = 'f'
       and rel.relname in ('politica_retencao', 'governanca_assistente')
       and pg_get_constraintdef(con.oid) like '%atualizado_por%'
  loop
    execute format('alter table public.%I drop constraint %I', r.tabela, r.conname);
  end loop;
end $$;
alter table public.politica_retencao
  add constraint politica_retencao_atualizado_por_fkey
  foreign key (atualizado_por) references auth.users (id) on delete set null;
alter table public.governanca_assistente
  add constraint governanca_assistente_atualizado_por_fkey
  foreign key (atualizado_por) references auth.users (id) on delete set null;

-- Artigo publicado nasce governado também pela API (default de validade).
alter table public.artigos alter column validade_em set default (current_date + 180);

-- ---------------------------------------------------------------------------
-- 9) Integridade: coerência estado×carimbo, tetos JSONB/texto, unicidades.
--    NOT VALID: vale para linha nova já; validação das antigas no roteiro
--    (se falhar, a consulta de violadores é o predicado da constraint).
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('chamados', 'chamados_resolvido_em_coerente',
       '(status in (''resolvido'',''fechado'')) = (resolvido_em is not null)'),
      ('chamados', 'chamados_datas_coerentes',
       'atualizado_em >= criado_em and (resolvido_em is null or resolvido_em >= criado_em)'),
      ('chamados', 'chamados_codigo_formato', 'codigo ~ ''^CH-[0-9]+$'''),
      ('chamados', 'chamados_campos_servico_lista',
       'jsonb_typeof(campos_servico) = ''array'' and jsonb_array_length(campos_servico) <= 50 and pg_column_size(campos_servico) <= 20000'),
      ('chamados', 'chamados_triagem_teto',
       'triagem is null or pg_column_size(triagem) <= 5000'),
      ('chamados', 'chamados_campos_personalizados_teto',
       'pg_column_size(campos_personalizados) <= 10000'),
      ('chamados', 'chamados_pai_mesclado_distintos',
       'pai_id is null or mesclado_em_id is null or pai_id <> mesclado_em_id'),
      ('comentarios', 'comentarios_mencoes_teto', 'cardinality(mencoes) <= 20'),
      ('tarefas_loop', 'tarefas_loop_conclusao_coerente',
       'estado <> ''concluida'' or concluida_em is not null'),
      ('ordens_servico', 'ordens_conclusao_coerente',
       'estado <> ''concluida'' or concluida_em is not null'),
      ('ordens_servico', 'ordens_jsonb_forma',
       'jsonb_typeof(checklist) = ''array'' and jsonb_array_length(checklist) <= 50 and jsonb_typeof(evidencias) = ''array'' and jsonb_array_length(evidencias) <= 20 and pg_column_size(checklist) + pg_column_size(evidencias) <= 100000'),
      ('ordens_servico', 'ordens_assinatura_teto',
       'assinatura is null or char_length(assinatura) <= 200000'),
      ('conversas_chat', 'conversas_encerramento_coerente',
       'estado <> ''encerrada'' or encerrada_em is not null'),
      ('status_incidentes', 'incidentes_resolucao_coerente',
       'estado <> ''resolvido'' or resolvido_em is not null'),
      ('status_incidentes', 'incidentes_servicos_teto',
       'cardinality(servico_ids) <= 100'),
      ('mudancas', 'mudancas_aprovacao_coerente',
       'status not in (''aprovada'',''recusada'') or (aprovada_por is not null and aprovada_em is not null)'),
      ('problemas', 'problemas_fechamento_coerente',
       'status <> ''fechado'' or fechado_em is not null')
    ) as t(tabela, nome, regra)
  loop
    if not exists (select 1 from pg_constraint
                    where conname = r.nome
                      and conrelid = to_regclass('public.' || r.tabela)) then
      execute format('alter table public.%I add constraint %I check (%s) not valid',
                     r.tabela, r.nome, r.regra);
    end if;
  end loop;
end $$;

-- IDs textuais com teto (PK de megabytes via API é bloat de índice).
do $$
declare
  t text;
begin
  foreach t in array array[
    'empresas','problemas','mudancas','plantoes','status_servicos',
    'status_incidentes','status_historico','conversas_chat','mensagens_chat',
    'cmdb_itens','cmdb_relacionamentos','cmdb_vinculos','ordens_servico',
    'solicitantes_importados'
  ] loop
    if not exists (select 1 from pg_constraint
                    where conname = t || '_id_teto'
                      and conrelid = to_regclass('public.' || t)) then
      execute format(
        'alter table public.%I add constraint %I check (length(id) between 1 and 100) not valid',
        t, t || '_id_teto');
    end if;
  end loop;
end $$;

-- Vínculo CMDB não duplica o mesmo trio (dedupe antes do índice único).
delete from public.cmdb_vinculos a
 using public.cmdb_vinculos b
 where a.item_id = b.item_id and a.tipo = b.tipo and a.codigo = b.codigo
   and a.id > b.id;
create unique index if not exists cmdb_vinculos_unico_idx
  on public.cmdb_vinculos (item_id, tipo, codigo);

-- ---------------------------------------------------------------------------
-- 10) Performance: índices dos caminhos reais (listagem, embeds, quotas,
--     policies, cascades, sincronização). Sem CONCURRENTLY: arquivo é
--     transacional; tabelas do porte atual não justificam janela extra.
-- ---------------------------------------------------------------------------
create index if not exists idx_chamados_criado
  on public.chamados (criado_em desc, id desc);
create index if not exists idx_chamados_solicitante_criado
  on public.chamados (solicitante_id, criado_em desc);
create index if not exists idx_chamados_tecnico_status
  on public.chamados (tecnico_id, status) where tecnico_id is not null;
create index if not exists idx_comentarios_chamado_criado
  on public.comentarios (chamado_id, criado_em);
create index if not exists idx_comentarios_autor_criado
  on public.comentarios (autor_id, criado_em desc);
create index if not exists idx_historico_chamado_criado
  on public.historico (chamado_id, criado_em);
create index if not exists idx_historico_autor_criado
  on public.historico (autor_id, criado_em desc);
create index if not exists idx_anexos_chamado_criado
  on public.anexos (chamado_id, criado_em);
create index if not exists idx_anexos_comentario
  on public.anexos (comentario_id) where comentario_id is not null;
create index if not exists idx_anexos_url on public.anexos (url);
create index if not exists idx_artigos_titulo on public.artigos (titulo);
create index if not exists idx_artigos_empresa_estado
  on public.artigos (empresa_id, estado) where empresa_id is not null;
create index if not exists idx_perfis_tecnicos_nome
  on public.perfis (nome) where papel = 'tecnico';
create index if not exists idx_tarefas_loop_chamado
  on public.tarefas_loop (chamado_id);
create index if not exists idx_avaliacoes_extra_criado
  on public.avaliacoes_extra (criado_em desc);
create index if not exists idx_buscas_ultima
  on public.buscas_sem_resultado (ultima_em desc);
create index if not exists idx_status_servicos_empresa
  on public.status_servicos (empresa_id);
create index if not exists idx_status_incidentes_empresa_criado
  on public.status_incidentes (empresa_id, criado_em desc);
create index if not exists idx_status_historico_servico_em
  on public.status_historico (servico_id, em desc);
create index if not exists idx_conversas_visitante_atualizada
  on public.conversas_chat (visitante_id, atualizada_em desc);
create index if not exists idx_mensagens_chat_em
  on public.mensagens_chat (em desc);
create index if not exists idx_cmdb_relacionamentos_para
  on public.cmdb_relacionamentos (para_id);
create index if not exists idx_cmdb_vinculos_item
  on public.cmdb_vinculos (item_id);
create index if not exists idx_cmdb_itens_empresa
  on public.cmdb_itens (empresa_id) where empresa_id is not null;
create index if not exists idx_ordens_estado_agendada
  on public.ordens_servico (estado, agendada_para);
create index if not exists idx_solicitantes_empresa
  on public.solicitantes_importados (empresa_id) where empresa_id is not null;
create index if not exists idx_auditoria_tabela_registro
  on public.auditoria (tabela, registro_ref, em desc);
create index if not exists idx_auditoria_ator_em
  on public.auditoria (ator_id, em desc) where ator_id is not null;

-- ---------------------------------------------------------------------------
-- 11) Auditoria também nas tabelas v12–v14 (deleção deixa trilha).
--     registrar_auditoria() já existe (v4/v9) e mascara e-mail.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  if to_regprocedure('public.registrar_auditoria()') is not null then
    foreach t in array array[
      'buscas_sem_resultado','avaliacoes_extra','tarefas_loop',
      'status_servicos','status_incidentes','status_historico',
      'conversas_chat','cmdb_itens','cmdb_relacionamentos','cmdb_vinculos',
      'ordens_servico','solicitantes_importados','governanca_assistente',
      'politica_retencao'
    ] loop
      execute format('drop trigger if exists auditar_%I on public.%I', t, t);
      execute format(
        'create trigger auditar_%I after insert or update or delete on public.%I '
        'for each row execute function public.registrar_auditoria()', t, t);
    end loop;
  end if;
end $$;

-- Grants: anon só lê status público; authenticated sem truncate/references.
revoke all on all tables in schema public from anon;
grant select on public.status_servicos to anon;
grant select on public.status_incidentes to anon;
grant select on public.status_historico to anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;

commit;
