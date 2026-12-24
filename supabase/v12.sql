-- HelpDesk Pro 8.3.0 — ONDA 3 (base governada, NPS/CES, fechamento de loop).
-- ORDEM no SQL Editor do Supabase:
--   schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql →
--   v9-seguranca.sql → v10.sql → v11.sql → v12.sql POR ÚLTIMO.
-- Idempotente: pode executar mais de uma vez. Não apaga dados.
-- NÃO executado automaticamente pelo app: quem roda é o dono do projeto.
--
-- O que entra:
--  1) artigos.dono / validade_em / estado (rascunho|publicado|arquivado) /
--     empresa_id (null = todas) / origem_chamado_codigo — governança da base.
--  2) buscas_sem_resultado — o que procuraram e não acharam (pública/interna).
--  3) avaliacoes_extra — NPS (0–10) e CES (1–5) além do CSAT 1–5.
--  4) tarefas_loop — nota baixa vira tarefa com responsável e prazo.
-- AutoQA e voz do cliente são cálculo local no app (lib/onda3.ts), sem tabela.

begin;

alter table public.artigos
  add column if not exists dono text not null default 'Equipe de suporte',
  add column if not exists validade_em date,
  add column if not exists estado text not null default 'publicado',
  add column if not exists empresa_id text,
  add column if not exists origem_chamado_codigo text,
  add column if not exists atualizado_em timestamptz not null default now();

do $$ begin
  alter table public.artigos add constraint artigos_estado_check
    check (estado in ('rascunho', 'publicado', 'arquivado'));
exception when duplicate_object then null; end $$;

-- Artigos que já existiam ganham validade de 6 meses para não quebrar a regra.
update public.artigos set validade_em = current_date + 180
  where estado = 'publicado' and validade_em is null;

-- Publicado exige dono e validade (a mesma regra do app).
do $$ begin
  alter table public.artigos add constraint artigos_publicado_governado
    check (estado <> 'publicado' or (length(trim(dono)) >= 2 and validade_em is not null));
exception when duplicate_object then null; end $$;

create table if not exists public.buscas_sem_resultado (
  id uuid primary key default gen_random_uuid(),
  termo text not null check (length(termo) between 3 and 120),
  origem text not null check (origem in ('publica', 'interna')),
  vezes integer not null default 1 check (vezes >= 1),
  ultima_em timestamptz not null default now(),
  unique (termo, origem)
);

create table if not exists public.avaliacoes_extra (
  id uuid primary key default gen_random_uuid(),
  chamado_id uuid not null references public.chamados (id) on delete cascade,
  nps integer check (nps between 0 and 10),
  ces integer check (ces between 1 and 5),
  comentario text not null default '' check (length(comentario) <= 2000),
  criado_em timestamptz not null default now(),
  unique (chamado_id),
  check (nps is not null or ces is not null)
);

create table if not exists public.tarefas_loop (
  -- id text: é o id que o app já gera (loop-<codigo>-<ts>), upsert idempotente.
  id text primary key check (length(id) between 1 and 100),
  chamado_id uuid not null references public.chamados (id) on delete cascade,
  responsavel text not null,
  prazo_em timestamptz not null,
  motivo text not null,
  estado text not null default 'aberta' check (estado in ('aberta', 'concluida')),
  criada_em timestamptz not null default now(),
  concluida_em timestamptz
);

alter table public.buscas_sem_resultado enable row level security;
alter table public.avaliacoes_extra enable row level security;
alter table public.tarefas_loop enable row level security;

-- Artigo governado: rascunho/arquivado e artigo de uma empresa só NÃO
-- vazam para solicitante (a policy antiga olhava só `publico`, que nasce
-- true). Técnico lê tudo; solicitante lê publicado + público + da empresa
-- dele (ou de todas). minha_empresa() vem da v6/v9.
drop policy if exists "artigos_leitura" on public.artigos;
create policy "artigos_leitura" on public.artigos
  for select to authenticated
  using (
    public.eh_tecnico()
    or (
      publico
      and estado = 'publicado'
      and (empresa_id is null or empresa_id = public.minha_empresa())
    )
  );

-- Busca sem resultado: equipe lê; quem está logado registra pela RPC abaixo
-- (incrementa de 1 em 1, sem inflar `vezes` nem ler a pauta alheia).
-- Anônimo NÃO escreve direto: a central pública sem login continua local
-- até existir Edge Function com rate limit — abrir insert anon aqui seria
-- convite a spam na pauta da base.
drop policy if exists buscas_sem_resultado_equipe on public.buscas_sem_resultado;
create policy buscas_sem_resultado_equipe on public.buscas_sem_resultado
  for all to authenticated
  using (public.eh_tecnico()) with check (public.eh_tecnico());

