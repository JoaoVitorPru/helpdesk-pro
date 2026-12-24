-- HelpDesk Pro 8.4.0 — ONDA 4 (status público, widget/chat, CMDB, campo,
-- importação CSV). Workflow visual é leitura do motor de regras: sem tabela.
-- ORDEM no SQL Editor do Supabase:
--   schema.sql → v4.sql → v6.sql → v7.sql → v8-seguranca.sql →
--   v9-seguranca.sql → v10.sql → v11.sql → v12.sql → v13.sql POR ÚLTIMO.
-- Idempotente: pode executar mais de uma vez. Não apaga dados.
-- NÃO executado automaticamente pelo app: quem roda é o dono do projeto.
-- Até executar, esses cadastros ficam neste navegador (o app diz isso).
--
-- O que entra:
--  1) status_servicos / status_incidentes / status_historico — página de
--     status pública: leitura pública (anon) só do que é de todas as
--     empresas; escrita só de técnico.
--  2) conversas_chat / mensagens_chat — chat (central, portal e widget)
--     entre aparelhos, com RLS por dono/técnico.
--  3) cmdb_itens / cmdb_relacionamentos / cmdb_vinculos — CMDB simples.
--     Discovery automático NÃO entra: é agente/operação à parte.
--  4) ordens_servico — field service (checklist, evidências, assinatura).
--     Sem GPS/roteirização: isso é serviço pago à parte.
--  5) solicitantes_importados — cadastro vindo de CSV (não cria login).

begin;

-- 1) Página de status --------------------------------------------------------
create table if not exists public.status_servicos (
  id text primary key,
  nome text not null check (length(trim(nome)) >= 2),
  descricao text not null default '',
  estado text not null default 'operando' check (estado in ('operando', 'degradado', 'fora')),
  empresa_id text,
  atualizado_em timestamptz not null default now(),
  atualizado_por text not null default ''
);

create table if not exists public.status_incidentes (
  id text primary key,
  titulo text not null check (length(trim(titulo)) >= 4),
  mensagem text not null check (length(trim(mensagem)) >= 8),
  estado text not null default 'investigando'
    check (estado in ('investigando', 'identificado', 'monitorando', 'resolvido')),
  maior boolean not null default false,
  servico_ids text[] not null default '{}',
  vinculo_codigo text check (vinculo_codigo is null or vinculo_codigo ~ '^(CH|PB|GM)-[\w-]{1,30}$'),
  empresa_id text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  resolvido_em timestamptz,
  atualizado_por text not null default ''
);

create table if not exists public.status_historico (
  id text primary key,
  servico_id text not null references public.status_servicos (id) on delete cascade,
  servico_nome text not null,
  de text not null check (de in ('operando', 'degradado', 'fora')),
  para text not null check (para in ('operando', 'degradado', 'fora')),
  motivo text not null default '',
  em timestamptz not null default now(),
  por text not null default ''
);

-- 2) Chat entre aparelhos (central, portal e widget embutível) ---------------
create table if not exists public.conversas_chat (
  id text primary key,
  visitante text not null check (length(trim(visitante)) >= 2),
  email text not null default '',
  origem text not null check (origem in ('central', 'portal', 'widget')),
  estado text not null default 'aguardando'
    check (estado in ('aguardando', 'em_atendimento', 'encerrada')),
  tecnico text,
  visitante_id uuid references auth.users (id) on delete set null,
  chamado_codigo text,
  pedido_chamado boolean not null default false,
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now(),
  encerrada_em timestamptz
);

create table if not exists public.mensagens_chat (
  id text primary key,
  conversa_id text not null references public.conversas_chat (id) on delete cascade,
  autor text not null check (autor in ('visitante', 'tecnico', 'sistema')),
  nome text not null,
  texto text not null check (length(texto) between 1 and 20000),
  em timestamptz not null default now()
);
create index if not exists mensagens_chat_conversa_idx
  on public.mensagens_chat (conversa_id, em);

-- 3) CMDB simples --------------------------------------------------------------
create table if not exists public.cmdb_itens (
  id text primary key,
  nome text not null check (length(trim(nome)) >= 2),
  tipo text not null check (tipo in ('servico', 'sistema', 'ativo')),
  descricao text not null default '',
  responsavel text not null default '',
  criticidade text not null default 'media' check (criticidade in ('baixa', 'media', 'alta')),
  empresa_id text,
  ativo_id text
);

