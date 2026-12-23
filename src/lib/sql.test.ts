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

const arquivos: Array<[string, string]> = [
  ['schema.sql', schemaSql],
  ['seed.sql', seedSql],
  ['v4.sql', v4Sql],
  ['v6.sql', v6Sql],
  ['v7.sql', v7Sql],
  ['v8-seguranca.sql', v8Sql],
  ['v9-seguranca.sql', v9Sql],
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
