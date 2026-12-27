-- v21 — performance de RLS + índices de FK (Onda 2 da maratona, 27/12/2026)
--
-- O que faz (idempotente; pode rodar duas vezes):
-- 1. Índices nas 36 colunas de FK que não tinham índice líder (delete do pai
--    varria a filha; join/filtro por FK também) + composto quente
--    chamados(empresa_id, status, criado_em desc, id desc).
--    Nota: aprovacao_etapas(aprovacao_id, ordem) JÁ existe como unique —
--    conferido no harness; não duplicar.
-- 2. Reescreve as policies para a forma performática recomendada pelo
--    Supabase: auth.uid() -> (select auth.uid()) e helpers sem argumento
--    (eh_tecnico/meu_cargo/eh_auditor/minha_empresa/conta_ativa) ->
--    (select public.<helper>()). Sem isso, o Postgres chama a função uma
--    vez POR LINHA avaliada; com (select ...), vira InitPlan calculado uma
--    vez por consulta. A troca é textual sobre a expressão já deparsing
--    pelo catálogo (pg_policies) e aplicada via ALTER POLICY — a semântica
--    é idêntica, nenhuma policy é criada/removida/enfraquecida, papéis e
--    comando (select/insert/update/delete) não mudam.
--    Helpers COM argumento de coluna (pode_ver_chamado(id),
--    eh_solicitante_do_chamado(id)) ficam como estão: dependem da linha,
--    não podem virar InitPlan. auth.uid() dentro de função/trigger também
--    fica: ali é uma chamada por operação, não por linha de policy.
--
-- Medido no harness local (PGlite, count(*) em 3.000 chamados, mediana de
-- 5): solicitante 67,5 ms -> 1,7 ms; técnico 31,4 ms -> 1,6 ms; plano
-- ganha InitPlan. Número de laboratório, não promessa do banco real.
-- Provado em tests/banco.mjs (npm run test:banco): cadeia inteira + v21
-- duas vezes, zero policy com chamada não-envolvida, matriz negativa
-- papel x operação depois da reescrita, InitPlan no EXPLAIN.
-- NÃO executado no banco real por esta onda — aplicar pelo painel/SQL
-- editor e conferir o NOTICE com a contagem de policies reescritas.

begin;

-- search_path SEM auth/storage de propósito: com auth no caminho, o
-- deparse de pg_policies escreve uid() sem schema e a troca textual
-- abaixo não casaria. Com public no caminho, helpers deparsam sem schema
-- (tratados) e auth.uid()/storage.foldername vêm qualificados.
set local search_path = public, pg_catalog;

