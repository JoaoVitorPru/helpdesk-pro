// Harness do banco: roda a cadeia SQL inteira num Postgres real local
// (PGlite/WASM), duas vezes (idempotência), e verifica RLS por papel.
// Uso: npm run test:banco
// Stubs mínimos de plataforma Supabase: roles anon/authenticated, schemas
// auth/storage, auth.uid() por GUC de teste, publication supabase_realtime.
// NÃO valida PostgREST/Realtime/Storage reais nem o projeto publicado.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const CADEIA = [
  'schema.sql', 'v4.sql', 'v6.sql', 'v7.sql', 'v8-seguranca.sql',
  'v9-seguranca.sql', 'v10.sql', 'v11.sql', 'v12.sql', 'v13.sql',
  'v14.sql', 'v15-revisao-banco.sql', 'v16-completude.sql',
];

const db = new PGlite();
let passaram = 0;
const falhas = [];
function ok(nome, cond, detalhe = '') {
  if (cond) { passaram++; console.log(`  ok  ${nome}`); }
  else { falhas.push(nome); console.log(`FALHA ${nome} ${detalhe}`); }
}
async function q(sql, params) {
  const r = await db.query(sql, params);
  return r.rows;
}
async function tentar(sql) {
  try { await db.exec(sql); return null; } catch (e) { return e; }
}
async function como(uid, sql) {
  await db.exec(`select set_config('test.uid', '${uid ?? ''}', false); set role authenticated;`);
  try {
    const r = await db.query(sql);
    return { rows: r.rows, erro: null };
  } catch (e) {
    return { rows: [], erro: e };
  } finally {
    await db.exec('reset role;');
  }
}
async function comoAnon(sql) {
  await db.exec(`select set_config('test.uid', '', false); set role anon;`);
  try {
    const r = await db.query(sql);
    return { rows: r.rows, erro: null };
  } catch (e) {
    return { rows: [], erro: e };
  } finally {
    await db.exec('reset role;');
  }
}

// --- Stubs de plataforma ---------------------------------------------------
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create schema storage;
  create table auth.users (
    id uuid primary key,
    email text,
    email_confirmed_at timestamptz,
    raw_user_meta_data jsonb not null default '{}'::jsonb
  );
  create or replace function auth.uid() returns uuid
  language sql stable as $$
    select nullif(current_setting('test.uid', true), '')::uuid
  $$;
  create table storage.buckets (
    id text primary key, name text, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text, name text, owner uuid,
    created_at timestamptz not null default now()
  );
  alter table storage.objects enable row level security;
  create or replace function storage.foldername(p text) returns text[]
  language sql immutable as $$
    select string_to_array(regexp_replace(p, '/[^/]*$', ''), '/')
  $$;
  create publication supabase_realtime;
  grant usage on schema public, auth, storage to anon, authenticated;
  grant select, insert, update, delete on storage.objects to authenticated;
  grant select on storage.buckets to anon, authenticated;
`);

// --- Cadeia duas vezes ------------------------------------------------------
for (const rodada of [1, 2]) {
  for (const arquivo of CADEIA) {
    const sql = readFileSync(join(raiz, 'supabase', arquivo), 'utf8');
    const erro = await tentar(sql);
    ok(`rodada ${rodada}: ${arquivo}`, !erro, erro ? String(erro.message).slice(0, 300) : '');
    if (erro) { console.error(erro); process.exit(1); }
  }
}

// Seed de artigos depois da cadeia (regressão: seed pós-v12 quebrava por
// validade_em nula; v15 pôs default — aqui provamos que roda).
{
  const seed = readFileSync(join(raiz, 'supabase', 'seed.sql'), 'utf8');
  const erro = await tentar(seed);
  ok('seed.sql depois da cadeia inteira', !erro, erro ? String(erro.message).slice(0, 200) : '');
  const [{ n }] = await q('select count(*)::int n from public.artigos');
  ok('seed criou artigos', n >= 40, `n=${n}`);
}

// --- Inventário -------------------------------------------------------------
const tabelas = await q(
  `select tablename from pg_tables where schemaname='public' order by 1`);
console.log(`  tabelas public: ${tabelas.length}`);
ok('pelo menos 55 tabelas', tabelas.length >= 55, `${tabelas.length}`);
const semRls = await q(
  `select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`);
ok('RLS ligado em todas as tabelas', semRls.length === 0, JSON.stringify(semRls));
const permissivas = await q(
  `select tablename, policyname from pg_policies
    where schemaname='public' and (qual='true' or with_check='true')`);
ok('nenhuma policy using/with check (true)', permissivas.length === 0, JSON.stringify(permissivas));
const anonGrants = await q(
  `select table_name, privilege_type from information_schema.role_table_grants
    where grantee='anon' and table_schema='public' order by 1,2`);
ok('anon só SELECT nas 3 de status',
  anonGrants.length === 3 && anonGrants.every((g) => g.privilege_type === 'SELECT'),
  JSON.stringify(anonGrants));

// --- Pessoas ----------------------------------------------------------------
const U = {
  admin: '11111111-1111-1111-1111-111111111111',
  tecnico: '22222222-2222-2222-2222-222222222222',
  atendente: '33333333-3333-3333-3333-333333333333',
  auditor: '44444444-4444-4444-4444-444444444444',
  desativado: '55555555-5555-5555-5555-555555555555',
  solA: '66666666-6666-6666-6666-666666666666',
  solB: '77777777-7777-7777-7777-777777777777',
};
await db.exec(`
  insert into public.empresas (id, nome) values ('emp-a','Empresa A'), ('emp-b','Empresa B')
  on conflict (id) do nothing;
  insert into auth.users (id, email) values
    ('${U.admin}','admin@teste'), ('${U.tecnico}','tec@teste'),
    ('${U.atendente}','at@teste'), ('${U.auditor}','au@teste'),
    ('${U.desativado}','de@teste'), ('${U.solA}','a@teste'), ('${U.solB}','b@teste');
  update public.perfis set papel='tecnico', cargo='admin' where id='${U.admin}';
  update public.perfis set papel='tecnico', cargo='tecnico' where id='${U.tecnico}';
  update public.perfis set papel='tecnico', cargo='atendente' where id='${U.atendente}';
  update public.perfis set papel='tecnico', cargo='auditor' where id='${U.auditor}';
  update public.perfis set papel='tecnico', cargo='tecnico_senior', ativo=false where id='${U.desativado}';
  update public.perfis set empresa_id='emp-a' where id='${U.solA}';
  update public.perfis set empresa_id='emp-b' where id='${U.solB}';