create or replace function public.registrar_busca_sem_resultado(p_termo text, p_origem text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_termo text := trim(coalesce(p_termo, ''));
begin
  if auth.uid() is null then
    raise exception 'Entre na conta para registrar a busca.';
  end if;
  if length(v_termo) < 3 or length(v_termo) > 120 then
    raise exception 'Termo de busca inválido.';
  end if;
  if p_origem not in ('publica', 'interna') then
    raise exception 'Origem de busca inválida.';
  end if;
  -- Solicitante não forja busca "interna" da equipe.
  if p_origem = 'interna' and not public.eh_tecnico() then
    raise exception 'Busca interna é só da equipe.';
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

-- NPS/CES: quem abriu o chamado responde (insert) e pode corrigir a própria
-- resposta (update/upsert); equipe lê. O trigger abaixo impede trocar o
-- chamado da avaliação no update — policy sozinha não compara OLD × NEW.
drop policy if exists avaliacoes_extra_leitura on public.avaliacoes_extra;
create policy avaliacoes_extra_leitura on public.avaliacoes_extra
  for select to authenticated
  using (public.eh_tecnico() or public.eh_solicitante_do_chamado(chamado_id));
drop policy if exists avaliacoes_extra_responder on public.avaliacoes_extra;
create policy avaliacoes_extra_responder on public.avaliacoes_extra
  for insert to authenticated
  with check (public.eh_solicitante_do_chamado(chamado_id));
drop policy if exists avaliacoes_extra_corrigir on public.avaliacoes_extra;
create policy avaliacoes_extra_corrigir on public.avaliacoes_extra
  for update to authenticated
  using (public.eh_solicitante_do_chamado(chamado_id))
  with check (public.eh_solicitante_do_chamado(chamado_id));

create or replace function public.blindar_avaliacao_extra_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.chamado_id <> old.chamado_id or new.id <> old.id then
    raise exception 'A avaliação não pode trocar de chamado.';
  end if;
  new.criado_em := old.criado_em;
  return new;
end;
$$;
revoke all on function public.blindar_avaliacao_extra_update() from public, anon, authenticated;
drop trigger if exists blindar_avaliacao_extra_update on public.avaliacoes_extra;
create trigger blindar_avaliacao_extra_update
  before update on public.avaliacoes_extra
  for each row execute function public.blindar_avaliacao_extra_update();

-- Tarefas de loop: equipe opera tudo. Quem avaliou mal (solicitante) só
-- CRIA a tarefa aberta do próprio chamado — é o app dele que dispara o
-- fechamento de loop ao registrar NPS/CSAT baixo; concluir é da equipe.
drop policy if exists tarefas_loop_equipe on public.tarefas_loop;
create policy tarefas_loop_equipe on public.tarefas_loop
  for all to authenticated
  using (public.eh_tecnico()) with check (public.eh_tecnico());
drop policy if exists tarefas_loop_solicitante_le on public.tarefas_loop;
create policy tarefas_loop_solicitante_le on public.tarefas_loop
  for select to authenticated
  using (public.eh_solicitante_do_chamado(chamado_id));
drop policy if exists tarefas_loop_solicitante_cria on public.tarefas_loop;
create policy tarefas_loop_solicitante_cria on public.tarefas_loop
  for insert to authenticated
  with check (
    public.eh_solicitante_do_chamado(chamado_id)
    and estado = 'aberta'
    and concluida_em is null
  );

-- Grants explícitos (RLS só é alcançada com grant; self-host não depende
-- do default do Supabase). Anon não acessa nenhuma das três.
revoke all on public.buscas_sem_resultado from anon;
revoke all on public.avaliacoes_extra from anon;
revoke all on public.tarefas_loop from anon;
grant select, insert, update, delete on public.buscas_sem_resultado to authenticated;
grant select, insert, update on public.avaliacoes_extra to authenticated;
grant select, insert, update, delete on public.tarefas_loop to authenticated;

create index if not exists idx_artigos_estado_validade on public.artigos (estado, validade_em);
create index if not exists idx_tarefas_loop_abertas on public.tarefas_loop (estado, prazo_em);

commit;
