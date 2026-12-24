-- HelpDesk Pro 8.10.0 — ONDA 3: varredura de segurança/qualidade sobre
-- v8.1–v8.9 (lentes RLS/cargos, XSS/injeção, vazamento entre
-- empresas/papéis, outbox/sync, auth/MFA, qualidade). ORDEM: ... v16 →
-- v17 (constraints) → v18-auditoria-onda3.sql POR ÚLTIMO. Idempotente e
-- transacional: pode executar mais de uma vez.
--
-- Achados que este arquivo fecha no banco (evidência em
-- workspace/proactivity/helpdesk-pro-auditoria-2026-12-24/):
--   1. ALTO  aprovação nascia APROVADA pela API (atendente inseria
--      aprovacoes.estado='aprovada' com solicitante forjado; etapa nascia
--      aprovada com por_id do admin). Sem trigger, a policy de decisão
--      (gestão, não-solicitante) era contornável no INSERT.
--   2. MÉDIO chat: visitante/técnico forjava mensagem autor='sistema' com
--      nome e texto livres (phishing dentro do chat confiável) e escrevia
--      em conversa encerrada.
--   3. MÉDIO conta desativada ainda lia: perfis da equipe (qualquer conta,
--      inclusive desativada, enumerava nome/cargo/empresa), chamados
--      próprios sem empresa, conversa/mensagens próprias e artigos.
--   4. MÉDIO leitura por cargo desalinhada da matriz do app: atendente e
--      auditor liam caixa de e-mail (corpo com dado pessoal), contratos,
--      solicitantes importados (e-mails), ativos, CMDB, integrações,
--      regras, ITIL e buscas sem resultado via API, sem a permissão da tela.
--   5. BAIXO tags/pausas_sla sem teto de tamanho (tag de 100 mil chars
--      entrou pela API; render/sync pagam o custo).
--   6. ALTO  retenção LGPD "anonimizar" na conta real não anonimizava:
--      update comum não alcança comentários/histórico/anexos, o trigger
--      congelava solicitante_id e a auditoria guardava antes/depois com
--      o dado pessoal. RPC anonimizar_chamado() faz o trabalho inteiro
--      (só admin/sênior, só chamado fechado) e devolve os caminhos dos
--      anexos para o app apagar os arquivos do Storage.
--
-- Não apaga dado fora da anonimização pedida explicitamente pela RPC.
-- Constraints novas nascem NOT VALID (linha nova já obedece; validar as
-- antigas é a v17 de novo, depois desta).

begin;

-- ---------------------------------------------------------------------------
-- 1) Aprovações: ninguém nasce aprovado, ninguém decide por outra pessoa
-- ---------------------------------------------------------------------------
create or replace function public.blindar_aprovacao_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return new; -- SQL Editor/service_role: correção manual continua possível.
  end if;
  -- Decidida no nascimento só por gestão E sem ser o solicitante; o resto
  -- nasce pendente (o app avisa quando a decisão local não sobe).
  if new.estado <> 'pendente'
     and not (public.meu_cargo() in ('admin', 'tecnico_senior')
              and coalesce(new.solicitante_id, '00000000-0000-0000-0000-000000000000'::uuid) <> auth.uid()) then
    new.estado := 'pendente';
    new.decidida_em := null;
  end if;
  return new;
end $$;
revoke all on function public.blindar_aprovacao_insert() from public, anon, authenticated;
drop trigger if exists blindar_aprovacao_insert on public.aprovacoes;
create trigger blindar_aprovacao_insert before insert on public.aprovacoes
  for each row execute function public.blindar_aprovacao_insert();

create or replace function public.blindar_aprovacao_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  -- Identidade da solicitação é imutável: sem isto, gestão trocava o
  -- solicitante para outra pessoa e aprovava a própria solicitação.
  new.chamado_id := old.chamado_id;
  new.tipo := old.tipo;
  new.origem := old.origem;
  new.solicitante_id := old.solicitante_id;
  new.criada_em := old.criada_em;
  if new.estado <> old.estado then
    new.decidida_em := case when new.estado = 'pendente' then null else now() end;
  end if;
  return new;