`);

// Chamado do solicitante A (como ele, pela policy+trigger reais)
let r = await como(U.solA, `
  insert into public.chamados (titulo, descricao, categoria, solicitante_id, status, pai_id)
  values ('Impressora nao imprime', 'A impressora do financeiro parou de imprimir hoje cedo.',
          'Impressora', '${U.solA}', 'resolvido', '${U.solB}')
  returning id, codigo, status, pai_id, empresa_id`);
ok('solicitante cria chamado (status/pai forçados pelo trigger)',
  !r.erro && r.rows[0].status === 'aberto' && r.rows[0].pai_id === null
  && r.rows[0].empresa_id === 'emp-a', r.erro?.message ?? JSON.stringify(r.rows));
const chamadoA = r.rows[0].id;

// Regressão 28/12/2026 (conta real do dono): técnico/admin abrindo chamado
// com empresa fictícia da demo ('emp-vetor') morre na FK — o trigger só
// reescreve empresa_id para não-técnico. O cliente agora manda null quando
// a empresa não existe na tabela (empresaReal); aqui fica a prova do banco.
r = await como(U.admin, `
  insert into public.chamados (titulo, descricao, categoria, prioridade, departamento, solicitante_id, empresa_id)
  values ('Internet caindo toda hora', 'A internet cai toda hora desde ontem de manha.',
          'Rede', 'media', 'Administrativo', '${U.admin}', 'emp-vetor')
  returning id`);
ok('técnico com empresa fictícia da demo viola a FK (causa do toast genérico)',
  !!r.erro && r.erro.code === '23503', r.erro?.message ?? JSON.stringify(r.rows));
r = await como(U.admin, `
  insert into public.chamados (titulo, descricao, categoria, prioridade, departamento, solicitante_id, empresa_id)
  values ('Internet caindo toda hora', 'A internet cai toda hora desde ontem de manha.',
          'Rede', 'media', 'Administrativo', '${U.admin}', null)
  returning id, empresa_id`);
ok('técnico sem empresa (null) abre chamado na conta real',
  !r.erro && r.rows[0].empresa_id === null, r.erro?.message ?? JSON.stringify(r.rows));

r = await como(U.solB, `select id from public.chamados where id='${chamadoA}'`);
ok('outro solicitante não lê chamado alheio', !r.erro && r.rows.length === 0);
r = await como(U.solB, `insert into public.anexos (chamado_id, nome, url)
  values ('${chamadoA}', 'x.png', '${U.solB}/x.png')`);
ok('outro solicitante não injeta anexo (policy legada morta)', !!r.erro);
r = await como(U.solB, `insert into public.historico (chamado_id, descricao)
  values ('${chamadoA}', 'forjado')`);
ok('outro solicitante não forja histórico', !!r.erro);
r = await como(U.solA, `select id from public.perfis where id='${U.solB}'`);
ok('solicitante não enumera outro solicitante', !r.erro && r.rows.length === 0);

// Nota interna
r = await como(U.tecnico, `insert into public.comentarios (chamado_id, autor_id, texto, interna)
  values ('${chamadoA}', '${U.tecnico}', 'nota interna da equipe', true) returning id`);
ok('técnico cria nota interna', !r.erro, r.erro?.message);
r = await como(U.solA, `select id from public.comentarios where chamado_id='${chamadoA}' and interna`);
ok('solicitante não lê nota interna', !r.erro && r.rows.length === 0);
r = await como(U.auditor, `insert into public.comentarios (chamado_id, autor_id, texto)
  values ('${chamadoA}', '${U.auditor}', 'auditor escrevendo')`);
ok('auditor não comenta', !!r.erro);

// Auditor/atendente nas tabelas v12–v16
r = await como(U.auditor, `insert into public.status_servicos (id, nome) values ('svc-x','X')`);
ok('auditor não escreve status público', !!r.erro);
r = await como(U.atendente, `insert into public.status_servicos (id, nome) values ('svc-x','X')`);
ok('atendente não publica status (matriz)', !!r.erro);
r = await como(U.admin, `insert into public.status_servicos (id, nome) values ('svc-x','Servico X') returning id`);
ok('admin escreve status', !r.erro, r.erro?.message);
r = await comoAnon(`select id from public.status_servicos where id='svc-x'`);
ok('anon lê status público', !r.erro && r.rows.length === 1);
r = await como(U.tecnico, `insert into public.cmdb_itens (id, nome, tipo) values ('cmdb-1','Servidor','ativo') returning id`);
ok('técnico escreve CMDB', !r.erro, r.erro?.message);
r = await como(U.auditor, `delete from public.cmdb_itens where id='cmdb-1' returning id`);
ok('auditor não apaga CMDB', !!r.erro || r.rows.length === 0);
r = await como(U.atendente, `insert into public.cmdb_itens (id, nome, tipo) values ('cmdb-2','Y','ativo')`);
ok('atendente não escreve CMDB (matriz)', !!r.erro);
r = await como(U.tecnico, `update public.politica_retencao set meses=12 where id=1 returning id`);
ok('técnico comum não altera retenção LGPD', !!r.erro || r.rows.length === 0);
r = await como(U.admin, `update public.politica_retencao set meses=12 where id=1 returning meses`);
ok('admin altera retenção', !r.erro && r.rows[0]?.meses === 12, r.erro?.message);

// Desativado (sênior desligado) perde cargo e escrita
r = await como(U.desativado, `insert into public.empresas (id, nome) values ('emp-x','X')`);
ok('sênior desativado não escreve empresa', !!r.erro);
r = await como(U.desativado, `select id from public.chamados`);
ok('técnico desativado não lê fila', !r.erro && r.rows.length === 0, JSON.stringify(r.rows));
r = await como(U.desativado, `select id from public.auditoria limit 1`);
ok('desativado não lê auditoria', !r.erro && r.rows.length === 0);

// Mudança não nasce aprovada
r = await como(U.tecnico, `insert into public.mudancas
  (id, codigo, titulo, janela_inicio, janela_fim, status, aprovada_por)
  values ('gm-1','', 'Trocar switch', now(), now()+interval '2 hours', 'aprovada', 'Admin')
  returning codigo, status, aprovada_por`);
ok('mudança de técnico não nasce aprovada e ganha código do servidor',
  !r.erro && r.rows[0].status === 'aguardando_aprovacao'
  && r.rows[0].aprovada_por === null && /^GM-\d+$/.test(r.rows[0].codigo),
  r.erro?.message ?? JSON.stringify(r.rows));

// aguardando_solicitante → resolvido carimba resolvido_em e conta
await como(U.tecnico, `update public.chamados set status='aguardando_solicitante' where id='${chamadoA}'`);
r = await como(U.tecnico, `update public.chamados set status='resolvido' where id='${chamadoA}'
  returning resolvido_em, resolucoes`);
ok('pausa→resolvido carimba resolvido_em e conta resolução',
  !r.erro && r.rows[0].resolvido_em !== null && r.rows[0].resolucoes === 1,
  r.erro?.message ?? JSON.stringify(r.rows));

// Avaliação só do dono, chamado resolvido
r = await como(U.solB, `insert into public.avaliacoes_extra (chamado_id, nps) values ('${chamadoA}', 10)`);
ok('outro solicitante não avalia', !!r.erro);
r = await como(U.solA, `insert into public.avaliacoes_extra (chamado_id, nps) values ('${chamadoA}', 9) returning id`);
ok('dono avalia chamado resolvido', !r.erro, r.erro?.message);

// Chat: dono não forja técnico nem reabre encerrada
r = await como(U.solA, `insert into public.conversas_chat (id, visitante, origem, estado, tecnico)
  values ('conv-1','Sol A','portal','em_atendimento','Tecnico Forjado')
  returning estado, tecnico, visitante_id`);
ok('conversa nasce aguardando, sem técnico forjado',
  !r.erro && r.rows[0].estado === 'aguardando' && r.rows[0].tecnico === null,
  r.erro?.message ?? JSON.stringify(r.rows));
r = await como(U.auditor, `insert into public.mensagens_chat (id, conversa_id, autor, nome, texto)
  values ('msg-au','conv-1','tecnico','Auditor','oi')`);
ok('auditor não responde chat', !!r.erro);

// Completude v16: equipe/fila/ativo/catálogo/macro pessoal/aprovação
r = await como(U.tecnico, `insert into public.equipes (id, nome) values ('eq-1','Suporte N1')`);
ok('técnico comum não cria equipe (gestão)', !!r.erro);
r = await como(U.admin, `insert into public.equipes (id, nome) values ('eq-1','Suporte N1') returning id`);
ok('admin cria equipe', !r.erro, r.erro?.message);
r = await como(U.atendente, `insert into public.chamado_equipe (chamado_id, equipe_id)
  values ('${chamadoA}', 'eq-1') returning chamado_id`);
ok('atendente atribui fila do chamado', !r.erro, r.erro?.message);
r = await como(U.solA, `select * from public.chamado_equipe`);
ok('solicitante não lê fila interna', !r.erro && r.rows.length === 0);
r = await como(U.solA, `select id from public.servicos_catalogo limit 1`);
ok('solicitante lê catálogo (autenticado)', !r.erro);
r = await como(U.tecnico, `insert into public.macros (id, nome, texto, dono_id)
  values ('macro-1','Saudação','Olá!', '${U.tecnico}') returning id`);
ok('técnico cria macro própria', !r.erro, r.erro?.message);
r = await como(U.atendente, `select id from public.macros where id='macro-1'`);
ok('macro pessoal não vaza para colega', !r.erro && r.rows.length === 0);
r = await como(U.solA, `insert into public.filtros_salvos (dono_id, nome) values ('${U.solB}','alheio')`);
ok('filtro salvo só do dono', !!r.erro);
r = await como(U.solA, `insert into public.eventos_auditoria_app (ator_id, acao)
  values ('${U.solB}', 'forjar')`);
ok('evento de auditoria do app não forja ator', !!r.erro);

// Auditoria por trigger nas tabelas novas
const [{ n: nAud }] = await q(
  `select count(*)::int n from public.auditoria where tabela in ('status_servicos','cmdb_itens','equipes')`);
ok('auditoria registra tabelas v13/v16', nAud >= 3, `n=${nAud}`);

// Anon fora do status não lê nada
r = await comoAnon(`select id from public.chamados limit 1`);
ok('anon não lê chamados', !!r.erro);
r = await comoAnon(`select id from public.artigos limit 1`);
ok('anon não lê artigos direto (central usa app)', !!r.erro);

// --- Onda 2: constraints NOT VALID (v9 §7 + v15 §9 + v16) -------------------
// Inventário exato da cadeia, dados representativos nos limites que o app
// gera (seed/demo/sync), um violador rejeitado por constraint e a v17
// validando tudo — inclusive com violador antigo isolado sem travar as
// demais. Superusuário local (auth.uid() nulo = caminho SQL Editor).
await db.exec(`select set_config('test.uid', '', false); reset role;`);
const ESPERADAS_NOT_VALID = [
  'anexos_url_formato', 'artigos_categoria_palavras_teto',
  'chamados_ativo_fk', 'chamados_campos_personalizados_teto',
  'chamados_campos_servico_lista', 'chamados_codigo_formato',
  'chamados_datas_coerentes', 'chamados_departamento_teto',
  'chamados_pai_mesclado_distintos', 'chamados_resolvido_em_coerente',
  'chamados_servico_fk', 'chamados_triagem_teto', 'cmdb_itens_ativo_fk',
  'cmdb_itens_id_teto', 'cmdb_relacionamentos_id_teto',
  'cmdb_vinculos_id_teto', 'comentarios_mencoes_teto',
  'conversas_chat_id_teto', 'conversas_encerramento_coerente',
  'empresas_id_teto', 'empresas_segmento_cidade_teto',
  'incidentes_resolucao_coerente', 'incidentes_servicos_teto',
  'mensagens_chat_id_teto', 'mudancas_aprovacao_coerente',
  'mudancas_id_teto', 'mudancas_responsavel_array_teto',
  'ordens_assinatura_teto', 'ordens_conclusao_coerente',
  'ordens_jsonb_forma', 'ordens_servico_id_teto',
  'plantoes_equipe_fk', 'plantoes_id_teto', 'plantoes_texto_teto',
  'problemas_fechamento_coerente', 'problemas_id_teto',
  'problemas_responsavel_array_teto', 'solicitantes_importados_id_teto',
  'status_historico_id_teto', 'status_incidentes_id_teto',
  'status_servicos_id_teto', 'tarefas_loop_conclusao_coerente',
].sort();
async function naoValidadas() {
  const rows = await q(
    `select c.conname from pg_constraint c
       join pg_class rel on rel.oid = c.conrelid
       join pg_namespace n on n.oid = rel.relnamespace
      where n.nspname = 'public' and not c.convalidated order by 1`);
  return rows.map((x) => x.conname);
}
const inventario = await naoValidadas();
ok('onda2: inventário NOT VALID da cadeia é exatamente 42',
  JSON.stringify(inventario) === JSON.stringify(ESPERADAS_NOT_VALID),
  JSON.stringify(inventario));

// Dados representativos nos limites (o que demo/seed/sync geram, no teto).
const id100 = (p) => (p + 'x'.repeat(100)).slice(0, 100);
const erroSeed = await tentar(`
  update public.empresas set segmento = repeat('s', 200),
    cidade = repeat('c', 200) where id = 'emp-a';
  insert into public.empresas (id, nome) values ('${id100('emp-')}', 'Empresa Limite');
  insert into public.ativos (id, patrimonio) values ('ativo-1', 'PAT-001');
  insert into public.servicos_catalogo (id, nome, categoria)
    values ('svc-cat-1', 'Suporte Windows', 'Windows');
  insert into public.cmdb_itens (id, nome, tipo, ativo_id)
    values ('${id100('cmdb-')}', 'Notebook do financeiro', 'ativo', 'ativo-1'),
           ('cmdb-2', 'Servidor de arquivos', 'sistema', null);
  insert into public.cmdb_relacionamentos (id, de_id, para_id, tipo)
    values ('${id100('rel-')}', '${id100('cmdb-')}', 'cmdb-2', 'conectado_a');
  insert into public.cmdb_vinculos (id, item_id, tipo, codigo)
    values ('${id100('vinc-')}', 'cmdb-2', 'chamado', 'CH-1001');
  insert into public.problemas
    (id, codigo, titulo, status, responsavel, chamados, fechado_em)
    values ('${id100('pb-')}', 'PB-901', 'Rede lenta recorrente', 'fechado',
            repeat('r', 200),
            (select array_agg('CH-' || g) from generate_series(1, 500) g),
            now());
  insert into public.mudancas
    (id, codigo, titulo, status, responsavel, janela_inicio, janela_fim,
     vinculos, aprovada_por, aprovada_em, comentario_aprovacao)
    values ('${id100('gm-')}', 'GM-901', 'Trocar switch do andar', 'aprovada',
            repeat('r', 200), now(), now() + interval '2 hours',
            (select array_agg('CH-' || g) from generate_series(1, 500) g),
            'Admin', now(), repeat('a', 5000));
  insert into public.plantoes (id, tecnico, equipe_id, inicio, fim, observacao)
    values ('${id100('plantao-')}', repeat('t', 200), 'eq-1',
            now(), now() + interval '8 hours', repeat('o', 5000));
  insert into public.status_servicos (id, nome)
    values ('${id100('svc-')}', 'Servico Limite');
  insert into public.status_incidentes
    (id, titulo, mensagem, estado, servico_ids, resolvido_em)
    values ('${id100('inc-')}', 'Instabilidade na rede',
            'Rede instavel no andar inteiro.', 'resolvido',
            (select array_agg('svc-' || g) from generate_series(1, 100) g),
            now());
  insert into public.status_historico (id, servico_id, servico_nome, de, para)
    values ('${id100('hist-')}', 'svc-x', 'Servico X', 'operando', 'degradado');
  insert into public.conversas_chat (id, visitante, origem, estado, encerrada_em)
    values ('${id100('conv-')}', 'Visitante Limite', 'portal', 'encerrada', now());
  insert into public.mensagens_chat (id, conversa_id, autor, nome, texto)
    values ('${id100('msg-')}', 'conv-1', 'visitante', 'Sol A', 'Ola, preciso de ajuda.');
  insert into public.ordens_servico
    (id, codigo, chamado_codigo, titulo, tecnico, agendada_para, estado,
     checklist, evidencias, assinatura, concluida_em)
    values ('${id100('os-')}', 'OS-901', 'CH-1001', 'Trocar toner', 'Tecnico',
            now(), 'concluida',
            (select jsonb_agg(jsonb_build_object('id', 'ck-' || g, 'feito', true))
               from generate_series(1, 50) g),
            (select jsonb_agg(jsonb_build_object('id', 'ev-' || g))
               from generate_series(1, 20) g),
            repeat('a', 200000), now());
  insert into public.solicitantes_importados (id, nome)
    values ('${id100('sol-')}', 'Solicitante Importado');
  insert into public.tarefas_loop
    (id, chamado_id, responsavel, prazo_em, motivo, estado, concluida_em)
    values ('loop-limite-1', '${chamadoA}', 'Tecnico', now(),
            'NPS baixo', 'concluida', now());
  insert into public.artigos (titulo, categoria, conteudo, palavras_chave)
    values ('Artigo limite', repeat('c', 100), 'Conteudo do artigo limite.',
            (select array_agg('palavra-' || g) from generate_series(1, 50) g));
  insert into public.anexos (chamado_id, nome, url)
    values ('${chamadoA}', 'foto.jpg', '${U.solA}/foto.jpg');
  insert into public.comentarios (chamado_id, autor_id, texto, mencoes)
    values ('${chamadoA}', '${U.tecnico}', 'Nota com mencoes no teto.',
            (select array_agg('Pessoa ' || g) from generate_series(1, 20) g));
