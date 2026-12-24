-- HelpDesk Pro 8.7.0 — COMPLETUDE DO BANCO: cadastros da operação que
-- viviam só no navegador do técnico ganham tabela, RLS e índice.
-- ORDEM: ... v14.sql → v15-revisao-banco.sql → v16-completude.sql POR ÚLTIMO.
-- Idempotente e transacional. Não apaga dados. Sem custo/serviço externo:
-- webhook aqui é só configuração (sem segredo no cliente; disparo real
-- exige Edge Function futura), presença continua Realtime (sem tabela),
-- widget/busca sem login continuam locais até existir endpoint com
-- rate limit — nada disso é simulado como real.
--
-- HONESTIDADE: criar a tabela não liga a tela. A sincronização do app
-- para estas coleções é a próxima onda; até lá o app continua local e
-- avisa. O que esta migração garante é o destino certo no banco, com
-- a mesma matriz de cargos de src/lib/permissoes.ts na RLS.

begin;

-- ---------------------------------------------------------------------------
-- 1) Empresas/ITIL/plantão: FKs que faltavam + códigos por sequence
-- ---------------------------------------------------------------------------
alter table public.problemas
  add column if not exists empresa_id text references public.empresas (id) on delete set null,
  add column if not exists responsavel_id uuid references public.perfis (id) on delete set null;
alter table public.mudancas
  add column if not exists empresa_id text references public.empresas (id) on delete set null,
  add column if not exists responsavel_id uuid references public.perfis (id) on delete set null,
  add column if not exists aprovada_por_id uuid references public.perfis (id) on delete set null;
alter table public.plantoes
  add column if not exists tecnico_id uuid references public.perfis (id) on delete set null;
alter table public.tarefas_loop
  add column if not exists responsavel_id uuid references public.perfis (id) on delete set null;

create sequence if not exists public.problemas_codigo_seq start 101;
create sequence if not exists public.mudancas_codigo_seq start 201;
create sequence if not exists public.ordens_codigo_seq start 301;
revoke all on sequence public.problemas_codigo_seq from public, anon, authenticated;
revoke all on sequence public.mudancas_codigo_seq from public, anon, authenticated;
revoke all on sequence public.ordens_codigo_seq from public, anon, authenticated;

create or replace function public.gerar_codigo_problema()
returns text language sql volatile security definer set search_path = '' as $$
  select 'PB-' || nextval('public.problemas_codigo_seq')::text;
$$;
create or replace function public.gerar_codigo_mudanca()
returns text language sql volatile security definer set search_path = '' as $$
  select 'GM-' || nextval('public.mudancas_codigo_seq')::text;
$$;
create or replace function public.gerar_codigo_ordem()
returns text language sql volatile security definer set search_path = '' as $$
  select 'OS-' || nextval('public.ordens_codigo_seq')::text;
$$;
revoke all on function public.gerar_codigo_problema() from public, anon, authenticated;
revoke all on function public.gerar_codigo_mudanca() from public, anon, authenticated;
revoke all on function public.gerar_codigo_ordem() from public, anon, authenticated;

-- Código legível do servidor quando o cliente não manda (colisão de
-- máximo local entre dois técnicos deixa de existir no caminho novo).
create or replace function public.preencher_codigo_legivel()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.codigo is null or trim(new.codigo) = '' then
    new.codigo := case tg_table_name
      when 'problemas' then public.gerar_codigo_problema()
      when 'mudancas' then public.gerar_codigo_mudanca()
      when 'ordens_servico' then public.gerar_codigo_ordem()
    end;
  end if;
  return new;
end $$;
revoke all on function public.preencher_codigo_legivel() from public, anon, authenticated;
drop trigger if exists preencher_codigo_legivel on public.problemas;
create trigger preencher_codigo_legivel before insert on public.problemas
  for each row execute function public.preencher_codigo_legivel();
drop trigger if exists preencher_codigo_legivel on public.mudancas;
create trigger preencher_codigo_legivel before insert on public.mudancas
  for each row execute function public.preencher_codigo_legivel();
drop trigger if exists preencher_codigo_legivel on public.ordens_servico;
create trigger preencher_codigo_legivel before insert on public.ordens_servico
  for each row execute function public.preencher_codigo_legivel();