end $$;
revoke all on function public.blindar_aprovacao_update() from public, anon, authenticated;
drop trigger if exists blindar_aprovacao_update on public.aprovacoes;
create trigger blindar_aprovacao_update before update on public.aprovacoes
  for each row execute function public.blindar_aprovacao_update();

create or replace function public.blindar_etapa_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  -- Etapa decidida só por gestão decidindo em nome próprio (por_id = eu).
  if new.estado <> 'pendente'
     and not (public.meu_cargo() in ('admin', 'tecnico_senior')
              and new.por_id = auth.uid()) then
    new.estado := 'pendente';
    new.por_id := null;
    new.em := null;
  end if;
  return new;
end $$;
revoke all on function public.blindar_etapa_insert() from public, anon, authenticated;
drop trigger if exists blindar_etapa_insert on public.aprovacao_etapas;
create trigger blindar_etapa_insert before insert on public.aprovacao_etapas
  for each row execute function public.blindar_etapa_insert();

create or replace function public.blindar_etapa_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  new.aprovacao_id := old.aprovacao_id;
  new.ordem := old.ordem;
  if new.estado <> old.estado and new.estado <> 'pendente' then
    new.em := coalesce(new.em, now());
  elsif new.estado = 'pendente' then
    new.em := null;
    new.por_id := null;
  end if;
  return new;
end $$;
revoke all on function public.blindar_etapa_update() from public, anon, authenticated;
drop trigger if exists blindar_etapa_update on public.aprovacao_etapas;
create trigger blindar_etapa_update before update on public.aprovacao_etapas
  for each row execute function public.blindar_etapa_update();

-- ---------------------------------------------------------------------------
-- 2) Chat: mensagem de sistema só com os textos do app; encerrada não recebe
-- ---------------------------------------------------------------------------
create or replace function public.blindar_mensagem_chat()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_hoje integer;
  v_estado text;
  v_encerrada_em timestamptz;
begin
  if auth.uid() is not null then
    new.em := now();
    -- 'sistema' é voz do produto, não de quem escreve: nome fixo e texto
    -- só dos modelos que o app gera (lib/chat.ts). Fora disso, recusa.
    if new.autor = 'sistema' then
      new.nome := 'HelpDesk Pro';
      if not (
        new.texto = 'Você entrou na fila do chat. Um técnico vai responder por aqui.'
        or new.texto ~ '^.{1,120} entrou na conversa\.$'
        or new.texto ~ '^.{1,120} assumiu a conversa \(antes com .{1,120}\)\.$'
        or new.texto ~ '^Conversa encerrada por .{1,120}\.$'
        or new.texto ~ '^.{1,120} pediu que a conversa vire um chamado\.$'
        or new.texto ~ '^Esta conversa virou o chamado [A-Za-z0-9-]{1,30}\. O acompanhamento segue por lá\.$'
      ) then
        raise exception 'Mensagem de sistema só com os textos automáticos do HelpDesk Pro.';
      end if;
    end if;
    select c.estado, c.encerrada_em into v_estado, v_encerrada_em
      from public.conversas_chat c where c.id = new.conversa_id;
    -- Conversa encerrada não recebe mensagem nova de visitante/técnico.
    -- Janela de 5 min cobre a mensagem que cruzou com o encerramento e a
    -- primeira sincronização (o app sobe mensagens antes do estado final).
    if v_estado = 'encerrada' and new.autor <> 'sistema'
       and coalesce(v_encerrada_em, now()) < now() - interval '5 minutes' then
      raise exception 'Esta conversa já foi encerrada. Abra uma conversa nova para continuar.';
    end if;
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
-- 3) Conta desativada não lê (qualquer papel)
-- ---------------------------------------------------------------------------
drop policy if exists "perfis_leitura" on public.perfis;
create policy "perfis_leitura" on public.perfis
  for select to authenticated
  using (id = auth.uid()
         or (public.conta_ativa()
             and (papel = 'tecnico' or public.eh_tecnico())));

drop policy if exists "chamados_leitura" on public.chamados;
create policy "chamados_leitura" on public.chamados
  for select to authenticated
  using (public.eh_tecnico()
         or (solicitante_id = auth.uid() and public.conta_ativa()
             and (empresa_id is null or empresa_id = public.minha_empresa())));