create table if not exists public.cmdb_relacionamentos (
  id text primary key,
  de_id text not null references public.cmdb_itens (id) on delete cascade,
  para_id text not null references public.cmdb_itens (id) on delete cascade,
  tipo text not null check (tipo in ('depende_de', 'roda_em', 'conectado_a')),
  check (de_id <> para_id),
  unique (de_id, para_id, tipo)
);

create table if not exists public.cmdb_vinculos (
  id text primary key,
  item_id text not null references public.cmdb_itens (id) on delete cascade,
  tipo text not null check (tipo in ('chamado', 'problema', 'mudanca')),
  codigo text not null check (codigo ~ '^(CH|PB|GM)-[\w-]{1,30}$')
);

-- 4) Ordens de serviço em campo -------------------------------------------------
create table if not exists public.ordens_servico (
  id text primary key,
  codigo text not null unique check (codigo ~ '^OS-[0-9]+$'),
  chamado_id text not null default '',
  chamado_codigo text not null,
  titulo text not null,
  tecnico text not null,
  local text not null default '',
  agendada_para timestamptz not null,
  estado text not null default 'agendada'
    check (estado in ('agendada', 'em_campo', 'concluida', 'cancelada')),
  checklist jsonb not null default '[]',
  evidencias jsonb not null default '[]',
  assinatura text,
  assinado_por text not null default '',
  observacao text not null default '',
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now(),
  concluida_em timestamptz,
  sincronizada_em timestamptz
);

-- 5) Solicitantes importados por CSV (cadastro; NÃO cria conta de login) --------
create table if not exists public.solicitantes_importados (
  id text primary key,
  nome text not null check (length(trim(nome)) >= 2),
  email text not null default '',
  departamento text not null default '',
  empresa_id text,
  importado_em timestamptz not null default now()
);
create unique index if not exists solicitantes_importados_email_idx
  on public.solicitantes_importados (lower(email)) where email <> '';

-- RLS ---------------------------------------------------------------------------
-- Técnico = public.eh_tecnico() (v8/v9: respeita ativo=false — técnico
-- desativado perde o acesso; NÃO recriar exists(perfis papel='tecnico'),
-- que ignorava a desativação).
alter table public.status_servicos enable row level security;
alter table public.status_incidentes enable row level security;
alter table public.status_historico enable row level security;
alter table public.conversas_chat enable row level security;
alter table public.mensagens_chat enable row level security;
alter table public.cmdb_itens enable row level security;
alter table public.cmdb_relacionamentos enable row level security;
alter table public.cmdb_vinculos enable row level security;
alter table public.ordens_servico enable row level security;
alter table public.solicitantes_importados enable row level security;

-- Status: leitura pública só do que é de todas as empresas. O histórico
-- NÃO tem empresa_id próprio: filtra pelo serviço pai (using(true) vazava
-- o histórico de serviço de uma empresa específica para anon).
drop policy if exists status_servicos_leitura_publica on public.status_servicos;
create policy status_servicos_leitura_publica on public.status_servicos
  for select to anon, authenticated using (empresa_id is null);
drop policy if exists status_incidentes_leitura_publica on public.status_incidentes;
create policy status_incidentes_leitura_publica on public.status_incidentes
  for select to anon, authenticated using (empresa_id is null);
drop policy if exists status_historico_leitura_publica on public.status_historico;
create policy status_historico_leitura_publica on public.status_historico
  for select to anon, authenticated
  using (exists (
    select 1 from public.status_servicos sv
    where sv.id = servico_id and sv.empresa_id is null
  ));

-- Solicitante logado também vê o status da própria empresa (aviso no app).
drop policy if exists status_servicos_leitura_empresa on public.status_servicos;
create policy status_servicos_leitura_empresa on public.status_servicos
  for select to authenticated
  using (empresa_id is not null and empresa_id = public.minha_empresa());
drop policy if exists status_incidentes_leitura_empresa on public.status_incidentes;
create policy status_incidentes_leitura_empresa on public.status_incidentes
  for select to authenticated
  using (empresa_id is not null and empresa_id = public.minha_empresa());
drop policy if exists status_historico_leitura_empresa on public.status_historico;
create policy status_historico_leitura_empresa on public.status_historico
  for select to authenticated
  using (exists (
    select 1 from public.status_servicos sv
    where sv.id = servico_id
      and sv.empresa_id is not null
      and sv.empresa_id = public.minha_empresa()
  ));