-- ---------------------------------------------------------------------------
-- 2) Equipes/filas e a fila atual do chamado (dado operacional central)
-- ---------------------------------------------------------------------------
create table if not exists public.equipes (
  id text primary key check (length(id) between 1 and 100),
  nome text not null check (length(trim(nome)) between 2 and 120),
  descricao text not null default '' check (length(descricao) <= 1000),
  categorias text[] not null default '{}' check (cardinality(categorias) <= 20),
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table if not exists public.equipe_membros (
  equipe_id text not null references public.equipes (id) on delete cascade,
  tecnico_id uuid not null references public.perfis (id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (equipe_id, tecnico_id)
);
create table if not exists public.chamado_equipe (
  chamado_id uuid primary key references public.chamados (id) on delete cascade,
  equipe_id text not null references public.equipes (id) on delete restrict,
  desde timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null
);
create table if not exists public.chamado_equipe_historico (
  id uuid primary key default gen_random_uuid(),
  chamado_id uuid not null references public.chamados (id) on delete cascade,
  de_equipe_id text references public.equipes (id) on delete set null,
  para_equipe_id text references public.equipes (id) on delete set null,
  por_id uuid references public.perfis (id) on delete set null,
  motivo text not null default '' check (length(motivo) <= 500),
  em timestamptz not null default now()
);
create index if not exists idx_equipe_membros_tecnico
  on public.equipe_membros (tecnico_id);
create index if not exists idx_chamado_equipe_equipe
  on public.chamado_equipe (equipe_id);
create index if not exists idx_chamado_equipe_hist_chamado
  on public.chamado_equipe_historico (chamado_id, em desc);

-- Plantão passa a apontar para equipe de verdade quando ela existir.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'plantoes_equipe_fk') then
    alter table public.plantoes add constraint plantoes_equipe_fk
      foreign key (equipe_id) references public.equipes (id) on delete restrict
      not valid;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3) Ativos e catálogo de serviços (chamado.ativo_id/servico_id ganham FK)