drop policy if exists conversas_chat_leitura on public.conversas_chat;
create policy conversas_chat_leitura on public.conversas_chat
  for select to authenticated
  using ((visitante_id = auth.uid() and public.conta_ativa()) or public.eh_tecnico());

drop policy if exists mensagens_chat_leitura on public.mensagens_chat;
create policy mensagens_chat_leitura on public.mensagens_chat
  for select to authenticated
  using (exists (select 1 from public.conversas_chat c
                  where c.id = mensagens_chat.conversa_id
                    and ((c.visitante_id = auth.uid() and public.conta_ativa())
                         or public.eh_tecnico())));

drop policy if exists "artigos_leitura" on public.artigos;
create policy "artigos_leitura" on public.artigos
  for select to authenticated
  using (public.eh_tecnico()
         or (public.conta_ativa() and publico and estado = 'publicado'
             and (empresa_id is null or empresa_id = public.minha_empresa())));

-- ---------------------------------------------------------------------------
-- 4) Leitura por cargo alinhada à matriz padrão do app (permissoes.ts).
--    A matriz editável da tela continua valendo na interface; o banco
--    impõe o padrão — cargo com permissão extra na tela não ganha leitura
--    no banco sem policy nova (documentado no SECURITY.md).
-- ---------------------------------------------------------------------------
-- Caixa de e-mail (email.gerenciar): admin/sênior/técnico. Atendente e
-- auditor fora — corpo de e-mail é dado pessoal de cliente.
drop policy if exists caixa_email_le on public.caixa_email;
create policy caixa_email_le on public.caixa_email
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'));
drop policy if exists caixa_email_escreve on public.caixa_email;
create policy caixa_email_escreve on public.caixa_email
  for insert to authenticated
  with check (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'));
drop policy if exists caixa_email_atualiza on public.caixa_email;
create policy caixa_email_atualiza on public.caixa_email
  for update to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'))
  with check (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'));
drop policy if exists caixa_email_apaga on public.caixa_email;
create policy caixa_email_apaga on public.caixa_email
  for delete to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'));

-- Contratos e solicitantes importados: gestão (contratos/importação).
drop policy if exists contratos_le on public.contratos;
create policy contratos_le on public.contratos
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior'));
drop policy if exists solicitantes_importados_tecnico_le on public.solicitantes_importados;
create policy solicitantes_importados_tecnico_le on public.solicitantes_importados
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior'));

-- Ativos e CMDB: quem opera (admin/sênior/técnico); atendente/auditor fora.
drop policy if exists ativos_le on public.ativos;
create policy ativos_le on public.ativos
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'));
drop policy if exists cmdb_itens_tecnico_le on public.cmdb_itens;
create policy cmdb_itens_tecnico_le on public.cmdb_itens
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'));
drop policy if exists cmdb_relacionamentos_tecnico_le on public.cmdb_relacionamentos;
create policy cmdb_relacionamentos_tecnico_le on public.cmdb_relacionamentos
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'));
drop policy if exists cmdb_vinculos_tecnico_le on public.cmdb_vinculos;
create policy cmdb_vinculos_tecnico_le on public.cmdb_vinculos
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'));

-- Integrações e regras de automação: gestão.
drop policy if exists integracoes_conectadas_le on public.integracoes_conectadas;
create policy integracoes_conectadas_le on public.integracoes_conectadas
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior'));
drop policy if exists regras_automacao_le on public.regras_automacao;
create policy regras_automacao_le on public.regras_automacao
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior'));

-- ITIL (itil.ver): admin/sênior/técnico/auditor; atendente fora.
drop policy if exists mudancas_tecnico_le on public.mudancas;
create policy mudancas_tecnico_le on public.mudancas
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico', 'auditor'));
drop policy if exists problemas_tecnico_le on public.problemas;
create policy problemas_tecnico_le on public.problemas
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico', 'auditor'));

-- Buscas sem resultado (termo pode conter dado pessoal digitado):
-- quem cuida da base (admin/sênior/técnico).
drop policy if exists buscas_sem_resultado_le on public.buscas_sem_resultado;
create policy buscas_sem_resultado_le on public.buscas_sem_resultado
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior', 'tecnico'));

-- ---------------------------------------------------------------------------
-- 5) Tetos que faltavam (NOT VALID: linha nova obedece já).
--    length(::text), não pg_column_size: texto repetido comprime no
--    TOAST e pg_column_size devolveria o tamanho comprimido (furado).
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chamados_tags_tamanho_teto') then
    alter table public.chamados
      add constraint chamados_tags_tamanho_teto
      check (cardinality(tags) <= 20 and length(tags::text) <= 4096) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chamados_pausas_sla_teto') then
    alter table public.chamados
      add constraint chamados_pausas_sla_teto
      check (length(pausas_sla::text) <= 16384) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chamados_seguidores_tamanho_teto') then
    alter table public.chamados
      add constraint chamados_seguidores_tamanho_teto
      check (length(seguidores::text) <= 8192) not valid;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 6) Retenção LGPD de verdade: mascarar_pii + anonimizar_chamado (RPC)
