// Regressão do bug real de 23/12/2026: ao executar supabase/schema.sql no
// Supabase do Jota, a seção 7 (tetos) falhou com 42P01
// relation "public.empresas" does not exist. O loop testa tabelas que só
// nascem em v6/v7 (empresas/problemas/mudancas/plantoes) e o cast
// ('public.' || r.tabela)::regclass lançava erro mesmo atrás de
// `to_regclass(...) is not null and ...`, porque o AND do PostgreSQL não
// garante curto-circuito. A forma segura é to_regclass(...) na comparação
// (tabela ausente vira null e o loop pula). Se este teste falhar, o bug
// voltou em algum arquivo SQL.
import { describe, expect, it } from 'vitest';
import schemaSql from '../../supabase/schema.sql?raw';
import seedSql from '../../supabase/seed.sql?raw';
import v4Sql from '../../supabase/v4.sql?raw';
import v6Sql from '../../supabase/v6.sql?raw';
import v7Sql from '../../supabase/v7.sql?raw';
import v8Sql from '../../supabase/v8-seguranca.sql?raw';
import v9Sql from '../../supabase/v9-seguranca.sql?raw';
import v10Sql from '../../supabase/v10.sql?raw';
import v11Sql from '../../supabase/v11.sql?raw';
import v12Sql from '../../supabase/v12.sql?raw';
import v13Sql from '../../supabase/v13.sql?raw';
import v14Sql from '../../supabase/v14.sql?raw';
import v15Sql from '../../supabase/v15-revisao-banco.sql?raw';
import v16Sql from '../../supabase/v16-completude.sql?raw';
import v17Sql from '../../supabase/v17-validar-constraints.sql?raw';
import v18Sql from '../../supabase/v18-auditoria-onda3.sql?raw';
import v19Sql from '../../supabase/v19-perfil.sql?raw';
import v20Sql from '../../supabase/v20-cargo-admin.sql?raw';
import v21Sql from '../../supabase/v21-performance-rls.sql?raw';
import v22Sql from '../../supabase/v22-anexos-pdf-log.sql?raw';
import v23Sql from '../../supabase/v23-conversao-e-matriz.sql?raw';

const arquivos: Array<[string, string]> = [
  ['schema.sql', schemaSql],
  ['seed.sql', seedSql],
  ['v4.sql', v4Sql],
  ['v6.sql', v6Sql],
  ['v7.sql', v7Sql],
  ['v8-seguranca.sql', v8Sql],
  ['v9-seguranca.sql', v9Sql],
  ['v10.sql', v10Sql],
  ['v11.sql', v11Sql],
  ['v12.sql', v12Sql],
  ['v13.sql', v13Sql],
  ['v14.sql', v14Sql],
  ['v15-revisao-banco.sql', v15Sql],
  ['v16-completude.sql', v16Sql],
  ['v17-validar-constraints.sql', v17Sql],
  ['v18-auditoria-onda3.sql', v18Sql],
  ['v19-perfil.sql', v19Sql],
  ['v20-cargo-admin.sql', v20Sql],
  ['v21-performance-rls.sql', v21Sql],
  ['v22-anexos-pdf-log.sql', v22Sql],
  ['v23-conversao-e-matriz.sql', v23Sql],
];

describe('SQL do Supabase — cast ::regclass proibido', () => {
  it.each(arquivos)('%s não usa cast ::regclass (lança 42P01 em tabela ausente)', (_nome, sql) => {
    // Ignora comentários: a explicação do bug cita o cast no cabeçalho.
    const semComentarios = sql
      .split('\n')
      .filter((linha) => !linha.trimStart().startsWith('--'))
      .join('\n');
    expect(semComentarios).not.toContain('::regclass');
  });

  it.each([
    ['schema.sql', schemaSql],
    ['v9-seguranca.sql', v9Sql],
  ])('%s compara conrelid/confrelid com to_regclass(...)', (_nome, sql) => {
    expect(sql).toContain("conrelid = to_regclass('public.' || r.tabela)");
    expect(sql).toContain("con.conrelid = to_regclass('public.' || r.tabela)");
    expect(sql).toContain("con.confrelid = to_regclass('public.' || r.referencia)");
  });
});

describe('SQL v10 (onda 1) — nota interna barrada no banco', () => {
  it('leitura de comentário interno é só da equipe (RLS)', () => {
    expect(v10Sql).toContain('not interna and public.pode_ver_chamado(chamado_id)');
    expect(v10Sql).toContain('add column if not exists interna');
    expect(v10Sql).toContain('add column if not exists pai_id');
    expect(v10Sql).toContain('add column if not exists mesclado_em_id');
    expect(v10Sql).toContain('add column if not exists seguidores');
  });
});

describe('SQL v11 (onda 2) — aguardando solicitante, tags e campos', () => {
  it('status novo na constraint e colunas com teto', () => {
    expect(v11Sql).toContain("'aguardando_solicitante'");
    expect(v11Sql).toContain('add column if not exists pausas_sla');
    expect(v11Sql).toContain('add column if not exists tags');
    expect(v11Sql).toContain('add column if not exists campos_personalizados');
  });
});