`);
ok('onda2: dados representativos nos limites entram', !erroSeed,
  erroSeed ? String(erroSeed.message).slice(0, 300) : '');
const [chamadoLimite] = await q(`
  insert into public.chamados
    (titulo, descricao, categoria, solicitante_id, departamento, status,
     resolvido_em, ativo_id, servico_id, campos_servico, triagem,
     campos_personalizados)
  values ('Notebook nao liga de manha',
          'O notebook do financeiro nao liga desde cedo hoje.',
          'Hardware', '${U.solA}', repeat('d', 200), 'fechado', now(),
          'ativo-1', 'svc-cat-1',
          (select jsonb_agg(jsonb_build_object('campo', 'c' || g, 'valor', 'v'))
             from generate_series(1, 50) g),
          jsonb_build_object('resumo', repeat('t', 4000)),
          jsonb_build_object('campo', repeat('p', 9000)))
  returning id`);
await db.exec(
  `update public.chamados set pai_id = '${chamadoA}' where id = '${chamadoLimite.id}';`);
ok('onda2: chamado fechado com ativo/servico/campos nos limites entra',
  !!chamadoLimite.id);

// Um violador por constraint: linha nova é rejeitada nomeando a constraint.
const id101 = (p) => (p + 'x'.repeat(101)).slice(0, 101);
const NEGATIVAS = [
  ['empresas_segmento_cidade_teto',
   `update public.empresas set segmento = repeat('s', 201) where id = 'emp-b'`],
  ['problemas_responsavel_array_teto',
   `insert into public.problemas (id, codigo, titulo, responsavel)
    values ('pb-neg', 'PB-902', 'Problema negativo', repeat('r', 201))`],
  ['mudancas_responsavel_array_teto',
   `insert into public.mudancas (id, codigo, titulo, janela_inicio, janela_fim, comentario_aprovacao)
    values ('gm-neg', 'GM-902', 'Mudanca negativa', now(), now() + interval '1 hour', repeat('a', 5001))`],
  ['plantoes_texto_teto',
   `insert into public.plantoes (id, tecnico, equipe_id, inicio, fim, observacao)
    values ('plantao-neg', 'Tecnico', 'eq-1', now(), now() + interval '1 hour', repeat('o', 5001))`],
  ['artigos_categoria_palavras_teto',
   `insert into public.artigos (titulo, categoria, conteudo)
    values ('Artigo negativo', repeat('c', 101), 'Conteudo.')`],
  ['anexos_url_formato',
   `insert into public.anexos (chamado_id, nome, url)
    values ('${chamadoA}', 'x.png', 'https://exemplo.com/x.png')`],
  ['chamados_departamento_teto',
   `update public.chamados set departamento = repeat('d', 201) where id = '${chamadoA}'`],
  ['chamados_resolvido_em_coerente',
   `update public.chamados set status = 'aberto' where id = '${chamadoA}'`],
  ['chamados_datas_coerentes',
   `update public.chamados set atualizado_em = criado_em - interval '1 day' where id = '${chamadoA}'`],
  ['chamados_codigo_formato',
   `insert into public.chamados (codigo, titulo, descricao, categoria, solicitante_id)
    values ('XX-1', 'Chamado codigo errado', 'Descricao longa o bastante aqui.', 'Rede', '${U.solA}')`],
  ['chamados_campos_servico_lista',
   `update public.chamados set campos_servico =
      (select jsonb_agg(g) from generate_series(1, 51) g) where id = '${chamadoA}'`],
  ['chamados_triagem_teto',
   `update public.chamados set triagem = jsonb_build_object('resumo', repeat('t', 6000)) where id = '${chamadoA}'`],
  ['chamados_campos_personalizados_teto',
   `update public.chamados set campos_personalizados = jsonb_build_object('campo', repeat('p', 11000)) where id = '${chamadoA}'`],
  ['chamados_pai_mesclado_distintos',
   `update public.chamados set mesclado_em_id = '${chamadoA}' where id = '${chamadoLimite.id}'`],
  ['comentarios_mencoes_teto',
   `insert into public.comentarios (chamado_id, autor_id, texto, mencoes)
    values ('${chamadoA}', '${U.tecnico}', 'Mencoes demais.',
            (select array_agg('Pessoa ' || g) from generate_series(1, 21) g))`],
  ['tarefas_loop_conclusao_coerente',
   `insert into public.tarefas_loop (id, chamado_id, responsavel, prazo_em, motivo, estado)
    values ('loop-neg', '${chamadoA}', 'Tecnico', now(), 'Motivo', 'concluida')`],
  ['ordens_conclusao_coerente',
   `insert into public.ordens_servico (id, codigo, chamado_codigo, titulo, tecnico, agendada_para, estado)
    values ('os-neg-1', 'OS-902', 'CH-1001', 'Ordem negativa', 'Tecnico', now(), 'concluida')`],
  ['ordens_jsonb_forma',
   `insert into public.ordens_servico (id, codigo, chamado_codigo, titulo, tecnico, agendada_para, checklist)
    values ('os-neg-2', 'OS-903', 'CH-1001', 'Ordem negativa', 'Tecnico', now(),
            (select jsonb_agg(g) from generate_series(1, 51) g))`],
  ['ordens_assinatura_teto',
   `insert into public.ordens_servico (id, codigo, chamado_codigo, titulo, tecnico, agendada_para, assinatura)
    values ('os-neg-3', 'OS-904', 'CH-1001', 'Ordem negativa', 'Tecnico', now(), repeat('a', 200001))`],
  ['conversas_encerramento_coerente',
   `insert into public.conversas_chat (id, visitante, origem, estado)
    values ('conv-neg', 'Visitante Negativo', 'portal', 'encerrada')`],
  ['incidentes_resolucao_coerente',
   `insert into public.status_incidentes (id, titulo, mensagem, estado)
    values ('inc-neg', 'Incidente negativo', 'Mensagem do incidente.', 'resolvido')`],
  ['incidentes_servicos_teto',
   `insert into public.status_incidentes (id, titulo, mensagem, servico_ids)
    values ('inc-neg-2', 'Incidente negativo', 'Mensagem do incidente.',
            (select array_agg('svc-' || g) from generate_series(1, 101) g))`],
  ['mudancas_aprovacao_coerente',
   `insert into public.mudancas (id, codigo, titulo, janela_inicio, janela_fim, status)
    values ('gm-neg-2', 'GM-903', 'Mudanca negativa', now(), now() + interval '1 hour', 'aprovada')`],
  ['problemas_fechamento_coerente',
   `insert into public.problemas (id, codigo, titulo, status)
    values ('pb-neg-2', 'PB-903', 'Problema negativo', 'fechado')`],
  ['empresas_id_teto',
   `insert into public.empresas (id, nome) values ('${id101('emp-')}', 'Empresa Negativa')`],
  ['problemas_id_teto',
   `insert into public.problemas (id, codigo, titulo) values ('${id101('pb-')}', 'PB-904', 'Problema negativo')`],
  ['mudancas_id_teto',
   `insert into public.mudancas (id, codigo, titulo, janela_inicio, janela_fim)
    values ('${id101('gm-')}', 'GM-904', 'Mudanca negativa', now(), now() + interval '1 hour')`],
  ['plantoes_id_teto',
   `insert into public.plantoes (id, tecnico, equipe_id, inicio, fim)
    values ('${id101('plantao-')}', 'Tecnico', 'eq-1', now(), now() + interval '1 hour')`],
  ['status_servicos_id_teto',
   `insert into public.status_servicos (id, nome) values ('${id101('svc-')}', 'Servico Negativo')`],
  ['status_incidentes_id_teto',
   `insert into public.status_incidentes (id, titulo, mensagem)
    values ('${id101('inc-')}', 'Incidente negativo', 'Mensagem do incidente.')`],
  ['status_historico_id_teto',
   `insert into public.status_historico (id, servico_id, servico_nome, de, para)
    values ('${id101('hist-')}', 'svc-x', 'Servico X', 'operando', 'fora')`],
  ['conversas_chat_id_teto',
   `insert into public.conversas_chat (id, visitante, origem)
    values ('${id101('conv-')}', 'Visitante Negativo', 'portal')`],
  ['mensagens_chat_id_teto',
   `insert into public.mensagens_chat (id, conversa_id, autor, nome, texto)
    values ('${id101('msg-')}', 'conv-1', 'visitante', 'Sol A', 'Mensagem negativa.')`],
  ['cmdb_itens_id_teto',
   `insert into public.cmdb_itens (id, nome, tipo) values ('${id101('cmdb-')}', 'Item negativo', 'ativo')`],
  ['cmdb_relacionamentos_id_teto',
   `insert into public.cmdb_relacionamentos (id, de_id, para_id, tipo)
    values ('${id101('rel-')}', 'cmdb-1', 'cmdb-2', 'roda_em')`],
  ['cmdb_vinculos_id_teto',
   `insert into public.cmdb_vinculos (id, item_id, tipo, codigo)
    values ('${id101('vinc-')}', 'cmdb-2', 'problema', 'PB-901')`],
  ['ordens_servico_id_teto',
   `insert into public.ordens_servico (id, codigo, chamado_codigo, titulo, tecnico, agendada_para)
    values ('${id101('os-')}', 'OS-905', 'CH-1001', 'Ordem negativa', 'Tecnico', now())`],
  ['solicitantes_importados_id_teto',
   `insert into public.solicitantes_importados (id, nome) values ('${id101('sol-')}', 'Solicitante Negativo')`],
  ['plantoes_equipe_fk',
   `insert into public.plantoes (id, tecnico, equipe_id, inicio, fim)
    values ('plantao-fk', 'Tecnico', 'eq-fantasma', now(), now() + interval '1 hour')`],
  ['chamados_ativo_fk',
   `update public.chamados set ativo_id = 'ativo-fantasma' where id = '${chamadoA}'`],
  ['chamados_servico_fk',
   `update public.chamados set servico_id = 'svc-fantasma' where id = '${chamadoA}'`],
  ['cmdb_itens_ativo_fk',
   `update public.cmdb_itens set ativo_id = 'ativo-fantasma' where id = 'cmdb-2'`],
];
for (const [nome, sql] of NEGATIVAS) {
  const erro = await tentar(sql);
  ok(`onda2: violador rejeitado (${nome})`,
    !!erro && String(erro.message).includes(nome),
    erro ? String(erro.message).slice(0, 200) : 'sem erro');
}
ok('onda2: 42 negativas cobrem o inventário inteiro',
  NEGATIVAS.length === 42
  && JSON.stringify(NEGATIVAS.map(([n]) => n).sort()) === JSON.stringify(ESPERADAS_NOT_VALID));

// v17 valida tudo com os dados representativos; segunda vez é no-op.
const v17 = readFileSync(join(raiz, 'supabase', 'v17-validar-constraints.sql'), 'utf8');
let erroV17 = await tentar(v17);
ok('onda2: v17 executa', !erroV17, erroV17 ? String(erroV17.message).slice(0, 300) : '');
const relatorio = await q(
  `select resultado, count(*)::int n from pg_temp.v17_relatorio group by 1`);
ok('onda2: v17 validou as 42, nenhuma restante',
  relatorio.length === 1 && relatorio[0].resultado === 'validada'
  && relatorio[0].n === 42 && (await naoValidadas()).length === 0,
  JSON.stringify(relatorio));
erroV17 = await tentar(v17);
const relatorio2 = await q('select count(*)::int n from pg_temp.v17_relatorio');
ok('onda2: v17 de novo é idempotente (relatório vazio)',
  !erroV17 && relatorio2[0].n === 0 && (await naoValidadas()).length === 0);

// Violador antigo: uma constraint não valida, a outra valida, nada some.
await db.exec(`
  alter table public.empresas drop constraint empresas_segmento_cidade_teto;
  update public.empresas set segmento = repeat('s', 201) where id = 'emp-b';
  alter table public.empresas add constraint empresas_segmento_cidade_teto
    check (char_length(segmento) <= 200 and char_length(cidade) <= 200) not valid;
  alter table public.artigos drop constraint artigos_categoria_palavras_teto;
  alter table public.artigos add constraint artigos_categoria_palavras_teto
    check (char_length(categoria) <= 100 and cardinality(palavras_chave) <= 50) not valid;
  alter table public.chamados drop constraint chamados_ativo_fk;
  update public.chamados set ativo_id = 'ativo-orfa' where id = '${chamadoA}';
  alter table public.chamados add constraint chamados_ativo_fk
    foreign key (ativo_id) references public.ativos (id)
    on delete set null not valid;
