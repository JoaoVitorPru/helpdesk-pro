-- HelpDesk Pro 8.9.0 — ONDA 2: VALIDAR as constraints que nasceram
-- NOT VALID (v9 §7, v15 §9, v16 §2/§3). ORDEM: ... v15 → v16 →
-- v17-validar-constraints.sql POR ÚLTIMO. Idempotente e transacional:
-- pode executar mais de uma vez; na segunda, não resta nada a validar
-- e o relatório volta vazio.
--
-- O que faz, e só isto:
--   * inventaria em pg_constraint TODA constraint do schema public que
--     ainda está NOT VALID (convalidated = false) — sem lista fixa de
--     nomes, para cobrir também qualquer constraint criada fora desta
--     cadeia (drift de painel);
--   * valida uma a uma (ALTER TABLE ... VALIDATE CONSTRAINT), cada uma
--     em subtransação própria: se uma falhar por dado antigo violador,
--     as demais validam mesmo assim e a que falhou CONTINUA NOT VALID,
--     nomeada no relatório final com a contagem de violadores;
--   * não apaga, não altera e não "corrige" dado nenhum. Violador é
--     decisão humana (roteiro em
--     workspace/proactivity/helpdesk-pro-banco-2026-12-24/), nunca
--     limpeza automática.
--
-- NOT VALID já vale para linha nova desde que a constraint nasceu;
-- validar só estende a garantia às linhas antigas e permite ao
-- planejador confiar na constraint. Não muda RLS, grant, policy,
-- trigger nem dado. Locks: VALIDATE pega SHARE UPDATE EXCLUSIVE na
-- tabela (não bloqueia leitura/escrita comum) pelo tempo da varredura.
--
-- Inventário esperado vindo da cadeia (42): v9 §7 = 7 tetos/formato,
-- v15 §9 = 17 coerências/tetos + 14 tetos de id textual, v16 = 4 FKs
-- (plantoes_equipe_fk, chamados_ativo_fk, chamados_servico_fk,
-- cmdb_itens_ativo_fk). Se o banco real mostrar nomes diferentes, o
-- relatório final é a fonte da verdade — pare e compare com o roteiro
-- antes de considerar a onda fechada.

drop table if exists pg_temp.v17_relatorio;

begin;

create temp table v17_relatorio (
  tabela text not null,
  constraint_nome text not null,
  tipo text not null,
  resultado text not null,
  violadores bigint,
  detalhe text not null default ''
);

do $$
declare
  r record;
  v_def text;
  v_predicado text;
  v_violadores bigint;
  v_condicoes text;
  v_nao_nulos text;
  v_validadas integer := 0;
  v_restantes integer := 0;
begin
  for r in
    select c.oid,
           rel.relname as tabela,
           c.conname as nome,
           c.contype as tipo,
           c.conrelid,
           c.confrelid,
           c.conkey,
           c.confkey
      from pg_constraint c
      join pg_class rel on rel.oid = c.conrelid
      join pg_namespace n on n.oid = rel.relnamespace
     where n.nspname = 'public'
       and not c.convalidated
     order by rel.relname, c.conname
  loop
    begin
      execute format('alter table public.%I validate constraint %I',
                     r.tabela, r.nome);
      insert into pg_temp.v17_relatorio
        (tabela, constraint_nome, tipo, resultado, violadores)
      values (r.tabela, r.nome,
              case r.tipo when 'f' then 'fk' when 'c' then 'check'
                          else r.tipo::text end,
              'validada', 0);
      v_validadas := v_validadas + 1;
    exception when others then
      -- Falha isolada: conta os violadores (melhor esforço) e segue.
      -- A constraint continua NOT VALID; nada é forçado nem apagado.
      v_violadores := null;
      begin
        if r.tipo = 'c' then
          v_def := pg_get_constraintdef(r.oid);
          v_def := regexp_replace(v_def, '\s+NOT VALID$', '');
          v_predicado := substring(v_def from '^CHECK \((.*)\)$');
          if v_predicado is not null then
            execute format(
              'select count(*) from public.%I where not (%s)',
              r.tabela, v_predicado)
              into v_violadores;
          end if;
        elsif r.tipo = 'f' then
          select string_agg(
                   format('p.%I = f.%I', pa.attname, fa.attname),
                   ' and ' order by k.ord),
                 string_agg(
                   format('f.%I is not null', fa.attname),
                   ' and ' order by k.ord)
            into v_condicoes, v_nao_nulos
            from unnest(r.conkey, r.confkey) with ordinality as k(fk_att, pk_att, ord)
            join pg_attribute fa
              on fa.attrelid = r.conrelid and fa.attnum = k.fk_att
            join pg_attribute pa
              on pa.attrelid = r.confrelid and pa.attnum = k.pk_att;
          execute format(
            'select count(*) from public.%I f where %s and not exists '
            || '(select 1 from public.%I p where %s)',
            r.tabela, v_nao_nulos,
            (select relname from pg_class where oid = r.confrelid),
            v_condicoes)
            into v_violadores;
        end if;
      exception when others then
        v_violadores := null; -- contagem é diagnóstico, não pode abortar
      end;
      insert into pg_temp.v17_relatorio
        (tabela, constraint_nome, tipo, resultado, violadores, detalhe)
      values (r.tabela, r.nome,
              case r.tipo when 'f' then 'fk' when 'c' then 'check'
                          else r.tipo::text end,
              'NAO validada — dado antigo violador; constraint segue NOT VALID',
              v_violadores, sqlerrm);
      v_restantes := v_restantes + 1;
    end;
  end loop;
  raise notice 'v17: % constraint(s) validada(s), % restante(s) NOT VALID.',
    v_validadas, v_restantes;
end $$;

commit;

-- Relatório (última consulta do arquivo = o que o SQL Editor mostra).
-- Vazio = nada estava NOT VALID (já validado antes ou cadeia sem v9/v15/v16).
select tabela, constraint_nome, tipo, resultado, violadores, detalhe
  from pg_temp.v17_relatorio
 order by resultado, tabela, constraint_nome;