describe('SQL v12 (onda 3) — base governada, NPS/CES e loop', () => {
  it('dono/validade/estado no artigo e tabelas novas com RLS', () => {
    expect(v12Sql).toContain('add column if not exists dono');
    expect(v12Sql).toContain('add column if not exists validade_em');
    expect(v12Sql).toContain("check (estado in ('rascunho', 'publicado', 'arquivado'))");
    expect(v12Sql).toContain('create table if not exists public.buscas_sem_resultado');
    expect(v12Sql).toContain('create table if not exists public.avaliacoes_extra');
    expect(v12Sql).toContain('create table if not exists public.tarefas_loop');
    expect(v12Sql).toContain('enable row level security');
  });
});

describe('SQL v14 (onda 5) — governança do assistente e retenção', () => {
  it('tabelas novas com RLS só da equipe e política sem apagar nada', () => {
    expect(v14Sql).toContain('create table if not exists public.governanca_assistente');
    expect(v14Sql).toContain('create table if not exists public.politica_retencao');
    expect(v14Sql).toContain("check (acao in ('arquivar', 'anonimizar'))");
    expect(v14Sql).toContain('enable row level security');
    expect(v14Sql).not.toMatch(/delete from|drop table/i);
  });
});

describe('SQL v10–v14 — regressões da auditoria do backend (24/12/2026)', () => {
  const semComentarios = (sql: string) =>
    sql.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n');

  it('v10 cria perfis.ativo e helpers respeitam técnico desativado', () => {
    expect(v10Sql).toContain('add column if not exists ativo boolean');
    expect(v10Sql).toContain('coalesce(ativo, true)');
    // pode_ver_chamado preserva coerência de empresa; auditor não comenta.
    expect(v10Sql).toContain('not public.eh_auditor()');
  });

  it('v12: nenhuma policy sem TO (anon não alcança eh_tecnico sem grant)', () => {
    for (const sql of [v12Sql, v13Sql, v14Sql]) {
      const corpo = semComentarios(sql);
      // Toda criação de policy declara o papel alvo.
      for (const m of corpo.matchAll(/create policy [^;]+;/gs)) {
        expect(m[0]).toMatch(/\bto (anon|authenticated)\b/);
      }
      // Técnico desativado: nada de exists(perfis papel=tecnico) direto.
      expect(corpo).not.toMatch(/from public\.perfis p where p\.id = auth\.uid\(\) and p\.papel/);
    }
  });

  it('v12: rascunho/arquivado/empresa alheia não vazam na leitura de artigos', () => {
    expect(v12Sql).toContain("estado = 'publicado'");
    expect(v12Sql).toContain('empresa_id = public.minha_empresa()');
  });

  it('v12: NPS/CES com update só do dono e chamado imutável; loop criado pelo solicitante', () => {
    expect(v12Sql).toContain('avaliacoes_extra_corrigir');
    expect(v12Sql).toContain('blindar_avaliacao_extra_update');
    expect(v12Sql).toContain('tarefas_loop_solicitante_cria');
    expect(v12Sql).toContain('registrar_busca_sem_resultado');
    expect(v12Sql).toContain('grant select, insert, update on public.avaliacoes_extra to authenticated');
  });

  it('v13: histórico público filtra pelo serviço pai, nunca using(true)', () => {
    expect(semComentarios(v13Sql)).not.toContain('using (true)');
    expect(v13Sql).toContain('sv.empresa_id is null');
    expect(v13Sql).toContain('grant select on public.status_servicos to anon');
    expect(v13Sql).toContain('revoke all on public.cmdb_itens from anon');
    // Chat: autor não se forja.
    expect(v13Sql).toContain("autor in ('visitante', 'sistema')");
    expect(v13Sql).toContain("autor in ('tecnico', 'sistema')");
  });

  it('v14: sem-empresa é a chave vazia (PK não aceita null), grants explícitos', () => {
    expect(v14Sql).toContain("empresa_id text primary key default ''");
    expect(v14Sql).toContain('grant select, insert, update, delete on public.governanca_assistente to authenticated');
    expect(v14Sql).toContain('public.eh_tecnico()');
  });

  it('v15: mata policies legadas permissivas e auditor não escreve', () => {
    expect(v15Sql).toContain('drop policy if exists anexos_insert on public.anexos');
    expect(v15Sql).toContain('drop policy if exists historico_insert on public.historico');
    expect(v15Sql).toContain('drop policy if exists perfis_select on public.perfis');
    expect(v15Sql).toContain('blindar_mudanca_insert');
    expect(v15Sql).toContain('conta_ativa()');
    expect(semComentarios(v15Sql)).not.toContain('using (true)');
  });

  it('v16: cadastros da operação ganham tabela com RLS por cargo', () => {
    for (const t of ['equipes', 'chamado_equipe', 'ativos', 'servicos_catalogo',
      'macros', 'regras_automacao', 'aprovacoes', 'contratos', 'caixa_email',
      'politica_sla', 'feriados', 'cargos_permissoes', 'eventos_auditoria_app']) {
      expect(v16Sql).toContain(`create table if not exists public.${t}`);
    }
    expect(semComentarios(v16Sql)).not.toContain('using (true)');
    expect(v16Sql).toContain('SEM segredo aqui');
  });
});

