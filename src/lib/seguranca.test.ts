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