-- ---------------------------------------------------------------------------
create or replace function public.mascarar_pii(p_texto text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(
                  regexp_replace(coalesce(p_texto, ''),
                    '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[e-mail mascarado]', 'g'),
                  '\y[0-9]{2}\.[0-9]{3}\.[0-9]{3}/[0-9]{4}-[0-9]{2}\y', '[CNPJ mascarado]', 'g'),
                '\y[0-9]{3}[. ][0-9]{3}[. ][0-9]{3}[-/ ][0-9]{2}\y', '[CPF mascarado]', 'g'),
              '\y[0-9]{4}[ -][0-9]{4}[ -][0-9]{4}[ -][0-9]{3,4}\y', '[cartão mascarado]', 'g'),
            '(\+55[ ]?)?(\([0-9]{2}\)[ ]?|\y[0-9]{2}[ ])9?[0-9]{4}[- ][0-9]{4}\y', '[telefone mascarado]', 'g'),
          '(^|[^0-9])[0-9]{14}([^0-9]|$)', '\1[CNPJ mascarado]\2', 'g'),
        '(^|[^0-9])[0-9]{13,19}([^0-9]|$)', '\1[cartão mascarado]\2', 'g'),
      '(^|[^0-9])[0-9]{11}([^0-9]|$)', '\1[número mascarado]\2', 'g'),
    '(^|[^0-9])[1-9][0-9][2-5][0-9]{7}([^0-9]|$)', '\1[telefone mascarado]\2', 'g')
$$;
revoke all on function public.mascarar_pii(text) from public, anon;
grant execute on function public.mascarar_pii(text) to authenticated;

-- Comentário de solicitante anonimizado perde o autor (id identifica) e
-- o chamado perde o solicitante: as duas colunas nasceram NOT NULL.
alter table public.comentarios alter column autor_id drop not null;
alter table public.chamados alter column solicitante_id drop not null;

-- O trigger de update congela solicitante_id; a RPC de anonimização é a
-- única exceção, sinalizada por GUC local com o id do chamado.
create or replace function public.blindar_chamado_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('app.anonimizar_id', true), '') = old.id::text
     and new.solicitante_id is null then
    new.solicitante_id := null; -- anonimização LGPD via RPC (gestão, fechado)
  else
    new.solicitante_id := old.solicitante_id;
  end if;
  new.codigo := old.codigo;
  new.criado_em := old.criado_em;

  if auth.uid() is null then
    return new;
  end if;

  new.atualizado_em := now();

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

  if new.empresa_id is distinct from old.empresa_id
     and coalesce(public.meu_cargo(), '') <> 'admin' then
    new.empresa_id := old.empresa_id;
  end if;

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

-- Anonimiza um chamado FECHADO inteiro: chamado, comentários, histórico,
-- avaliação, tarefas de loop, anexos (linhas) e a cópia-sombra da
-- auditoria. Devolve os caminhos dos anexos para o app apagar os arquivos
-- do Storage (a RPC não apaga objeto de bucket). Só admin/sênior.
create or replace function public.anonimizar_chamado(p_chamado uuid)
returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  v_solicitante uuid;
  v_nome text;
  v_urls text[];
  v_ids uuid[];
