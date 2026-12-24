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
    expect(v10Sql).toContain('not interna and public.eh_solicitante_do_chamado(chamado_id)');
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