-- ---------------------------------------------------------------------------
create table if not exists public.ativos (
  id text primary key check (length(id) between 1 and 100),
  patrimonio text not null check (length(trim(patrimonio)) between 1 and 60),
  tipo text not null default '' check (length(tipo) <= 60),
  modelo text not null default '' check (length(modelo) <= 200),
  numero_serie text not null default '' check (length(numero_serie) <= 120),
  responsavel_id uuid references public.perfis (id) on delete set null,
  responsavel_texto text not null default '' check (length(responsavel_texto) <= 200),
  departamento text not null default '' check (length(departamento) <= 120),
  garantia_ate date,
  situacao text not null default 'em_uso'
    check (situacao in ('em_uso', 'estoque', 'manutencao', 'baixado')),
  observacao text not null default '' check (length(observacao) <= 2000),
  empresa_id text references public.empresas (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists ativos_patrimonio_unico
  on public.ativos (lower(trim(patrimonio)));
create index if not exists idx_ativos_empresa
  on public.ativos (empresa_id) where empresa_id is not null;
create index if not exists idx_ativos_responsavel
  on public.ativos (responsavel_id) where responsavel_id is not null;

create table if not exists public.servicos_catalogo (
  id text primary key check (length(id) between 1 and 100),
  nome text not null check (length(trim(nome)) between 2 and 200),
  descricao text not null default '' check (length(descricao) <= 2000),
  categoria text not null check (categoria in
    ('Windows','Microsoft 365','Impressora','Rede','Active Directory','Hardware','Segurança','Telefonia','Sistemas','Backup','Outro')),
  prioridade text not null default 'media'
    check (prioridade in ('baixa', 'media', 'alta', 'critica')),
  sla_horas numeric check (sla_horas is null or (sla_horas > 0 and sla_horas <= 720)),
  icone text not null default '' check (length(icone) <= 60),
  area text not null default 'ti' check (length(area) between 1 and 40),
  equipe_id text references public.equipes (id) on delete set null,
  campos jsonb not null default '[]'::jsonb
    check (jsonb_typeof(campos) = 'array' and jsonb_array_length(campos) <= 30
           and pg_column_size(campos) <= 20000),
  aprovacao text check (aprovacao is null or length(aprovacao) <= 60),
  ativo boolean not null default true,
  ordem integer not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists idx_servicos_catalogo_ativo_ordem
  on public.servicos_catalogo (ativo, ordem);

-- FKs do chamado/CMDB para ativo/catálogo: NOT VALID porque chamado
-- antigo pode apontar para id local ainda não cadastrado; validação
-- depois de sincronizar os cadastros (roteiro).
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'chamados_ativo_fk') then
    alter table public.chamados add constraint chamados_ativo_fk
      foreign key (ativo_id) references public.ativos (id) on delete set null not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chamados_servico_fk') then
    alter table public.chamados add constraint chamados_servico_fk
      foreign key (servico_id) references public.servicos_catalogo (id) on delete set null not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cmdb_itens_ativo_fk') then
    alter table public.cmdb_itens add constraint cmdb_itens_ativo_fk
      foreign key (ativo_id) references public.ativos (id) on delete set null not valid;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4) Macros, regras de automação e execuções (comportamento único da equipe)
-- ---------------------------------------------------------------------------
create table if not exists public.macros (
  id text primary key check (length(id) between 1 and 100),
  nome text not null check (length(trim(nome)) between 2 and 120),
  texto text not null default '' check (length(texto) <= 20000),
  acoes jsonb not null default '{}'::jsonb
    check (jsonb_typeof(acoes) = 'object' and pg_column_size(acoes) <= 10000),
  dono_id uuid references public.perfis (id) on delete cascade,
  compartilhada boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists idx_macros_dono on public.macros (dono_id);

create table if not exists public.regras_automacao (
  id text primary key check (length(id) between 1 and 100),
  nome text not null check (length(trim(nome)) between 2 and 200),
  ativa boolean not null default true,
  gatilho text not null check (length(gatilho) between 1 and 60),
  horas integer check (horas is null or horas between 0 and 8760),
  condicoes jsonb not null default '{}'::jsonb
    check (jsonb_typeof(condicoes) = 'object' and pg_column_size(condicoes) <= 20000),
  acoes jsonb not null default '{}'::jsonb
    check (jsonb_typeof(acoes) = 'object' and pg_column_size(acoes) <= 20000),
  sistema text check (sistema is null or length(sistema) <= 60),
  ordem integer not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table if not exists public.execucoes_regra (
  id uuid primary key default gen_random_uuid(),
  regra_id text references public.regras_automacao (id) on delete set null,
  regra_nome text not null check (length(regra_nome) <= 200),
  gatilho text not null check (length(gatilho) <= 60),
  chamado_id uuid references public.chamados (id) on delete cascade,
  efeitos text[] not null default '{}' check (cardinality(efeitos) <= 50),
  ignoradas text[] not null default '{}' check (cardinality(ignoradas) <= 50),
  executor_id uuid references public.perfis (id) on delete set null,
  em timestamptz not null default now()
);
create index if not exists idx_execucoes_regra_chamado
  on public.execucoes_regra (chamado_id, em desc);
create index if not exists idx_execucoes_regra_regra
  on public.execucoes_regra (regra_id, em desc);

-- ---------------------------------------------------------------------------
-- 5) Aprovações, contratos/apontamentos, caixa de e-mail
-- ---------------------------------------------------------------------------
create table if not exists public.aprovacoes (
  id uuid primary key default gen_random_uuid(),
  chamado_id uuid not null references public.chamados (id) on delete cascade,
  tipo text not null check (length(tipo) between 1 and 60),
  estado text not null default 'pendente'
    check (estado in ('pendente', 'aprovada', 'recusada', 'cancelada')),
  origem text not null default '' check (length(origem) <= 120),
  solicitante_id uuid references public.perfis (id) on delete set null,
  criada_em timestamptz not null default now(),
  decidida_em timestamptz,
  check (estado = 'pendente' or decidida_em is not null)
);
create unique index if not exists aprovacoes_pendente_unica
  on public.aprovacoes (chamado_id, tipo) where estado = 'pendente';
create index if not exists idx_aprovacoes_estado
  on public.aprovacoes (estado, criada_em);
create table if not exists public.aprovacao_etapas (
  id uuid primary key default gen_random_uuid(),
  aprovacao_id uuid not null references public.aprovacoes (id) on delete cascade,
  ordem integer not null check (ordem >= 1),
  nome text not null check (length(trim(nome)) between 1 and 120),
  estado text not null default 'pendente'
    check (estado in ('pendente', 'aprovada', 'recusada')),
  por_id uuid references public.perfis (id) on delete set null,
  em timestamptz,
  comentario text not null default '' check (length(comentario) <= 2000),
  unique (aprovacao_id, ordem),
  check (estado = 'pendente' or em is not null)
);

create table if not exists public.contratos (
  id text primary key check (length(id) between 1 and 100),
  cliente_departamento text not null check (length(trim(cliente_departamento)) between 1 and 200),
  horas_mes numeric not null check (horas_mes > 0 and horas_mes <= 10000),
  observacao text not null default '' check (length(observacao) <= 2000),
  empresa_id text references public.empresas (id) on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table if not exists public.apontamentos (
  id uuid primary key default gen_random_uuid(),
  contrato_id text references public.contratos (id) on delete set null,
  chamado_id uuid references public.chamados (id) on delete set null,
  empresa_id text references public.empresas (id) on delete set null,
  departamento text not null default '' check (length(departamento) <= 120),
  minutos integer not null check (minutos between 1 and 10080),
  tecnico_id uuid not null references public.perfis (id) on delete restrict,
  descricao text not null default '' check (length(descricao) <= 2000),
  em timestamptz not null default now()
);
create index if not exists idx_apontamentos_contrato_em
  on public.apontamentos (contrato_id, em desc);
create index if not exists idx_apontamentos_tecnico_em
  on public.apontamentos (tecnico_id, em desc);
create index if not exists idx_apontamentos_chamado
  on public.apontamentos (chamado_id) where chamado_id is not null;

create table if not exists public.caixa_email (
  id uuid primary key default gen_random_uuid(),
  nome text not null default '' check (length(nome) <= 200),
  email text not null default '' check (length(email) <= 254),
  assunto text not null default '' check (length(assunto) <= 500),
  corpo text not null default '' check (length(corpo) <= 50000),
  recebido_em timestamptz not null default now(),
  estado text not null default 'novo'
    check (estado in ('novo', 'convertido', 'anexado', 'descartado')),
  chamado_id uuid references public.chamados (id) on delete set null,
  origem_arquivo text not null default '' check (length(origem_arquivo) <= 300),
  importado_por uuid references public.perfis (id) on delete set null,
  importado_em timestamptz not null default now()
);
create index if not exists idx_caixa_email_estado
  on public.caixa_email (estado, recebido_em desc);

-- ---------------------------------------------------------------------------
-- 6) Configuração única da operação (SLA/expediente/feriados/roteamento)
-- ---------------------------------------------------------------------------
create table if not exists public.politica_sla (
  id int primary key check (id = 1),
  modo text not null default 'comercial' check (modo in ('corrido', 'comercial')),
  expediente_dias int[] not null default '{1,2,3,4,5}'
    check (cardinality(expediente_dias) between 1 and 7),
  expediente_inicio int not null default 8 check (expediente_inicio between 0 and 23),
  expediente_fim int not null default 18 check (expediente_fim between 1 and 24),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) on delete set null,
  check (expediente_fim > expediente_inicio)
);
insert into public.politica_sla (id) values (1) on conflict (id) do nothing;

create table if not exists public.feriados (
  data date not null,
  nome text not null check (length(trim(nome)) between 1 and 120),
  tipo text not null default 'nacional' check (length(tipo) <= 40),
  ativo boolean not null default true,
  primary key (data, nome)
);
create table if not exists public.sla_empresa (
  empresa_id text primary key references public.empresas (id) on delete cascade,
  horas jsonb not null default '{}'::jsonb
    check (jsonb_typeof(horas) = 'object' and pg_column_size(horas) <= 2000),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) on delete set null
);
create table if not exists public.config_onda2 (
  id int primary key check (id = 1),
  lembrete_dias int not null default 3 check (lembrete_dias between 0 and 90),
  auto_fechar_dias int not null default 7 check (auto_fechar_dias between 0 and 365),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) on delete set null,
  check (auto_fechar_dias = 0 or lembrete_dias < auto_fechar_dias)
);
insert into public.config_onda2 (id) values (1) on conflict (id) do nothing;