begin
  if auth.uid() is null or public.meu_cargo() not in ('admin', 'tecnico_senior') then
    raise exception 'Anonimizar chamado é só para administrador ou técnico sênior.';
  end if;
  select c.status, c.solicitante_id into v_status, v_solicitante
    from public.chamados c where c.id = p_chamado;
  if not found then
    raise exception 'Chamado não encontrado.';
  end if;
  if v_status <> 'fechado' then
    raise exception 'Só chamado fechado entra na anonimização da retenção.';
  end if;
  select nome into v_nome from public.perfis where id = v_solicitante;

  perform set_config('app.anonimizar_id', p_chamado::text, true);

  select coalesce(array_agg(url), '{}'::text[]) into v_urls
    from public.anexos where chamado_id = p_chamado;
  select coalesce(array_agg(id), '{}'::uuid[]) into v_ids
    from (select id from public.comentarios where chamado_id = p_chamado
          union all select id from public.historico where chamado_id = p_chamado
          union all select id from public.anexos where chamado_id = p_chamado) s;

  delete from public.anexos where chamado_id = p_chamado;

  update public.comentarios
     set texto = public.mascarar_pii(
           case when v_nome is not null and length(v_nome) >= 3
                then replace(texto, v_nome, 'Solicitante anonimizado') else texto end),
         mencoes = '{}',
         autor_id = case when autor_id = v_solicitante then null else autor_id end
   where chamado_id = p_chamado;

  update public.historico
     set descricao = public.mascarar_pii(
           case when v_nome is not null and length(v_nome) >= 3
                then replace(descricao, v_nome, 'Solicitante anonimizado') else descricao end)
   where chamado_id = p_chamado;

  update public.avaliacoes_extra
     set comentario = public.mascarar_pii(
           case when v_nome is not null and length(v_nome) >= 3
                then replace(comentario, v_nome, 'Solicitante anonimizado') else comentario end)
   where chamado_id = p_chamado;

  update public.tarefas_loop
     set motivo = public.mascarar_pii(
           case when v_nome is not null and length(v_nome) >= 3
                then replace(motivo, v_nome, 'Solicitante anonimizado') else motivo end),
         responsavel = case when responsavel = v_nome then 'Solicitante anonimizado' else responsavel end
   where chamado_id = p_chamado;

  update public.chamados
     set solicitante_id = null,
         email_remetente = null,
         titulo = public.mascarar_pii(
           case when v_nome is not null and length(v_nome) >= 3
                then replace(titulo, v_nome, 'Solicitante anonimizado') else titulo end),
         descricao = public.mascarar_pii(
           case when v_nome is not null and length(v_nome) >= 3
                then replace(descricao, v_nome, 'Solicitante anonimizado') else descricao end),
         campos_personalizados = coalesce(
           (select jsonb_object_agg(chave, public.mascarar_pii(valor))
              from jsonb_each_text(coalesce(campos_personalizados, '{}'::jsonb)) as t(chave, valor)),
           '{}'::jsonb),
         campos_servico = coalesce(
           (select jsonb_agg(
                     case when jsonb_typeof(item) = 'object' and item ? 'valor'
                          then jsonb_set(item, '{valor}', to_jsonb(public.mascarar_pii(item ->> 'valor')))
                          else item end)
              from jsonb_array_elements(coalesce(campos_servico, '[]'::jsonb)) as item),
           '[]'::jsonb),
         seguidores = '{}',
         tags = (select coalesce(array_agg(distinct t), '{}'::text[])
                   from unnest(tags || array['anonimizado-retencao']) as t)
   where id = p_chamado;

  insert into public.historico (chamado_id, descricao)
  values (p_chamado, 'Anonimizado pela política de retenção (LGPD), com confirmação do administrador');

  -- Cópia-sombra: a auditoria guardava antes/depois com o dado pessoal
  -- (inclusive o que os updates acima acabaram de gerar). Sai tudo que
  -- referencia este chamado ou seus comentários/histórico/anexos; fica o
  -- evento neutro de anonimização inserido acima.
  delete from public.auditoria
   where (registro_id = p_chamado or registro_id = any (v_ids))
     and not (tabela = 'historico' and operacao = 'INSERT'
              and depois ->> 'descricao' like 'Anonimizado pela política de retenção%');

  return v_urls;
end $$;
revoke all on function public.anonimizar_chamado(uuid) from public, anon;
grant execute on function public.anonimizar_chamado(uuid) to authenticated;

commit;