`);
erroV17 = await tentar(v17);
const relatorio3 = await q(
  `select constraint_nome, resultado, violadores from pg_temp.v17_relatorio
    order by constraint_nome`);
ok('onda2: violador antigo isola — limpa valida, sujas (check+FK) ficam NOT VALID contadas',
  !erroV17 && relatorio3.length === 3
  && relatorio3[0].constraint_nome === 'artigos_categoria_palavras_teto'
  && relatorio3[0].resultado === 'validada'
  && relatorio3[1].constraint_nome === 'chamados_ativo_fk'
  && relatorio3[1].resultado.startsWith('NAO validada')
  && Number(relatorio3[1].violadores) === 1
  && relatorio3[2].constraint_nome === 'empresas_segmento_cidade_teto'
  && relatorio3[2].resultado.startsWith('NAO validada')
  && Number(relatorio3[2].violadores) === 1
  && JSON.stringify(await naoValidadas())
     === JSON.stringify(['chamados_ativo_fk', 'empresas_segmento_cidade_teto']),
  JSON.stringify(relatorio3));
const [{ segmento }] = await q(
  `select char_length(segmento)::int segmento from public.empresas where id = 'emp-b'`);
ok('onda2: v17 não alterou o dado violador', segmento === 201);
await db.exec(`
  update public.empresas set segmento = 'Varejo' where id = 'emp-b';
  update public.chamados set ativo_id = null where id = '${chamadoA}';