-- Escrita e leitura completa: só técnico autenticado e ativo.
do $$
declare
  t text;
begin
  foreach t in array array[
    'status_servicos', 'status_incidentes', 'status_historico',
    'cmdb_itens', 'cmdb_relacionamentos', 'cmdb_vinculos',
    'ordens_servico', 'solicitantes_importados'
  ] loop
    execute format('drop policy if exists %I_tecnico_tudo on public.%I', t, t);
    execute format(
      'create policy %I_tecnico_tudo on public.%I for all to authenticated '
      'using (public.eh_tecnico()) with check (public.eh_tecnico())',
      t, t
    );
  end loop;
end $$;

-- Chat: visitante LOGADO vê e cria as próprias conversas; técnico vê e
-- responde todas. Visitante sem login (widget/central pública) continua
-- local até existir uma Edge Function pública com rate limit — não abrir
-- insert anônimo aqui. Mensagem é imutável (sem update/delete) e o autor
-- não se forja: dono só grava 'visitante'/'sistema', técnico só
-- 'tecnico'/'sistema'.
drop policy if exists conversas_chat_dono_ou_tecnico on public.conversas_chat;
drop policy if exists conversas_chat_leitura on public.conversas_chat;
create policy conversas_chat_leitura on public.conversas_chat
  for select to authenticated
  using (visitante_id = auth.uid() or public.eh_tecnico());
drop policy if exists conversas_chat_criacao on public.conversas_chat;
create policy conversas_chat_criacao on public.conversas_chat
  for insert to authenticated
  with check (visitante_id = auth.uid());
drop policy if exists conversas_chat_atualizacao on public.conversas_chat;
create policy conversas_chat_atualizacao on public.conversas_chat
  for update to authenticated
  using (visitante_id = auth.uid() or public.eh_tecnico())
  with check (visitante_id = auth.uid() or public.eh_tecnico());

drop policy if exists mensagens_chat_dono_ou_tecnico on public.mensagens_chat;
drop policy if exists mensagens_chat_leitura on public.mensagens_chat;
create policy mensagens_chat_leitura on public.mensagens_chat
  for select to authenticated
  using (exists (
    select 1 from public.conversas_chat c
    where c.id = conversa_id
      and (c.visitante_id = auth.uid() or public.eh_tecnico())
  ));
drop policy if exists mensagens_chat_criacao on public.mensagens_chat;
create policy mensagens_chat_criacao on public.mensagens_chat
  for insert to authenticated
  with check (exists (
    select 1 from public.conversas_chat c
    where c.id = conversa_id
      and (
        (c.visitante_id = auth.uid() and autor in ('visitante', 'sistema'))
        or (public.eh_tecnico() and autor in ('tecnico', 'sistema'))
      )
  ));

-- Grants explícitos: RLS só é alcançada com grant (self-host não depende
-- do default do Supabase). Anon só lê o status público; o resto é
-- authenticated, e quem barra é a RLS acima.
revoke all on public.status_servicos from anon;
revoke all on public.status_incidentes from anon;
revoke all on public.status_historico from anon;
grant select on public.status_servicos to anon;
grant select on public.status_incidentes to anon;
grant select on public.status_historico to anon;
revoke all on public.conversas_chat from anon;
revoke all on public.mensagens_chat from anon;
revoke all on public.cmdb_itens from anon;
revoke all on public.cmdb_relacionamentos from anon;
revoke all on public.cmdb_vinculos from anon;
revoke all on public.ordens_servico from anon;
revoke all on public.solicitantes_importados from anon;
grant select, insert, update, delete on public.status_servicos to authenticated;
grant select, insert, update, delete on public.status_incidentes to authenticated;
grant select, insert, update, delete on public.status_historico to authenticated;
grant select, insert, update on public.conversas_chat to authenticated;
grant select, insert on public.mensagens_chat to authenticated;
grant select, insert, update, delete on public.cmdb_itens to authenticated;
grant select, insert, update, delete on public.cmdb_relacionamentos to authenticated;
grant select, insert, update, delete on public.cmdb_vinculos to authenticated;
grant select, insert, update, delete on public.ordens_servico to authenticated;
grant select, insert, update, delete on public.solicitantes_importados to authenticated;

commit;