create table if not exists public.ola_equipe (
  equipe_id text primary key references public.equipes (id) on delete cascade,
  horas numeric not null check (horas > 0 and horas <= 720),
  atualizado_em timestamptz not null default now()
);
create table if not exists public.campos_personalizados_def (
  id text primary key check (length(id) between 1 and 100),
  rotulo text not null check (length(trim(rotulo)) between 1 and 120),
  tipo text not null default 'texto' check (tipo in ('texto', 'selecao', 'numero', 'data')),
  opcoes text[] not null default '{}' check (cardinality(opcoes) <= 100),
  ativo boolean not null default true,
  ordem integer not null default 0
);
create table if not exists public.config_roteamento (
  id int primary key check (id = 1),
  ativo boolean not null default false,
  estrategia text not null default 'rodizio'
    check (estrategia in ('rodizio', 'menor_carga', 'habilidade')),
  limite_por_tecnico int check (limite_por_tecnico is null or limite_por_tecnico between 1 and 500),
  ultimo_atribuido_id uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) on delete set null
);
insert into public.config_roteamento (id) values (1) on conflict (id) do nothing;

create table if not exists public.habilidades_tecnico (
  tecnico_id uuid not null references public.perfis (id) on delete cascade,
  categoria text not null check (categoria in
    ('Windows','Microsoft 365','Impressora','Rede','Active Directory','Hardware','Segurança','Telefonia','Sistemas','Backup','Outro')),
  primary key (tecnico_id, categoria)
);
create table if not exists public.cargos_permissoes (
  cargo_id text primary key check (length(cargo_id) between 1 and 60),
  nome text not null check (length(trim(nome)) between 1 and 120),
  descricao text not null default '' check (length(descricao) <= 1000),
  papel text not null check (papel in ('tecnico', 'solicitante')),
  permissoes text[] not null default '{}' check (cardinality(permissoes) <= 100),
  sistema boolean not null default false,
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 7) Pessoal, relatórios, webhooks (config), auditoria do app, votos
-- ---------------------------------------------------------------------------
create table if not exists public.filtros_salvos (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null references public.perfis (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 120),
  filtros jsonb not null default '{}'::jsonb
    check (jsonb_typeof(filtros) = 'object' and pg_column_size(filtros) <= 10000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists idx_filtros_salvos_dono on public.filtros_salvos (dono_id);

create table if not exists public.notificacoes_lidas (
  usuario_id uuid not null references public.perfis (id) on delete cascade,
  notificacao_id text not null check (length(notificacao_id) between 1 and 200),
  lida_em timestamptz not null default now(),
  primary key (usuario_id, notificacao_id)
);

create table if not exists public.visoes_relatorio (
  id text primary key check (length(id) between 1 and 100),
  nome text not null check (length(trim(nome)) between 1 and 200),
  blocos text[] not null default '{}' check (cardinality(blocos) <= 50),
  periodo text not null default '' check (length(periodo) <= 60),
  de date,
  ate date,
  dono_id uuid references public.perfis (id) on delete cascade,
  compartilhada boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (de is null or ate is null or ate >= de)
);

create table if not exists public.webhooks_saida (
  id text primary key check (length(id) between 1 and 100),
  nome text not null check (length(trim(nome)) between 1 and 200),
  url text not null check (url ~ '^https://[^[:space:]]+$' and length(url) <= 2000),
  eventos text[] not null default '{}' check (cardinality(eventos) <= 50),
  ativo boolean not null default false,
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now()
  -- SEM segredo aqui: segredo de webhook nunca fica em tabela legível
  -- pelo cliente. Disparo real = Edge Function + Vault (custo/decisão).
);
create table if not exists public.disparos_webhook (
  id uuid primary key default gen_random_uuid(),
  webhook_id text references public.webhooks_saida (id) on delete set null,
  evento text not null check (length(evento) <= 120),
  chamado_id uuid references public.chamados (id) on delete set null,
  resultado text not null default '' check (length(resultado) <= 500),
  status_http int check (status_http is null or status_http between 100 and 599),
  erro text check (erro is null or length(erro) <= 2000),
  em timestamptz not null default now()
);
create index if not exists idx_disparos_webhook_em
  on public.disparos_webhook (em desc);

create table if not exists public.integracoes_conectadas (
  integracao_id text primary key check (length(integracao_id) between 1 and 100),
  conectada_em timestamptz not null default now(),
  por_id uuid references public.perfis (id) on delete set null
);
create table if not exists public.registros_backup (
  id uuid primary key default gen_random_uuid(),
  em timestamptz not null default now(),
  por_id uuid references public.perfis (id) on delete set null,
  tipo text not null check (tipo in ('exportacao', 'restauracao')),
  arquivo text not null default '' check (length(arquivo) <= 300),
  chamados int not null default 0 check (chamados >= 0),
  tamanho_kb int not null default 0 check (tamanho_kb >= 0)
);
create table if not exists public.eventos_auditoria_app (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  ator_id uuid references public.perfis (id) on delete set null,
  ator_texto text not null default '' check (length(ator_texto) <= 200),
  papel text not null default '' check (length(papel) <= 60),
  acao text not null check (length(acao) between 1 and 120),
  alvo text not null default '' check (length(alvo) <= 300),
  detalhe text not null default '' check (length(detalhe) <= 2000)
);
create index if not exists idx_eventos_auditoria_app_em
  on public.eventos_auditoria_app (em desc);
create index if not exists idx_eventos_auditoria_app_ator
  on public.eventos_auditoria_app (ator_id, em desc) where ator_id is not null;

create table if not exists public.artigo_votos (
  artigo_id uuid not null references public.artigos (id) on delete cascade,
  usuario_id uuid not null references public.perfis (id) on delete cascade,
  util boolean not null,
  em timestamptz not null default now(),
  primary key (artigo_id, usuario_id)
);
create index if not exists idx_artigo_votos_artigo
  on public.artigo_votos (artigo_id);

-- ---------------------------------------------------------------------------
-- 8) RLS de tudo que nasceu aqui, pela matriz de cargos.
--    Padrões: equipe lê / gestão escreve; pessoal só dono; leitura
--    autenticada onde o solicitante precisa (catálogo, SLA, feriados,
--    definição de campos). Auditor nunca escreve.
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select * from (values
      -- tabela, leitura, cargos de escrita
      ('equipes', 'equipe', array['admin','tecnico_senior']),
      ('equipe_membros', 'equipe', array['admin','tecnico_senior']),
      ('chamado_equipe', 'equipe', array['admin','tecnico_senior','tecnico','atendente']),
      ('ativos', 'equipe', array['admin','tecnico_senior','tecnico']),
      ('regras_automacao', 'equipe', array['admin','tecnico_senior']),
      ('contratos', 'equipe', array['admin','tecnico_senior']),
      ('caixa_email', 'equipe', array['admin','tecnico_senior','tecnico','atendente']),
      ('sla_empresa', 'equipe', array['admin','tecnico_senior']),
      ('ola_equipe', 'equipe', array['admin','tecnico_senior']),
      ('habilidades_tecnico', 'equipe', array['admin','tecnico_senior']),
      ('webhooks_saida', 'gestao', array['admin','tecnico_senior']),
      ('disparos_webhook', 'gestao', array['admin','tecnico_senior']),
      ('integracoes_conectadas', 'equipe', array['admin','tecnico_senior']),
      ('registros_backup', 'gestao', array['admin','tecnico_senior']),
      ('servicos_catalogo', 'autenticado', array['admin','tecnico_senior']),
      ('politica_sla', 'autenticado', array['admin','tecnico_senior']),
      ('feriados', 'autenticado', array['admin','tecnico_senior']),
      ('config_onda2', 'equipe', array['admin','tecnico_senior']),
      ('campos_personalizados_def', 'autenticado', array['admin','tecnico_senior']),
      ('config_roteamento', 'equipe', array['admin','tecnico_senior']),
      ('cargos_permissoes', 'autenticado', array['admin'])
    ) as t(tabela, leitura, cargos)
  loop
    execute format('alter table public.%I enable row level security', r.tabela);
    execute format('revoke all on public.%I from anon', r.tabela);
    execute format('grant select, insert, update, delete on public.%I to authenticated', r.tabela);
    execute format('drop policy if exists %I_le on public.%I', r.tabela, r.tabela);
    if r.leitura = 'equipe' then
      execute format('create policy %I_le on public.%I for select to authenticated using (public.eh_tecnico())', r.tabela, r.tabela);
    elsif r.leitura = 'gestao' then
      execute format('create policy %I_le on public.%I for select to authenticated using (public.meu_cargo() in (''admin'',''tecnico_senior'',''auditor''))', r.tabela, r.tabela);
    else
      execute format('create policy %I_le on public.%I for select to authenticated using (public.conta_ativa())', r.tabela, r.tabela);
    end if;
    execute format('drop policy if exists %I_escreve on public.%I', r.tabela, r.tabela);
    execute format('create policy %I_escreve on public.%I for insert to authenticated with check (public.meu_cargo() = any (%L::text[]))', r.tabela, r.tabela, r.cargos);
    execute format('drop policy if exists %I_atualiza on public.%I', r.tabela, r.tabela);
    execute format('create policy %I_atualiza on public.%I for update to authenticated using (public.meu_cargo() = any (%L::text[])) with check (public.meu_cargo() = any (%L::text[]))', r.tabela, r.tabela, r.cargos, r.cargos);
    execute format('drop policy if exists %I_apaga on public.%I', r.tabela, r.tabela);
    execute format('create policy %I_apaga on public.%I for delete to authenticated using (public.meu_cargo() = any (%L::text[]))', r.tabela, r.tabela, r.cargos);
  end loop;
end $$;

-- Histórico de fila, execuções e auditoria do app: trilha imutável
-- (equipe/gestão lê, equipe registra, ninguém edita/apaga pela API).
alter table public.chamado_equipe_historico enable row level security;
alter table public.execucoes_regra enable row level security;
alter table public.eventos_auditoria_app enable row level security;
revoke all on public.chamado_equipe_historico from anon;
revoke all on public.execucoes_regra from anon;
revoke all on public.eventos_auditoria_app from anon;
grant select, insert on public.chamado_equipe_historico to authenticated;
grant select, insert on public.execucoes_regra to authenticated;
grant select, insert on public.eventos_auditoria_app to authenticated;
drop policy if exists chamado_equipe_historico_le on public.chamado_equipe_historico;
create policy chamado_equipe_historico_le on public.chamado_equipe_historico
  for select to authenticated using (public.eh_tecnico());
drop policy if exists chamado_equipe_historico_registra on public.chamado_equipe_historico;
create policy chamado_equipe_historico_registra on public.chamado_equipe_historico
  for insert to authenticated
  with check (public.eh_tecnico() and not public.eh_auditor()
              and (por_id is null or por_id = auth.uid()));
drop policy if exists execucoes_regra_le on public.execucoes_regra;
create policy execucoes_regra_le on public.execucoes_regra
  for select to authenticated using (public.eh_tecnico());
drop policy if exists execucoes_regra_registra on public.execucoes_regra;
create policy execucoes_regra_registra on public.execucoes_regra
  for insert to authenticated
  with check (public.eh_tecnico() and not public.eh_auditor()
              and (executor_id is null or executor_id = auth.uid()));
drop policy if exists eventos_auditoria_app_le on public.eventos_auditoria_app;
create policy eventos_auditoria_app_le on public.eventos_auditoria_app
  for select to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior', 'auditor'));
drop policy if exists eventos_auditoria_app_registra on public.eventos_auditoria_app;
create policy eventos_auditoria_app_registra on public.eventos_auditoria_app
  for insert to authenticated
  with check (public.conta_ativa() and ator_id = auth.uid());

-- Macros/visões: compartilhada a equipe lê; própria só o dono; escrita do
-- dono ou gestão. Solicitante não lê macro interna.
alter table public.macros enable row level security;
alter table public.visoes_relatorio enable row level security;
revoke all on public.macros from anon;
revoke all on public.visoes_relatorio from anon;
grant select, insert, update, delete on public.macros to authenticated;
grant select, insert, update, delete on public.visoes_relatorio to authenticated;
drop policy if exists macros_le on public.macros;
create policy macros_le on public.macros
  for select to authenticated
  using (public.eh_tecnico() and (compartilhada or dono_id = auth.uid()
         or public.meu_cargo() in ('admin', 'tecnico_senior')));
drop policy if exists macros_escreve on public.macros;
create policy macros_escreve on public.macros
  for insert to authenticated
  with check (public.eh_tecnico() and not public.eh_auditor()
              and (dono_id = auth.uid()
                   or public.meu_cargo() in ('admin', 'tecnico_senior')));
drop policy if exists macros_atualiza on public.macros;
create policy macros_atualiza on public.macros
  for update to authenticated
  using (dono_id = auth.uid() or public.meu_cargo() in ('admin', 'tecnico_senior'))
  with check (dono_id = auth.uid() or public.meu_cargo() in ('admin', 'tecnico_senior'));
drop policy if exists macros_apaga on public.macros;
create policy macros_apaga on public.macros
  for delete to authenticated
  using (dono_id = auth.uid() or public.meu_cargo() in ('admin', 'tecnico_senior'));

drop policy if exists visoes_relatorio_le on public.visoes_relatorio;
create policy visoes_relatorio_le on public.visoes_relatorio
  for select to authenticated
  using (public.eh_tecnico() and (compartilhada or dono_id = auth.uid()
         or public.meu_cargo() in ('admin', 'tecnico_senior')));
drop policy if exists visoes_relatorio_escreve on public.visoes_relatorio;
create policy visoes_relatorio_escreve on public.visoes_relatorio
  for insert to authenticated
  with check (public.eh_tecnico() and not public.eh_auditor()
              and (dono_id = auth.uid()
                   or public.meu_cargo() in ('admin', 'tecnico_senior')));
drop policy if exists visoes_relatorio_atualiza on public.visoes_relatorio;
create policy visoes_relatorio_atualiza on public.visoes_relatorio
  for update to authenticated
  using (dono_id = auth.uid() or public.meu_cargo() in ('admin', 'tecnico_senior'))
  with check (dono_id = auth.uid() or public.meu_cargo() in ('admin', 'tecnico_senior'));
drop policy if exists visoes_relatorio_apaga on public.visoes_relatorio;
create policy visoes_relatorio_apaga on public.visoes_relatorio
  for delete to authenticated
  using (dono_id = auth.uid() or public.meu_cargo() in ('admin', 'tecnico_senior'));

-- Aprovações: equipe lê tudo, solicitante lê a do próprio chamado;
-- decide gestão, nunca o próprio solicitante.
alter table public.aprovacoes enable row level security;
alter table public.aprovacao_etapas enable row level security;
revoke all on public.aprovacoes from anon;
revoke all on public.aprovacao_etapas from anon;
grant select, insert, update on public.aprovacoes to authenticated;
grant select, insert, update on public.aprovacao_etapas to authenticated;
drop policy if exists aprovacoes_le on public.aprovacoes;
create policy aprovacoes_le on public.aprovacoes
  for select to authenticated using (public.pode_ver_chamado(chamado_id));
drop policy if exists aprovacoes_cria on public.aprovacoes;
create policy aprovacoes_cria on public.aprovacoes
  for insert to authenticated
  with check (public.eh_tecnico() and not public.eh_auditor());
drop policy if exists aprovacoes_decide on public.aprovacoes;
create policy aprovacoes_decide on public.aprovacoes
  for update to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior')
         and coalesce(solicitante_id, '00000000-0000-0000-0000-000000000000'::uuid) <> auth.uid())
  with check (public.meu_cargo() in ('admin', 'tecnico_senior'));