`);
erroV17 = await tentar(v17);
ok('onda2: corrigido o dado, v17 fecha a última',
  !erroV17 && (await naoValidadas()).length === 0);

// --- Onda 3: varredura v8.1–v8.9 (v18) --------------------------------------
// Aprovação não nasce aprovada, chat não forja sistema, desativado não lê,
// leitura por cargo alinhada à matriz, tetos novos e anonimização LGPD
// de verdade via RPC. v18 roda duas vezes (idempotência).
const v18 = readFileSync(join(raiz, 'supabase', 'v18-auditoria-onda3.sql'), 'utf8');
for (const rodada of [1, 2]) {
  const erroV18 = await tentar(v18);
  ok(`onda3: v18 executa (rodada ${rodada})`, !erroV18, erroV18 ? String(erroV18.message).slice(0, 300) : '');
  if (erroV18) { console.error(erroV18); process.exit(1); }
}
const W = {
  admin: 'a1111111-1111-1111-1111-111111111111',
  senior: 'a2222222-2222-2222-2222-222222222222',
  tec: 'a3333333-3333-3333-3333-333333333333',
  at: 'a4444444-4444-4444-4444-444444444444',
  au: 'a5555555-5555-5555-5555-555555555555',
  sol: 'a6666666-6666-6666-6666-666666666666',
  solDe: 'a7777777-7777-7777-7777-777777777777',
};
await db.exec(`
  insert into auth.users (id, email) values
    ('${W.admin}','wadmin@teste'), ('${W.senior}','wsenior@teste'),
    ('${W.tec}','wtec@teste'), ('${W.at}','wat@teste'), ('${W.au}','wau@teste'),
    ('${W.sol}','wsol@teste'), ('${W.solDe}','wsolde@teste')
  on conflict (id) do nothing;
  update public.perfis set papel='tecnico', cargo='admin', nome='Admin W' where id='${W.admin}';
  update public.perfis set papel='tecnico', cargo='tecnico_senior', nome='Senior W' where id='${W.senior}';
  update public.perfis set papel='tecnico', cargo='tecnico', nome='Tec W' where id='${W.tec}';
  update public.perfis set papel='tecnico', cargo='atendente', nome='Atendente W' where id='${W.at}';
  update public.perfis set papel='tecnico', cargo='auditor', nome='Auditor W' where id='${W.au}';
  update public.perfis set nome='Maria Silva', empresa_id='emp-a' where id='${W.sol}';
  update public.perfis set nome='Desativado W', ativo=false where id='${W.solDe}';
`);
r = await como(W.sol, `
  insert into public.chamados (titulo, descricao, categoria, solicitante_id)
  values ('Notebook da Maria Silva', 'Maria Silva cpf 123 456 789 00 cartao 4111 1111 1111 1111',
          'Outro', '${W.sol}') returning id`);
const chamadoW = r.rows[0].id;
ok('onda3: chamado base criado', !r.erro && !!chamadoW, r.erro?.message);

// 1) Aprovação não nasce aprovada nem etapa decidida por outra pessoa
r = await como(W.at, `
  insert into public.aprovacoes (chamado_id, tipo, estado, decidida_em, solicitante_id)
  values ('${chamadoW}', 'compra', 'aprovada', now(), '${W.admin}')
  returning id, estado, decidida_em`);
ok('onda3: atendente não insere aprovação já aprovada',
  !r.erro && r.rows[0].estado === 'pendente' && r.rows[0].decidida_em === null,
  r.erro?.message ?? JSON.stringify(r.rows));
const aprovW = r.rows[0].id;
r = await como(W.tec, `
  insert into public.aprovacao_etapas (aprovacao_id, ordem, nome, estado, por_id, em)
  values ('${aprovW}', 1, 'Gestor', 'aprovada', '${W.admin}', now())
  returning estado, por_id, em`);
ok('onda3: etapa não nasce aprovada em nome do admin',
  !r.erro && r.rows[0].estado === 'pendente' && r.rows[0].por_id === null && r.rows[0].em === null,
  r.erro?.message ?? JSON.stringify(r.rows));
r = await como(W.senior, `
  update public.aprovacoes set solicitante_id='${W.tec}', estado='aprovada'
   where id='${aprovW}' returning estado, solicitante_id, decidida_em`);
ok('onda3: gestão decide, mas não troca o solicitante para auto-aprovar',
  !r.erro && r.rows[0].estado === 'aprovada' && r.rows[0].solicitante_id === W.admin
  && r.rows[0].decidida_em !== null,
  r.erro?.message ?? JSON.stringify(r.rows));

// 2) Chat: sistema só com texto do app; encerrada não recebe
r = await como(W.sol, `
  insert into public.conversas_chat (id, visitante, origem)
  values ('conv-w', 'Maria Silva', 'portal') returning id`);
ok('onda3: conversa base criada', !r.erro, r.erro?.message);
r = await como(W.sol, `
  insert into public.mensagens_chat (id, conversa_id, autor, nome, texto)
  values ('msg-w1', 'conv-w', 'sistema', 'Banco', 'Pague aqui para aprovar') returning id`);
ok('onda3: visitante não forja mensagem de sistema', !!r.erro);
r = await como(W.sol, `
  insert into public.mensagens_chat (id, conversa_id, autor, nome, texto)
  values ('msg-w2', 'conv-w', 'sistema', 'Qualquer', 'Você entrou na fila do chat. Um técnico vai responder por aqui.')
  returning nome`);
ok('onda3: sistema legítimo entra com nome fixo do produto',
  !r.erro && r.rows[0].nome === 'HelpDesk Pro', r.erro?.message ?? JSON.stringify(r.rows));
await como(W.tec, `update public.conversas_chat
  set estado='encerrada', encerrada_em=now() - interval '1 hour' where id='conv-w'`);
r = await como(W.sol, `
  insert into public.mensagens_chat (id, conversa_id, autor, nome, texto)
  values ('msg-w3', 'conv-w', 'visitante', 'Maria Silva', 'ainda ai?') returning id`);
ok('onda3: conversa encerrada não recebe mensagem nova', !!r.erro);

// 3) Desativado não lê equipe nem o próprio chamado sem empresa
r = await como(W.solDe, `select id from public.perfis where papel='tecnico'`);
ok('onda3: desativado não enumera a equipe', !r.erro && r.rows.length === 0, JSON.stringify(r.rows));
r = await como(W.solDe, `
  insert into public.chamados (titulo, descricao, categoria, solicitante_id)
  values ('x', 'descricao longa o bastante', 'Outro', '${W.solDe}') returning id`);
ok('onda3: desativado não abre chamado', !!r.erro);

// 4) Leitura por cargo: atendente/auditor fora de caixa/contratos/importados
await db.exec(`
  insert into public.caixa_email (nome, email, assunto, corpo)
  values ('Cliente W', 'cliente@w.com', 'Ajuda', 'corpo com dado pessoal')
  on conflict do nothing;
  insert into public.contratos (id, cliente_departamento, horas_mes)
  values ('ct-w', 'Financeiro', 40) on conflict (id) do nothing;
  insert into public.solicitantes_importados (id, nome, email)
  values ('si-w', 'Pessoa W', 'pessoa@w.com') on conflict (id) do nothing;