describe('SQL v17 (onda 2) — validar constraints NOT VALID sem forçar dado', () => {
  const semComentarios = (sql: string) =>
    sql.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n');

  it('inventaria por pg_constraint/convalidated, sem lista fixa de nomes', () => {
    expect(v17Sql).toContain('from pg_constraint c');
    expect(v17Sql).toContain('not c.convalidated');
    expect(v17Sql).toContain("n.nspname = 'public'");
    // Nenhum nome de constraint da cadeia hardcoded: drift também valida.
    expect(semComentarios(v17Sql)).not.toContain('chamados_ativo_fk');
    expect(semComentarios(v17Sql)).not.toContain('_id_teto');
  });

  it('valida uma a uma com falha isolada e relatório, sem tocar dado', () => {
    expect(v17Sql).toContain('validate constraint %I');
    expect(v17Sql).toContain('exception when others');
    expect(v17Sql).toContain('pg_temp.v17_relatorio');
    expect(v17Sql).toContain('NAO validada');
    const corpo = semComentarios(v17Sql);
    // Único drop permitido: a tabela temporária do relatório (pg_temp).
    expect(corpo).toContain('drop table if exists pg_temp.v17_relatorio');
    expect(corpo).not.toMatch(/\b(delete|update|insert into public|drop table public|drop constraint)\b/i);
    expect(corpo).not.toContain('using (true)');
  });
});

describe('SQL v18 (auditoria onda 3) — aprovações, chat, cargos, LGPD', () => {
  const semComentarios = (sql: string) =>
    sql.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n');

  it('aprovação/etapa não nascem decididas e identidade é imutável', () => {
    expect(v18Sql).toContain('blindar_aprovacao_insert');
    expect(v18Sql).toContain('blindar_etapa_insert');
    expect(v18Sql).toContain('new.solicitante_id := old.solicitante_id');
  });

  it('chat sistema só com textos do app; encerrada não recebe', () => {
    expect(v18Sql).toContain("new.nome := 'HelpDesk Pro'");
    expect(v18Sql).toContain('Você entrou na fila do chat');
    expect(v18Sql).toContain("interval '5 minutes'");
  });

  it('leitura por cargo e desativado sem leitura', () => {
    expect(v18Sql).toContain('public.conta_ativa()');
    expect(semComentarios(v18Sql)).not.toContain('using (true)');
    // Caixa de e-mail fora do atendente/auditor:
    expect(v18Sql).toContain("create policy caixa_email_le");
  });

  it('anonimização é RPC de gestão com expurgo da auditoria', () => {
    expect(v18Sql).toContain('create or replace function public.anonimizar_chamado');
    expect(v18Sql).toContain('delete from public.auditoria');
    expect(v18Sql).toContain('revoke all on function public.anonimizar_chamado(uuid) from public, anon');
  });
});


describe('SQL v19 (perfil) — foto e nome só do dono', () => {
  it('bucket privado, escrita só em <uid>/avatar.jpg, leitura autenticada', () => {
    expect(v19Sql).toContain("values ('avatares', 'avatares', false, 1048576, array['image/jpeg'])");
    expect(v19Sql).toContain("name = auth.uid()::text || '/avatar.jpg'");
    expect(v19Sql).toContain('for select to authenticated');
    expect(v19Sql).not.toMatch(/avatares[^;]*to anon/);
  });
  it('perfis: grant por coluna e policy da própria linha', () => {
    expect(v19Sql).toContain('grant update (nome, avatar_caminho) on public.perfis to authenticated');
    expect(v19Sql).toContain('using (id = auth.uid() and public.conta_ativa())');
    expect(v19Sql).toContain('avatar_caminho = id::text');
  });
});

describe('SQL v20 (cargo de pessoa pelo administrador)', () => {
  it('RPC restrita a admin ativo, sem policy nova e com grants mínimos', () => {
    expect(v20Sql).toContain('definir_cargo_pessoa');
    expect(v20Sql).toContain("public.meu_cargo()"); // admin ativo (v15)
    expect(v20Sql).toContain('security definer');
    expect(v20Sql).toContain('revoke all on function public.definir_cargo_pessoa(uuid, text) from public, anon');
    expect(v20Sql).toContain('grant execute on function public.definir_cargo_pessoa(uuid, text) to authenticated');
    const corpo = v20Sql.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n');
    expect(corpo).not.toMatch(/create policy/i);
    expect(corpo).not.toMatch(/grant (select|insert|update|delete)/i);
  });

  it('ninguém troca o próprio cargo e papel×cargo mudam juntos', () => {
    expect(v20Sql).toContain('p_pessoa = auth.uid()');
    expect(v20Sql).toContain("case when p_cargo = 'solicitante' then 'solicitante' else 'tecnico' end");
    expect(v20Sql).toContain('Cargo inválido');
    expect(v20Sql).toContain('begin;');
    expect(v20Sql).toContain('commit;');
  });
});