drop policy if exists aprovacao_etapas_le on public.aprovacao_etapas;
create policy aprovacao_etapas_le on public.aprovacao_etapas
  for select to authenticated
  using (exists (select 1 from public.aprovacoes a
                  where a.id = aprovacao_id
                    and public.pode_ver_chamado(a.chamado_id)));
drop policy if exists aprovacao_etapas_cria on public.aprovacao_etapas;
create policy aprovacao_etapas_cria on public.aprovacao_etapas
  for insert to authenticated
  with check (public.eh_tecnico() and not public.eh_auditor());
drop policy if exists aprovacao_etapas_decide on public.aprovacao_etapas;
create policy aprovacao_etapas_decide on public.aprovacao_etapas
  for update to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior'))
  with check (public.meu_cargo() in ('admin', 'tecnico_senior')
              and (por_id is null or por_id = auth.uid()));

-- Apontamentos: equipe lê; técnico lança o próprio; gestão corrige/apaga.
alter table public.apontamentos enable row level security;
revoke all on public.apontamentos from anon;
grant select, insert, update, delete on public.apontamentos to authenticated;
drop policy if exists apontamentos_le on public.apontamentos;
create policy apontamentos_le on public.apontamentos
  for select to authenticated using (public.eh_tecnico());
drop policy if exists apontamentos_lanca on public.apontamentos;
create policy apontamentos_lanca on public.apontamentos
  for insert to authenticated
  with check (public.eh_tecnico() and not public.eh_auditor()
              and (tecnico_id = auth.uid()
                   or public.meu_cargo() in ('admin', 'tecnico_senior')));
