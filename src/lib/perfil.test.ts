import { describe, expect, it } from 'vitest';
import {
  BUCKET_AVATARES,
  MAX_FOTO_ENTRADA_BYTES,
  caminhoAvatar,
  dataUrlParaBlob,
  validarArquivoFoto,
  validarNomePerfil,
  validarTrocaSenha,
} from './perfil';

describe('perfil — nome', () => {
  it('apara pontas e junta espaços repetidos', () => {
    expect(validarNomePerfil('  João   Prudencio ')).toBe('João Prudencio');
  });
  it('recusa nome curto demais e longo demais', () => {
    expect(() => validarNomePerfil(' J ')).toThrow(/pelo menos 2/);
    expect(() => validarNomePerfil('a'.repeat(121))).toThrow(/120/);
    expect(validarNomePerfil('a'.repeat(120))).toHaveLength(120);
  });
});

describe('perfil — foto', () => {
  it('caminho fica na pasta do próprio usuário, nome fixo', () => {
    expect(caminhoAvatar('uid-123')).toBe('uid-123/avatar.jpg');
    expect(BUCKET_AVATARES).toBe('avatares');
  });
  it('aceita PNG/JPG/WebP/GIF até 8 MB e recusa o resto com mensagem humana', () => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
      expect(() => validarArquivoFoto({ type, size: 1024 })).not.toThrow();
    expect(() => validarArquivoFoto({ type: 'image/png', size: MAX_FOTO_ENTRADA_BYTES + 1 })).toThrow(/8 MB/);
    expect(() => validarArquivoFoto({ type: 'application/pdf', size: 1024 })).toThrow(/PNG, JPG, WebP ou GIF/);
    expect(() => validarArquivoFoto({ type: 'image/png', size: 0 })).toThrow(/vazio/);
  });
  it('dataUrlParaBlob preserva tipo e bytes', async () => {
    const blob = dataUrlParaBlob('data:image/jpeg;base64,/9j/2Q==');
    expect(blob.type).toBe('image/jpeg');
    expect(blob.size).toBe(4);
  });
});

describe('perfil — troca de senha', () => {
  it('exige 8+ caracteres e confirmação igual', () => {
    expect(() => validarTrocaSenha('curta', 'curta')).toThrow(/pelo menos 8/);
    expect(() => validarTrocaSenha('senha-boa-1', 'senha-boa-2')).toThrow(/não é igual/);
    expect(() => validarTrocaSenha('senha-boa-1', 'senha-boa-1')).not.toThrow();
  });
});
