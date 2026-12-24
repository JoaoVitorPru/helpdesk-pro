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

console.log(`\n${passaram} verificações passaram, ${falhas.length} falharam.`);
if (falhas.length) { console.log('Falhas:', falhas.join('; ')); process.exit(1); }
await db.close();