drop policy if exists apontamentos_corrige on public.apontamentos;
create policy apontamentos_corrige on public.apontamentos
  for update to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior'))
  with check (public.meu_cargo() in ('admin', 'tecnico_senior'));
drop policy if exists apontamentos_apaga on public.apontamentos;
create policy apontamentos_apaga on public.apontamentos
  for delete to authenticated
  using (public.meu_cargo() in ('admin', 'tecnico_senior'));

-- Pessoal: filtro salvo, notificação lida e voto são só do dono
-- (voto: equipe lê o agregado pela contagem, sem expor quem votou
-- para solicitante; técnico lê votos para governança da base).
alter table public.filtros_salvos enable row level security;
alter table public.notificacoes_lidas enable row level security;
alter table public.artigo_votos enable row level security;
revoke all on public.filtros_salvos from anon;
revoke all on public.notificacoes_lidas from anon;
revoke all on public.artigo_votos from anon;
grant select, insert, update, delete on public.filtros_salvos to authenticated;
grant select, insert, update, delete on public.notificacoes_lidas to authenticated;
grant select, insert, update, delete on public.artigo_votos to authenticated;
drop policy if exists filtros_salvos_dono on public.filtros_salvos;
create policy filtros_salvos_dono on public.filtros_salvos
  for all to authenticated
  using (dono_id = auth.uid() and public.conta_ativa())
  with check (dono_id = auth.uid() and public.conta_ativa());
