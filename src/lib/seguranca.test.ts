// Testes das regras de segurança do repositório Supabase (auditoria 23/12/2026).
import { describe, expect, it } from 'vitest';
import { caminhoDoAnexo } from './repositorioSupabase';

describe('caminhoDoAnexo', () => {
  it('extrai o caminho de URL pública antiga e de URL assinada', () => {
    expect(
      caminhoDoAnexo('https://x.supabase.co/storage/v1/object/public/anexos/uid/abc-foto.png'),
    ).toBe('uid/abc-foto.png');
    expect(
      caminhoDoAnexo('https://x.supabase.co/storage/v1/object/sign/anexos/uid/abc-foto.png?token=zzz'),
    ).toBe('uid/abc-foto.png');
  });

  it('aceita caminho puro (formato novo) e ignora URL externa/dataURL', () => {
    expect(caminhoDoAnexo('uid/abc-foto.png')).toBe('uid/abc-foto.png');
    expect(caminhoDoAnexo('https://exemplo.com/foto.png')).toBeNull();
    expect(caminhoDoAnexo('data:image/png;base64,AAA')).toBeNull();
  });
});

// Segunda varredura (23/12/2026, skills de segurança): regressões.
import { gerarCsv, urlImagemSegura } from './domain';
import { htmlParaTexto, parsearEml } from './email';
import { validarBackup, montarBackup } from './backup';
import { carregarOperacao } from './operacao';
import { chamadosSeed } from './seed';
import { cargoEfetivo, ATRIBUICOES_CARGO_PADRAO } from './permissoes';
import { mesclarFiltrados } from './empresas';
import { validarWebhook } from './webhooks';
import { substituirVariaveis } from './macros';

describe('segurança — segunda varredura', () => {
  it('anexo https arbitrário não renderiza (pixel de rastreio)', () => {
    expect(urlImagemSegura('https://evil.example/pixel.png')).toBe('');
    expect(urlImagemSegura('https://x.supabase.co/storage/v1/object/sign/anexos/a.png', 'x.supabase.co')).toContain('supabase.co');
    expect(urlImagemSegura('https://x.supabase.co.evil.example/storage/v1/object/sign/anexos/a.png', 'x.supabase.co')).toBe('');
    expect(urlImagemSegura('data:image/png;base64,AAA')).toContain('data:image');
  });

  it('CSV: fórmula com espaço/|/% é neutralizada', () => {
    expect(gerarCsv([[' =cmd']])).toContain("' =cmd");
    expect(gerarCsv([['|cmd']])).toContain("'|cmd");
  });

  it('.eml HTML com <script repetido não trava (sem ReDoS) e remove o bloco', () => {
    const inicio = Date.now();
    const texto = htmlParaTexto('<script'.repeat(20000) + '<p>oi</p>');
    expect(Date.now() - inicio).toBeLessThan(1000);
    expect(htmlParaTexto('<script>alert(1)</script><p>oi</p>')).toBe('oi');
    expect(texto).not.toContain('alert');
  });

  it('parsearEml tira CRLF e trunca assunto/corpo', () => {
    const eml = parsearEml(
      `From: "A\r\nBcc: x@y.z" <a@b.c>\r\nSubject: ${'x'.repeat(500)}\r\nContent-Type: text/plain\r\n\r\n${'y'.repeat(60000)}`,
    );
    expect(eml.nome).not.toMatch(/[\r\n]/);
    expect(eml.assunto.length).toBeLessThanOrEqual(300);
    expect(eml.corpo.length).toBeLessThanOrEqual(50000);
  });

  it('backup adulterado (null em cadastro, status forjado, duplicado) é recusado', () => {
    const bom = montarBackup(chamadosSeed(), carregarOperacao('demo', new Date()), 'J', 'demo', '7.0.2');
    expect(validarBackup(bom).ok).toBe(true);
    const comNull = structuredClone(bom) as never as { operacao: { macros: unknown[] } };
    comNull.operacao.macros = [null];
    expect(validarBackup(comNull).ok).toBe(false);
    const statusForjado = structuredClone(bom);
    (statusForjado.chamados[0] as { status: string }).status = 'constructor';
    expect(validarBackup(statusForjado).ok).toBe(false);
    const duplicado = structuredClone(bom);
    duplicado.chamados[1].codigo = duplicado.chamados[0].codigo;
    expect(validarBackup(duplicado).ok).toBe(false);
  });

  it('cargo por nome não vale na conta real (só por id)', () => {
    expect(cargoEfetivo({ nome: 'João Prudencio', papel: 'solicitante' }, ATRIBUICOES_CARGO_PADRAO)).toBe('admin');
    expect(
      cargoEfetivo({ id: 'uid-outro', nome: 'João Prudencio', papel: 'solicitante' }, ATRIBUICOES_CARGO_PADRAO),
    ).toBe('solicitante');
  });

  it('salvar recorte filtrado preserva as outras empresas', () => {
    const completa = [{ id: 'a1' }, { id: 'b1' }];
    const recorte = [{ id: 'a1' }];
    expect(mesclarFiltrados(completa, recorte, [{ id: 'a1' }, { id: 'a2' }]).map((i) => i.id)).toEqual(['a1', 'b1', 'a2']);
    expect(mesclarFiltrados(completa, recorte, []).map((i) => i.id)).toEqual(['b1']);
  });

  it('webhook recusa destino interno/credencial; macro não expande protótipo', () => {
    expect(validarWebhook({ nome: 'Teste', url: 'https://169.254.169.254/x', eventos: ['chamado.criado'] })).not.toBeNull();
    expect(validarWebhook({ nome: 'Teste', url: 'https://user:pass@exemplo.com/x', eventos: ['chamado.criado'] })).not.toBeNull();
    const chamado = chamadosSeed()[0];
    expect(substituirVariaveis('{constructor}', chamado, 'João')).toBe('{constructor}');
  });
});