-- 1. Índices de FK sem índice líder (inventário medido no harness) --------
create index if not exists idx_apontamentos_empresa on public.apontamentos (empresa_id);
create index if not exists idx_aprovacao_etapas_por on public.aprovacao_etapas (por_id);
create index if not exists idx_aprovacoes_solicitante on public.aprovacoes (solicitante_id);
create index if not exists idx_artigo_votos_usuario on public.artigo_votos (usuario_id);
create index if not exists idx_caixa_email_chamado on public.caixa_email (chamado_id);
create index if not exists idx_caixa_email_importado_por on public.caixa_email (importado_por);
create index if not exists idx_chamado_equipe_atualizado_por on public.chamado_equipe (atualizado_por);
create index if not exists idx_chamado_equipe_hist_de on public.chamado_equipe_historico (de_equipe_id);
create index if not exists idx_chamado_equipe_hist_para on public.chamado_equipe_historico (para_equipe_id);
create index if not exists idx_chamado_equipe_hist_por on public.chamado_equipe_historico (por_id);
create index if not exists idx_chamados_ativo on public.chamados (ativo_id);
create index if not exists idx_chamados_servico on public.chamados (servico_id);
create index if not exists idx_cmdb_itens_ativo on public.cmdb_itens (ativo_id);
create index if not exists idx_config_onda2_atualizado_por on public.config_onda2 (atualizado_por);
create index if not exists idx_config_roteamento_atualizado_por on public.config_roteamento (atualizado_por);
create index if not exists idx_config_roteamento_ultimo on public.config_roteamento (ultimo_atribuido_id);
create index if not exists idx_contratos_empresa on public.contratos (empresa_id);
create index if not exists idx_disparos_webhook_chamado on public.disparos_webhook (chamado_id);
create index if not exists idx_disparos_webhook_webhook on public.disparos_webhook (webhook_id);
create index if not exists idx_execucoes_regra_executor on public.execucoes_regra (executor_id);
create index if not exists idx_governanca_assistente_atualizado_por on public.governanca_assistente (atualizado_por);
create index if not exists idx_integracoes_conectadas_por on public.integracoes_conectadas (por_id);
create index if not exists idx_mudancas_aprovada_por on public.mudancas (aprovada_por_id);
create index if not exists idx_mudancas_empresa on public.mudancas (empresa_id);
create index if not exists idx_mudancas_responsavel on public.mudancas (responsavel_id);
create index if not exists idx_plantoes_tecnico on public.plantoes (tecnico_id);
create index if not exists idx_politica_retencao_atualizado_por on public.politica_retencao (atualizado_por);
create index if not exists idx_politica_sla_atualizado_por on public.politica_sla (atualizado_por);
create index if not exists idx_problemas_empresa on public.problemas (empresa_id);
create index if not exists idx_problemas_responsavel on public.problemas (responsavel_id);
create index if not exists idx_registros_backup_por on public.registros_backup (por_id);
create index if not exists idx_servicos_catalogo_equipe on public.servicos_catalogo (equipe_id);
create index if not exists idx_sla_empresa_atualizado_por on public.sla_empresa (atualizado_por);
create index if not exists idx_tarefas_loop_responsavel on public.tarefas_loop (responsavel_id);
create index if not exists idx_visoes_relatorio_dono on public.visoes_relatorio (dono_id);
create index if not exists idx_webhooks_saida_criado_por on public.webhooks_saida (criado_por);

-- Composto quente: filtro de empresa do técnico + status + ordem da fila.
create index if not exists idx_chamados_empresa_status_criado
  on public.chamados (empresa_id, status, criado_em desc, id desc);

-- 2. Policies na forma (select ...) ----------------------------------------
create or replace function pg_temp.envolver_v21(expr text) returns text
language plpgsql immutable as $f$
declare
  e text := expr;
  h text;
begin
  if e is null then return null; end if;
  e := replace(e, '( SELECT auth.uid() AS uid)', '@@UID@@');
  foreach h in array array['eh_tecnico','meu_cargo','eh_auditor','minha_empresa','conta_ativa'] loop
    e := replace(e, '( SELECT ' || h || '() AS ' || h || ')', '@@' || h || '@@');
  end loop;
  e := regexp_replace(e, '(^|[^.[:alnum:]_])uid\(\)', '\1(select auth.uid())', 'g');
  e := replace(e, 'auth.uid()', '(select auth.uid())');
  foreach h in array array['eh_tecnico','meu_cargo','eh_auditor','minha_empresa','conta_ativa'] loop
    -- só a chamada sem argumento; pode_ver_chamado(id) e
    -- eh_solicitante_do_chamado(id) não casam aqui (dependem da linha).
    e := regexp_replace(e, '\m' || h || '\(\)', '(select public.' || h || '())', 'g');
  end loop;
  e := replace(e, '@@UID@@', '(select auth.uid())');
  foreach h in array array['eh_tecnico','meu_cargo','eh_auditor','minha_empresa','conta_ativa'] loop
    e := replace(e, '@@' || h || '@@', '(select public.' || h || '())');
  end loop;
  return e;
end $f$;

do $$
declare
  p record;
  novo_qual text;
  novo_check text;
  reescritas int := 0;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
      from pg_policies
     where schemaname in ('public', 'storage')
  loop
    novo_qual := pg_temp.envolver_v21(p.qual);
    novo_check := pg_temp.envolver_v21(p.with_check);
    if novo_qual is distinct from p.qual or novo_check is distinct from p.with_check then
      execute format('alter policy %I on %I.%I%s%s',
        p.policyname, p.schemaname, p.tablename,
        case when p.qual is not null then ' using (' || novo_qual || ')' else '' end,
        case when p.with_check is not null then ' with check (' || novo_check || ')' else '' end);
      reescritas := reescritas + 1;
    end if;
  end loop;
  raise notice 'v21: % policies reescritas para a forma (select ...)', reescritas;
end $$;


drop function pg_temp.envolver_v21(text);

commit;