drop policy if exists notificacoes_lidas_dono on public.notificacoes_lidas;
create policy notificacoes_lidas_dono on public.notificacoes_lidas
  for all to authenticated
  using (usuario_id = auth.uid() and public.conta_ativa())
  with check (usuario_id = auth.uid() and public.conta_ativa());
drop policy if exists artigo_votos_le on public.artigo_votos;
create policy artigo_votos_le on public.artigo_votos
  for select to authenticated
  using (usuario_id = auth.uid() or public.eh_tecnico());
drop policy if exists artigo_votos_vota on public.artigo_votos;
create policy artigo_votos_vota on public.artigo_votos
  for insert to authenticated
  with check (usuario_id = auth.uid() and public.conta_ativa());
drop policy if exists artigo_votos_muda on public.artigo_votos;
create policy artigo_votos_muda on public.artigo_votos
  for update to authenticated
  using (usuario_id = auth.uid())
  with check (usuario_id = auth.uid());
drop policy if exists artigo_votos_apaga on public.artigo_votos;
create policy artigo_votos_apaga on public.artigo_votos
  for delete to authenticated using (usuario_id = auth.uid());

-- Auditoria por trigger também nas tabelas novas de cadastro.
do $$
declare
  t text;
begin
  if to_regprocedure('public.registrar_auditoria()') is not null then
    foreach t in array array[
      'equipes','equipe_membros','chamado_equipe','ativos',
      'servicos_catalogo','macros','regras_automacao','aprovacoes',
      'aprovacao_etapas','contratos','apontamentos','caixa_email',
      'politica_sla','feriados','sla_empresa','config_onda2','ola_equipe',
      'campos_personalizados_def','config_roteamento','habilidades_tecnico',
      'cargos_permissoes','visoes_relatorio','webhooks_saida',
      'integracoes_conectadas'
    ] loop
      execute format('drop trigger if exists auditar_%I on public.%I', t, t);
      execute format(
        'create trigger auditar_%I after insert or update or delete on public.%I '
        'for each row execute function public.registrar_auditoria()', t, t);
    end loop;
  end if;
end $$;

revoke truncate, references, trigger on all tables in schema public from authenticated;

commit;