`);
for (const [quem, uid] of [['atendente', W.at], ['auditor', W.au]]) {
  r = await como(uid, `select corpo from public.caixa_email where email='cliente@w.com'`);
  ok(`onda3: ${quem} não lê caixa de e-mail`, !r.erro && r.rows.length === 0);
  r = await como(uid, `select id from public.contratos where id='ct-w'`);
  ok(`onda3: ${quem} não lê contratos`, !r.erro && r.rows.length === 0);
  r = await como(uid, `select email from public.solicitantes_importados where id='si-w'`);
  ok(`onda3: ${quem} não lê solicitantes importados`, !r.erro && r.rows.length === 0);
}
r = await como(W.tec, `select corpo from public.caixa_email where email='cliente@w.com'`);
ok('onda3: técnico continua lendo a caixa (email.gerenciar)', !r.erro && r.rows.length === 1);
r = await como(W.senior, `select id from public.contratos where id='ct-w'`);
ok('onda3: sênior continua lendo contratos', !r.erro && r.rows.length === 1);

// 5) Tetos novos
r = await como(W.tec, `update public.chamados set tags=array[repeat('a', 100000)] where id='${chamadoW}' returning id`);
ok('onda3: tag gigante é recusada', !!r.erro);

// 6) Anonimização LGPD de verdade via RPC
await como(W.tec, `insert into public.comentarios (chamado_id, autor_id, texto, interna)
  values ('${chamadoW}', '${W.tec}', 'Nota: Maria Silva ligou do 47 3433-1234', true)`);
await como(W.sol, `insert into public.comentarios (chamado_id, autor_id, texto)
  values ('${chamadoW}', '${W.sol}', 'Sou Maria Silva, email maria@empresa.com')`);
await como(W.sol, `insert into public.anexos (chamado_id, nome, url)
  values ('${chamadoW}', 'foto.png', '${W.sol}/foto-w.png')`);
await como(W.tec, `update public.chamados set status='fechado' where id='${chamadoW}'`);
r = await como(W.tec, `select public.anonimizar_chamado('${chamadoW}') as urls`);
ok('onda3: técnico comum não anonimiza (só gestão)', !!r.erro);
r = await como(W.admin, `select public.anonimizar_chamado('${chamadoW}') as urls`);
ok('onda3: admin anonimiza e recebe caminhos dos anexos',
  !r.erro && JSON.stringify(r.rows[0].urls).includes('foto-w.png'),
  r.erro?.message ?? JSON.stringify(r.rows));
const [posAnon] = await q(`
  select c.solicitante_id, c.titulo, c.descricao, c.seguidores, c.tags,
         (select count(*)::int from public.anexos a where a.chamado_id=c.id) anexos,
         (select string_agg(texto, ' | ') from public.comentarios cm where cm.chamado_id=c.id) comentarios,
         (select count(*)::int from public.comentarios cm where cm.chamado_id=c.id and cm.autor_id is null) sem_autor,
         (select string_agg(descricao, ' | ') from public.historico h where h.chamado_id=c.id) historico,
         (select count(*)::int from public.auditoria au
           where au.registro_id=c.id and au.antes::text like '%Maria Silva%') auditoria_com_nome
    from public.chamados c where c.id='${chamadoW}'`);
ok('onda3: anonimização limpa chamado/comentários/histórico/anexos/auditoria',
  posAnon.solicitante_id === null
  && !posAnon.titulo.includes('Maria Silva')
  && !posAnon.descricao.includes('123 456')
  && !posAnon.descricao.includes('4111')
  && posAnon.anexos === 0
  && !posAnon.comentarios.includes('Maria Silva')
  && !posAnon.comentarios.includes('maria@empresa.com')
  && !posAnon.comentarios.includes('3433')
  && posAnon.sem_autor === 1
  && posAnon.historico.includes('Anonimizado pela política de retenção')
  && posAnon.auditoria_com_nome === 0
  && posAnon.tags.includes('anonimizado-retencao'),
  JSON.stringify(posAnon).slice(0, 400));
r = await como(W.admin, `select public.mascarar_pii('cpf 123 456 789 00 cnpj 12345678000190 fixo 4734331234') as t`);
ok('onda3: mascarar_pii cobre CPF espaçado, CNPJ e fixo colados',
  !r.erro && !/\d{4}/.test(r.rows[0].t), JSON.stringify(r.rows));



// --- Perfil v8.14: nome e foto (v19) ---------------------------------------
// Bucket privado 'avatares', escrita só na pasta do dono com nome fixo,
// edição de perfis só na própria linha e só nome/avatar_caminho.
const v19 = readFileSync(join(raiz, 'supabase', 'v19-perfil.sql'), 'utf8');
for (const rodada of [1, 2]) {
  const erroV19 = await tentar(v19);
  ok(`perfil: v19 executa (rodada ${rodada})`, !erroV19, erroV19 ? String(erroV19.message).slice(0, 300) : '');
  if (erroV19) { console.error(erroV19); process.exit(1); }
}
{
  const [bucket] = await q(`select public, file_size_limit, allowed_mime_types from storage.buckets where id='avatares'`);
  ok('perfil: bucket avatares privado, 1 MB, só JPEG',
    bucket && bucket.public === false && Number(bucket.file_size_limit) === 1048576
    && JSON.stringify(bucket.allowed_mime_types) === JSON.stringify(['image/jpeg']),
    JSON.stringify(bucket));
}
// Dono envia a própria foto e grava o caminho; outro logado lê (exibição).
r = await como(W.tec, `insert into storage.objects (bucket_id, name) values ('avatares', '${W.tec}/avatar.jpg') returning id`);
ok('perfil: dono envia a própria foto', !r.erro && r.rows.length === 1, r.erro?.message);
r = await como(W.tec, `update public.perfis set avatar_caminho='${W.tec}/avatar.jpg', nome='Tec W Novo' where id='${W.tec}' returning nome, avatar_caminho`);
ok('perfil: dono salva nome e caminho da foto', !r.erro && r.rows[0]?.nome === 'Tec W Novo', r.erro?.message);
r = await como(W.at, `select name from storage.objects where bucket_id='avatares' and name='${W.tec}/avatar.jpg'`);
ok('perfil: outro usuário logado lê a foto (URL assinada)', !r.erro && r.rows.length === 1, r.erro?.message);
r = await comoAnon(`select name from storage.objects where bucket_id='avatares'`);
ok('perfil: anônimo não lê foto nenhuma', !!r.erro || r.rows.length === 0, JSON.stringify(r.rows));
// Outro usuário NÃO escreve/apaga na pasta alheia nem usa nome livre.
r = await como(W.at, `insert into storage.objects (bucket_id, name) values ('avatares', '${W.tec}/avatar.jpg') returning id`);
ok('perfil: outro não envia foto na pasta alheia', !!r.erro, JSON.stringify(r.rows));
r = await como(W.at, `update storage.objects set name='${W.at}/avatar.jpg' where bucket_id='avatares' and name='${W.tec}/avatar.jpg' returning id`);
ok('perfil: outro não troca a foto alheia', !!r.erro || r.rows.length === 0, JSON.stringify(r.rows));
r = await como(W.at, `delete from storage.objects where bucket_id='avatares' and name='${W.tec}/avatar.jpg' returning id`);
ok('perfil: outro não apaga a foto alheia', !!r.erro || r.rows.length === 0, JSON.stringify(r.rows));
r = await como(W.tec, `insert into storage.objects (bucket_id, name) values ('avatares', '${W.tec}/outro-arquivo.jpg') returning id`);
ok('perfil: nem o dono usa nome livre no bucket', !!r.erro, JSON.stringify(r.rows));
// Dono troca (upsert = update) e remove a própria foto.
r = await como(W.tec, `update storage.objects set created_at=now() where bucket_id='avatares' and name='${W.tec}/avatar.jpg' returning id`);
ok('perfil: dono troca a própria foto', !r.erro && r.rows.length === 1, r.erro?.message);
// Edição de perfis: só a própria linha, só nome/foto.
r = await como(W.at, `update public.perfis set nome='Invadido' where id='${W.tec}' returning id`);
ok('perfil: outro não edita o nome alheio', !!r.erro || r.rows.length === 0, JSON.stringify(r.rows));
r = await como(W.tec, `update public.perfis set papel='solicitante' where id='${W.tec}' returning id`);
ok('perfil: dono não muda o próprio papel (sem grant)', !!r.erro, JSON.stringify(r.rows));
r = await como(W.tec, `update public.perfis set cargo='admin' where id='${W.tec}' returning id`);
ok('perfil: dono não se promove a admin (sem grant)', !!r.erro, JSON.stringify(r.rows));
r = await como(W.tec, `update public.perfis set avatar_caminho='${W.at}/avatar.jpg' where id='${W.tec}' returning id`);
ok('perfil: caminho da foto não aponta para pasta alheia', !!r.erro, JSON.stringify(r.rows));
r = await como(W.tec, `update public.perfis set nome='x' where id='${W.tec}' returning id`);
ok('perfil: nome de 1 letra é recusado no banco', !!r.erro, JSON.stringify(r.rows));
// Conta desativada não edita perfil nem envia foto.
r = await como(W.solDe, `update public.perfis set nome='Desativado Novo' where id='${W.solDe}' returning id`);
ok('perfil: conta desativada não edita o perfil', !!r.erro || r.rows.length === 0, JSON.stringify(r.rows));
r = await como(W.solDe, `insert into storage.objects (bucket_id, name) values ('avatares', '${W.solDe}/avatar.jpg') returning id`);
ok('perfil: conta desativada não envia foto', !!r.erro, JSON.stringify(r.rows));
// Remoção pelo dono fecha o ciclo.
r = await como(W.tec, `update public.perfis set avatar_caminho=null where id='${W.tec}' returning id`);
ok('perfil: dono limpa o caminho da foto', !r.erro && r.rows.length === 1, r.erro?.message);
r = await como(W.tec, `delete from storage.objects where bucket_id='avatares' and name='${W.tec}/avatar.jpg' returning id`);
ok('perfil: dono apaga a própria foto', !r.erro && r.rows.length === 1, r.erro?.message);


// --- Cargo de pessoa pelo administrador (v20) -------------------------------
// RPC definir_cargo_pessoa: só admin ativo, nunca o próprio cargo, cargo
// inválido recusado, papel×cargo coerentes na mesma transação.
const v20 = readFileSync(join(raiz, 'supabase', 'v20-cargo-admin.sql'), 'utf8');
for (const rodada of [1, 2]) {
  const erroV20 = await tentar(v20);
  ok(`cargo-admin: v20 executa (rodada ${rodada})`, !erroV20, erroV20 ? String(erroV20.message).slice(0, 300) : '');
  if (erroV20) { console.error(erroV20); process.exit(1); }
}
// Admin promove solicitante a atendente: papel e cargo mudam juntos.
r = await como(W.admin, `select * from public.definir_cargo_pessoa('${W.sol}', 'atendente')`);
ok('cargo-admin: admin promove solicitante a atendente (papel+cargo)',
  !r.erro && r.rows[0]?.papel === 'tecnico' && r.rows[0]?.cargo === 'atendente',
  r.erro?.message ?? JSON.stringify(r.rows));
// E devolve a solicitante: coerência nos dois sentidos.
r = await como(W.admin, `select * from public.definir_cargo_pessoa('${W.sol}', 'solicitante')`);
ok('cargo-admin: admin devolve a solicitante (papel+cargo)',
  !r.erro && r.rows[0]?.papel === 'solicitante' && r.rows[0]?.cargo === 'solicitante',
  r.erro?.message ?? JSON.stringify(r.rows));
// Não-admin não troca (sênior, técnico, auditor, solicitante).
for (const [quem, uid] of [['sênior', W.senior], ['técnico', W.tec], ['auditor', W.au], ['solicitante', W.sol]]) {
  r = await como(uid, `select * from public.definir_cargo_pessoa('${W.at}', 'admin')`);
  ok(`cargo-admin: ${quem} não troca cargo de ninguém`, !!r.erro, JSON.stringify(r.rows));
}
r = await comoAnon(`select * from public.definir_cargo_pessoa('${W.at}', 'admin')`);
ok('cargo-admin: anon não executa a RPC', !!r.erro, JSON.stringify(r.rows));
// Cargo inválido e pessoa inexistente são recusados sem alterar nada.
r = await como(W.admin, `select * from public.definir_cargo_pessoa('${W.at}', 'superusuario')`);
ok('cargo-admin: cargo inválido é recusado', !!r.erro, JSON.stringify(r.rows));
r = await como(W.admin, `select * from public.definir_cargo_pessoa('a9999999-9999-9999-9999-999999999999', 'tecnico')`);
ok('cargo-admin: pessoa inexistente é recusada', !!r.erro, JSON.stringify(r.rows));
{
  const [{ cargo }] = await q(`select cargo from public.perfis where id='${W.at}'`);
  ok('cargo-admin: recusas não alteraram o cargo alvo', cargo === 'atendente', cargo);
}
// Admin não troca o próprio cargo (nem rebaixar sem querer).
r = await como(W.admin, `select * from public.definir_cargo_pessoa('${W.admin}', 'tecnico')`);
ok('cargo-admin: admin não troca o próprio cargo', !!r.erro, JSON.stringify(r.rows));
{
  const [{ cargo }] = await q(`select cargo from public.perfis where id='${W.admin}'`);
  ok('cargo-admin: admin continua admin depois da recusa', cargo === 'admin', cargo);
}
// Admin desativado perde o poder (meu_cargo respeita ativo).
await db.exec(`update public.perfis set ativo=false where id='${W.admin}'`);
r = await como(W.admin, `select * from public.definir_cargo_pessoa('${W.at}', 'tecnico')`);
ok('cargo-admin: admin desativado não troca cargo', !!r.erro, JSON.stringify(r.rows));
await db.exec(`update public.perfis set ativo=true where id='${W.admin}'`);
// Sem policy nova em perfis e sem grant de escrita para authenticated.
{
  const pol = await q(`select policyname from pg_policies where schemaname='public' and tablename='perfis' order by 1`);
  ok('cargo-admin: nenhuma policy nova em perfis',
    JSON.stringify(pol.map((x) => x.policyname)) === JSON.stringify(['perfis_edicao_propria', 'perfis_leitura']),
    JSON.stringify(pol));
  const grants = await q(
    `select privilege_type, column_name from information_schema.column_privileges
      where table_schema='public' and table_name='perfis' and grantee='authenticated'
        and privilege_type='UPDATE' order by 2`);
  ok('cargo-admin: UPDATE em perfis continua só nome/avatar_caminho',
    JSON.stringify(grants.map((g) => g.column_name)) === JSON.stringify(['avatar_caminho', 'nome']),
    JSON.stringify(grants));
}

// --- Performance de RLS + índices de FK (v21, Onda 2) -----------------------
// Reescreve policies para (select auth.uid())/(select helper()) e cria os
// índices de FK que faltavam. Prova: idempotência, nenhuma chamada
// não-envolvida sobrando, FK sem índice zerada, InitPlan no plano e matriz
// negativa papel x operação DEPOIS da reescrita (nada enfraqueceu).
const v21 = readFileSync(join(raiz, 'supabase', 'v21-performance-rls.sql'), 'utf8');
for (const rodada of [1, 2]) {
  const erroV21 = await tentar(v21);
  ok(`v21: executa (rodada ${rodada})`, !erroV21, erroV21 ? String(erroV21.message).slice(0, 300) : '');
  if (erroV21) { console.error(erroV21); process.exit(1); }
}
{
  const [{ n }] = await q(`
    select count(*)::int n from pg_policies
     where schemaname in ('public','storage')
       and (replace(replace(coalesce(qual,'') || coalesce(with_check,''),
              '( SELECT auth.uid() AS uid)', ''),
              '( SELECT eh_tecnico() AS eh_tecnico)', '') like '%auth.uid()%'
         or replace(coalesce(qual,'') || coalesce(with_check,''),
              '( SELECT eh_tecnico() AS eh_tecnico)', '') like '%eh_tecnico()%'
         or replace(coalesce(qual,'') || coalesce(with_check,''),
              '( SELECT meu_cargo() AS meu_cargo)', '') like '%meu_cargo()%'
         or replace(coalesce(qual,'') || coalesce(with_check,''),
              '( SELECT eh_auditor() AS eh_auditor)', '') like '%eh_auditor()%'
         or replace(coalesce(qual,'') || coalesce(with_check,''),
              '( SELECT minha_empresa() AS minha_empresa)', '') like '%minha_empresa()%'
         or replace(coalesce(qual,'') || coalesce(with_check,''),
              '( SELECT conta_ativa() AS conta_ativa)', '') like '%conta_ativa()%')`);
  ok('v21: nenhuma policy com auth.uid()/helper não-envolvido', n === 0, `n=${n}`);
  const [{ n: fkSem }] = await q(`
    select count(*)::int n from pg_constraint c
     where c.contype='f' and array_length(c.conkey,1)=1
       and c.connamespace='public'::regnamespace
       and not exists (select 1 from pg_index i
                        where i.indrelid=c.conrelid and i.indkey[0]=c.conkey[1])`);
  ok('v21: nenhuma FK sem índice líder', fkSem === 0, `n=${fkSem}`);
  const idx = await q(`select indexname from pg_indexes
    where indexname in ('idx_chamados_empresa_status_criado','idx_caixa_email_chamado',
                        'idx_disparos_webhook_webhook','idx_execucoes_regra_executor')`);
  ok('v21: índices citados existem', idx.length === 4, JSON.stringify(idx));
  const [{ n: pol }] = await q(`select count(*)::int n from pg_policies where schemaname in ('public','storage')`);
  console.log(`  v21: ${pol} policies no total (public+storage)`);
}
// Plano: policy vira InitPlan (uma avaliação por consulta, não por linha).
r = await como(U.solA, `explain select id from public.chamados`);
ok('v21: EXPLAIN mostra InitPlan na policy de chamados',
  !r.erro && r.rows.some((x) => JSON.stringify(x).includes('InitPlan')),
  r.erro?.message ?? JSON.stringify(r.rows).slice(0, 300));
// Matriz negativa papel x operação depois da reescrita.
r = await como(U.solB, `select id from public.chamados where id='${chamadoA}'`);
ok('v21 matriz: outro solicitante não lê chamado alheio', !r.erro && r.rows.length === 0);
r = await como(U.solB, `update public.chamados set titulo='invadido' where id='${chamadoA}' returning id`);
ok('v21 matriz: outro solicitante não edita chamado alheio', r.rows.length === 0, JSON.stringify(r.rows));
r = await como(U.solB, `delete from public.chamados where id='${chamadoA}' returning id`);
ok('v21 matriz: outro solicitante não apaga chamado alheio', r.rows.length === 0, JSON.stringify(r.rows));
r = await como(U.solA, `select id from public.comentarios where chamado_id='${chamadoA}' and interna`);
ok('v21 matriz: solicitante não lê nota interna', !r.erro && r.rows.length === 0);
r = await como(U.auditor, `insert into public.comentarios (chamado_id, autor_id, texto)
  values ('${chamadoA}', '${U.auditor}', 'auditor pos-v21')`);
ok('v21 matriz: auditor não comenta', !!r.erro);
r = await comoAnon(`select id from public.chamados where id='${chamadoA}'`);
ok('v21 matriz: anon não lê chamados', !!r.erro || r.rows.length === 0);
r = await como(U.solA, `select id from public.chamados where id='${chamadoA}'`);
ok('v21 matriz: dono continua lendo o próprio chamado', !r.erro && r.rows.length === 1);
r = await como(U.tecnico, `select id from public.chamados where id='${chamadoA}'`);
ok('v21 matriz: técnico continua lendo a fila', !r.erro && r.rows.length === 1);

// --- Anexos PDF/log (v22, Onda 3) -------------------------------------------
// Só amplia o mime do bucket privado; idempotente e sem tocar policies.
// (Não executada no banco real: aqui é o Postgres local do harness.)
const v22 = readFileSync(join(raiz, 'supabase', 'v22-anexos-pdf-log.sql'), 'utf8');
for (const rodada of [1, 2]) {
  const erroV22 = await tentar(v22);
  ok(`v22: executa (rodada ${rodada})`, !erroV22, erroV22 ? String(erroV22.message).slice(0, 300) : '');
  if (erroV22) { console.error(erroV22); process.exit(1); }
}
{
  const [bucket] = await q(`select public, file_size_limit, allowed_mime_types from storage.buckets where id='anexos'`);
  ok('v22: bucket anexos continua privado, 5 MB, com PDF e texto e sem SVG',
    bucket && bucket.public === false && Number(bucket.file_size_limit) === 5242880 &&
    bucket.allowed_mime_types.includes('application/pdf') &&
    bucket.allowed_mime_types.includes('text/plain') &&
    bucket.allowed_mime_types.includes('image/png') &&
    !bucket.allowed_mime_types.some((m) => m.includes('svg')),
    JSON.stringify(bucket));
}

// --- Conversão + matriz no servidor (v23, Onda 3 do sprint) ----------------
// Chamado convertido nasce na conta de quem pediu; matriz editável aperta
// a escrita no servidor sem afrouxar o piso fixo por cargo.
const v23 = readFileSync(join(raiz, 'supabase', 'v23-conversao-e-matriz.sql'), 'utf8');
for (const rodada of [1, 2]) {
  const erroV23 = await tentar(v23);
  ok(`v23: executa (rodada ${rodada})`, !erroV23, erroV23 ? String(erroV23.message).slice(0, 300) : '');
  if (erroV23) { console.error(erroV23); process.exit(1); }
}
{
  const linhas = await q(`select cargo_id, cardinality(permissoes)::int n
    from public.cargos_permissoes order by cargo_id`);
  const porCargo = Object.fromEntries(linhas.map((l) => [l.cargo_id, l.n]));
  ok('v23: matriz padrão semeada (6 cargos, admin 31, solicitante 2)',
    linhas.length === 6 && porCargo.admin === 31 && porCargo.solicitante === 2
    && porCargo.tecnico === 13 && porCargo.atendente === 8,
    JSON.stringify(porCargo));
}
await db.exec(`update auth.users set email_confirmed_at = now()
  where id in ('${U.admin}', '${U.tecnico}', '${U.atendente}', '${U.solA}', '${U.solB}')`);
const convId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
r = await como(U.tecnico, `select * from public.criar_chamado_convertido(
  '${convId}', 'email', 'A@teste', 'Computador nao liga',
  'O computador da recepcao nao liga desde cedo, ja troquei de tomada.',
  'Hardware', 'alta', 'Administrativo', null, null)`);
ok('v23: e-mail de quem tem conta nasce no nome dela (vinculado)',
  !r.erro && r.rows[0].dono_id === U.solA && r.rows[0].vinculado === true
  && r.rows[0].ja_existia === false, r.erro?.message ?? JSON.stringify(r.rows));
r = await como(U.solA, `select id, empresa_id, origem from public.chamados where id='${convId}'`);
ok('v23: solicitante vê o convertido no portal, com a empresa dela',
  !r.erro && r.rows.length === 1 && r.rows[0].empresa_id === 'emp-a'
  && r.rows[0].origem === 'email', r.erro?.message ?? JSON.stringify(r.rows));
r = await como(U.tecnico, `select * from public.criar_chamado_convertido(
  '${convId}', 'email', 'a@teste', 'Computador nao liga',
  'O computador da recepcao nao liga desde cedo, ja troquei de tomada.',
  'Hardware', 'alta', 'Administrativo', null, null)`);
ok('v23: repetir a conversão devolve o mesmo chamado (idempotente)',
  !r.erro && r.rows[0].ja_existia === true && r.rows[0].dono_id === U.solA,
  r.erro?.message ?? JSON.stringify(r.rows));
r = await como(U.tecnico, `select * from public.criar_chamado_convertido(
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'email', 'semconta@teste', 'Pedido de fora',
  'Mensagem de quem ainda nao tem conta no portal de suporte.',
  'Outro', 'media', 'Administrativo', null, null)`);
ok('v23: sem conta nasce no nome de quem converteu, vinculado=false',
  !r.erro && r.rows[0].dono_id === U.tecnico && r.rows[0].vinculado === false,
  r.erro?.message ?? JSON.stringify(r.rows));
await como(U.solB, `insert into public.conversas_chat (id, visitante, email, origem, estado)
  values ('conv-v23', 'Sol B', 'a@teste', 'portal', 'em_atendimento')`);
r = await como(U.atendente, `select * from public.criar_chamado_convertido(
  'cccccccc-cccc-cccc-cccc-cccccccccccc', 'chat', 'a@teste', 'Chat da Sol B',
  'Conversa do chat ao vivo com a solicitante B sobre a senha.',
  'Outro', 'media', 'Administrativo', null, null, 'conv-v23')`);
ok('v23: chat nasce na conta autenticada da conversa, não no e-mail digitado',
  !r.erro && r.rows[0].dono_id === U.solB && r.rows[0].vinculado === true,
  r.erro?.message ?? JSON.stringify(r.rows));
await db.exec(`insert into auth.users (id, email)
  values ('12121212-1212-1212-1212-121212121212', 'carla@teste')`);
r = await como(U.tecnico, `select * from public.criar_chamado_convertido(
  '34343434-3434-3434-3434-343434343434', 'email', 'carla@teste', 'Conta nao confirmada',
  'Conta criada com este e-mail mas nunca confirmada nao recebe o chamado.',
  'Outro', 'media', 'Administrativo', null, null)`);
ok('v23: e-mail não confirmado não recebe chamado no nome da conta',
  !r.erro && r.rows[0].dono_id === U.tecnico && r.rows[0].vinculado === false,
  r.erro?.message ?? JSON.stringify(r.rows));
r = await como(U.atendente, `select * from public.criar_chamado_convertido(
  'dddddddd-dddd-dddd-dddd-dddddddddddd', 'email', 'a@teste', 'E-mail pelo atendente',
  'Atendente nao gerencia a caixa de e-mail no servidor.',
  'Outro', 'media', 'Administrativo', null, null)`);
ok('v23: atendente não converte e-mail (piso do servidor)', !!r.erro);
r = await como(U.solA, `select * from public.criar_chamado_convertido(
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'email', 'b@teste', 'Forjado',
  'Solicitante nao converte pedido em nome de outra pessoa.',
  'Outro', 'media', 'Administrativo', null, null)`);
ok('v23: solicitante não converte em nome de outro', !!r.erro);
r = await como(U.auditor, `select * from public.criar_chamado_convertido(
  'ffffffff-ffff-ffff-ffff-ffffffffffff', 'chat', 'a@teste', 'Auditor convertendo',
  'Auditor e somente leitura, nao converte conversa nenhuma.',
  'Outro', 'media', 'Administrativo', null, null)`);
ok('v23: auditor não converte', !!r.erro);
r = await comoAnon(`select * from public.criar_chamado_convertido(
  '99999999-9999-9999-9999-999999999999', 'email', 'a@teste', 'Anon',
  'Anonimo nao converte nada no servidor de suporte.',
  'Outro', 'media', 'Administrativo', null, null)`);
ok('v23: anon não converte', !!r.erro);
// Matriz aperta: tirar email.gerenciar do técnico fecha RPC e caixa_email.
r = await como(U.admin, `update public.cargos_permissoes
  set permissoes = array_remove(permissoes, 'email.gerenciar')
  where cargo_id = 'tecnico' returning cargo_id`);
ok('v23: admin edita a matriz', !r.erro && r.rows.length === 1, r.erro?.message);
r = await como(U.tecnico, `select * from public.criar_chamado_convertido(
  '88888888-8888-8888-8888-888888888888', 'email', 'a@teste', 'Sem permissao',
  'Permissao retirada na matriz fecha a conversao no servidor.',
  'Outro', 'media', 'Administrativo', null, null)`);
ok('v23: retirar email.gerenciar na matriz fecha a conversão', !!r.erro);
r = await como(U.tecnico, `insert into public.caixa_email (id, nome, email, assunto, corpo)
  values ('cx-v23', 'Teste', 'a@teste', 'Oi', 'corpo')`);
ok('v23: retirar email.gerenciar na matriz fecha a caixa no servidor', !!r.erro);
await como(U.admin, `update public.cargos_permissoes
  set permissoes = array_append(permissoes, 'email.gerenciar')
  where cargo_id = 'tecnico'`);
// Matriz não afrouxa: conceder email.gerenciar ao atendente não abre o piso.
await como(U.admin, `update public.cargos_permissoes
  set permissoes = array_append(permissoes, 'email.gerenciar')
  where cargo_id = 'atendente'`);
r = await como(U.atendente, `insert into public.caixa_email (id, nome, email, assunto, corpo)
  values ('cx-v23b', 'Teste', 'a@teste', 'Oi', 'corpo')`);
ok('v23: conceder além do piso não libera a caixa para atendente', !!r.erro);
await como(U.admin, `update public.cargos_permissoes
  set permissoes = array_remove(permissoes, 'email.gerenciar')
  where cargo_id = 'atendente'`);
// Restritiva em outra área: tirar cmdb.gerenciar do técnico fecha o CMDB.
await como(U.admin, `update public.cargos_permissoes
  set permissoes = array_remove(permissoes, 'cmdb.gerenciar')
  where cargo_id = 'tecnico'`);
r = await como(U.tecnico, `insert into public.cmdb_itens (id, nome, tipo) values ('cmdb-v23','Servidor V23','ativo')`);
ok('v23: retirar cmdb.gerenciar na matriz fecha o CMDB no servidor', !!r.erro);
await como(U.admin, `update public.cargos_permissoes
  set permissoes = array_append(permissoes, 'cmdb.gerenciar')
  where cargo_id = 'tecnico'`);
r = await como(U.tecnico, `insert into public.cmdb_itens (id, nome, tipo) values ('cmdb-v23','Servidor V23','ativo') returning id`);
ok('v23: devolver a permissão reabre a escrita', !r.erro, r.erro?.message);

console.log(`\n${passaram} verificações passaram, ${falhas.length} falharam.`);
if (falhas.length) { console.log('Falhas:', falhas.join('; ')); process.exit(1); }
await db.close();
