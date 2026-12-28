import { describe, expect, it } from 'vitest';
import { bytesParaDataUrl, ehPdfDeVerdade, ehTextoDeVerdade, lerPdfOuLogValidado, nomeSeguroAnexo } from './arquivo';
import { classificarAnexo, formatarTamanho, tipoDoAnexo, urlAnexoSegura, validarAnexo } from './domain';

const bytes = (s: string) => new TextEncoder().encode(s);
const PDF_MINIMO = bytes('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

describe('ehPdfDeVerdade (8.23)', () => {
  it('aceita PDF com assinatura e %%EOF', () => {
    expect(ehPdfDeVerdade(PDF_MINIMO)).toBe(true);
  });

  it('recusa texto renomeado, assinatura sem EOF e lixo antes do cabeçalho', () => {
    expect(ehPdfDeVerdade(bytes('isto não é um pdf, é só texto renomeado........'))).toBe(false);
    expect(ehPdfDeVerdade(bytes('%PDF-1.4\nconteúdo sem fim de arquivo aqui......'))).toBe(false);
    expect(ehPdfDeVerdade(bytes('lixo%PDF-1.4\n%%EOF........................'))).toBe(false);
    expect(ehPdfDeVerdade(bytes('%PDF-x.y\n%%EOF............................'))).toBe(false);
    expect(ehPdfDeVerdade(new Uint8Array(0))).toBe(false);
  });
});

describe('ehTextoDeVerdade (8.23)', () => {
  it('aceita log comum, com acentos, ANSI e latin1', () => {
    expect(ehTextoDeVerdade(bytes('2026-12-27 10:00 ERRO conexão recusada\n'))).toBe(true);
    expect(ehTextoDeVerdade(bytes('\x1b[31mERRO\x1b[0m falhou\n'))).toBe(true);
    expect(ehTextoDeVerdade(new Uint8Array([0x63, 0x6f, 0x6e, 0x65, 0x78, 0xe3, 0x6f, 0x0a]))).toBe(true);
  });

  it('aceita UTF-16 com BOM (saída do PowerShell), mas não UTF-16 com HTML', () => {
    const utf16 = (s: string) => {
      const saida = new Uint8Array(2 + s.length * 2);
      saida[0] = 0xff;
      saida[1] = 0xfe;
      for (let i = 0; i < s.length; i++) {
        saida[2 + i * 2] = s.charCodeAt(i) & 0xff;
        saida[3 + i * 2] = s.charCodeAt(i) >> 8;
      }
      return saida;
    };
    expect(ehTextoDeVerdade(utf16('log do windows\r\n'))).toBe(true);
    expect(ehTextoDeVerdade(utf16('<html><script>alert(1)</script>'))).toBe(false);
  });

  it('recusa binário, executável e HTML disfarçado de log', () => {
    expect(ehTextoDeVerdade(new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]))).toBe(false); // MZ
    expect(ehTextoDeVerdade(new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01]))).toBe(false); // ELF
    expect(ehTextoDeVerdade(PDF_MINIMO)).toBe(false);
    expect(ehTextoDeVerdade(bytes('texto com\0nulo no meio'))).toBe(false);
    expect(ehTextoDeVerdade(bytes('<!DOCTYPE html><html><script>alert(1)</script>'))).toBe(false);
    expect(ehTextoDeVerdade(bytes('  \n <svg onload=alert(1)>'))).toBe(false);
    expect(ehTextoDeVerdade(bytes('<?xml version="1.0"?><svg/>'))).toBe(false);
    // BOM UTF-8 não esconde HTML; qualquer marcação no início recusa.
    expect(
      ehTextoDeVerdade(new Uint8Array([0xef, 0xbb, 0xbf, ...bytes('<!DOCTYPE html><script>alert(1)</script>')])),
    ).toBe(false);
    expect(ehTextoDeVerdade(bytes('<iframe src="https://evil.example"></iframe>'))).toBe(false);
    expect(ehTextoDeVerdade(bytes('<!-- comentário --><script>alert(1)</script>'))).toBe(false);
    expect(ehTextoDeVerdade(new Uint8Array([0xef, 0xbb, 0xbf, ...bytes('log com BOM\n')]))).toBe(true);
    expect(ehTextoDeVerdade(new Uint8Array(0))).toBe(false);
  });

  it('HTML citado no meio do log não condena o arquivo', () => {
    expect(ehTextoDeVerdade(bytes('10:00 GET /index.html 200\n10:01 resposta <html> ok\n'))).toBe(true);
  });
});

describe('classificarAnexo / validarAnexo (8.23)', () => {
  it('aceita imagem, PDF e log/txt até 5 MB', () => {
    expect(classificarAnexo({ type: 'image/png', size: 10, name: 'a.png' })).toEqual({ tipo: 'imagem' });
    expect(classificarAnexo({ type: 'application/pdf', size: 10, name: 'a.pdf' })).toEqual({ tipo: 'pdf' });
    expect(classificarAnexo({ type: '', size: 10, name: 'erro.log' })).toEqual({ tipo: 'texto' });
    expect(classificarAnexo({ type: 'text/plain', size: 10, name: 'notas.txt' })).toEqual({ tipo: 'texto' });
    expect(validarAnexo({ type: 'application/pdf', size: 5 * 1024 * 1024, name: 'a.pdf' })).toBeNull();
  });

  it('recusa SVG, executável, HTML e texto sem extensão .log/.txt', () => {
    expect(validarAnexo({ type: 'image/svg+xml', size: 10, name: 'a.svg' })).not.toBeNull();
    expect(validarAnexo({ type: 'application/x-msdownload', size: 10, name: 'a.exe' })).not.toBeNull();
    expect(validarAnexo({ type: 'text/html', size: 10, name: 'a.log' })).not.toBeNull();
    expect(validarAnexo({ type: 'text/plain', size: 10, name: 'a.html' })).not.toBeNull();
    expect(validarAnexo({ type: 'text/plain', size: 10, name: 'sem-extensao' })).not.toBeNull();
    expect(validarAnexo({ type: 'application/pdf', size: 5 * 1024 * 1024 + 1, name: 'a.pdf' })).toMatch(/5 MB/);
    expect(validarAnexo({ type: 'application/pdf', size: 0, name: 'a.pdf' })).toMatch(/vazio/);
  });
});

describe('lerPdfOuLogValidado (8.23)', () => {
  it('MIME declarado não basta: conteúdo manda', async () => {
    const falsoPdf = new File(['não sou pdf de verdade, só renomeado.....'], 'relatorio.pdf', { type: 'application/pdf' });
    await expect(lerPdfOuLogValidado(falsoPdf)).rejects.toThrow(/não é um PDF de verdade/);
    const htmlLog = new File(['<!DOCTYPE html><script>alert(1)</script>'], 'erro.log', { type: 'text/plain' });
    await expect(lerPdfOuLogValidado(htmlLog)).rejects.toThrow(/não é um log\/texto de verdade/);
  });

  it('devolve tipo, MIME nosso e bytes do arquivo válido', async () => {
    const pdf = new File([PDF_MINIMO as BlobPart], 'relatorio.pdf', { type: 'application/pdf' });
    const lido = await lerPdfOuLogValidado(pdf);
    expect(lido.tipo).toBe('pdf');
    expect(lido.mime).toBe('application/pdf');
    expect(lido.bytes.length).toBe(PDF_MINIMO.length);
    const log = new File(['linha de log\n'], 'app.log', { type: '' });
    expect((await lerPdfOuLogValidado(log)).mime).toBe('text/plain');
  });
});

describe('tipoDoAnexo e nomeSeguroAnexo (8.23)', () => {
  it('dado antigo sem tipo continua imagem; extensão/dataURL derivam o resto', () => {
    expect(tipoDoAnexo({ nome: 'print.jpg', url: 'data:image/jpeg;base64,AAA' })).toBe('imagem');
    expect(tipoDoAnexo({ nome: 'relatorio.pdf', url: 'uid/abc-relatorio.pdf' })).toBe('pdf');
    expect(tipoDoAnexo({ nome: 'erro.log', url: 'uid/abc-erro.log' })).toBe('texto');
    expect(tipoDoAnexo({ nome: 'x', url: 'data:application/pdf;base64,AAA' })).toBe('pdf');
    expect(tipoDoAnexo({ nome: 'x.pdf', url: 'u', tipo: 'texto' })).toBe('texto');
    expect(tipoDoAnexo({ nome: 'x.pdf', url: 'u', tipo: 'executavel' })).toBe('pdf');
  });

  it('nome seguro tira caminho e força a extensão do tipo', () => {
    expect(nomeSeguroAnexo('../../etc/passwd', 'texto')).toBe('passwd.txt');
    expect(nomeSeguroAnexo('relatório final.PDF', 'pdf')).toBe('relat_rio_final.pdf');
    expect(nomeSeguroAnexo('erro.log', 'texto')).toBe('erro.log');
    expect(nomeSeguroAnexo('foto.png', 'imagem')).toBe('foto.jpg');
    expect(nomeSeguroAnexo('...', 'pdf')).toBe('documento.pdf');
  });
});

describe('urlAnexoSegura (8.23)', () => {
  const host = 'x.supabase.co';
  it('data: só base64 do tipo certo; HTML/SVG nunca', () => {
    expect(urlAnexoSegura('data:application/pdf;base64,JVBERi0=', 'pdf')).toContain('data:application/pdf');
    expect(urlAnexoSegura('data:text/plain;base64,bG9n', 'texto')).toContain('data:text/plain');
    expect(urlAnexoSegura('data:application/pdf;base64,JVBERi0=', 'texto')).toBe('');
    expect(urlAnexoSegura('data:text/html;base64,PHNjcmlwdD4=', 'texto')).toBe('');
    expect(urlAnexoSegura('data:image/svg+xml;base64,PHN2Zz4=', 'imagem')).toBe('');
    expect(urlAnexoSegura('data:text/plain;charset=utf-8,<script>', 'texto')).toBe('');
  });

  it('https só do host do projeto, caminho do bucket e extensão do tipo', () => {
    expect(urlAnexoSegura(`https://${host}/storage/v1/object/sign/anexos/u/a.pdf?token=t`, 'pdf', host)).toContain('a.pdf');
    expect(urlAnexoSegura(`https://${host}/storage/v1/object/sign/anexos/u/a.log?token=t`, 'texto', host)).toContain('a.log');
    expect(urlAnexoSegura(`https://${host}/storage/v1/object/sign/anexos/u/a.html?token=t`, 'texto', host)).toBe('');
    expect(urlAnexoSegura(`https://${host}/storage/v1/object/sign/anexos/u/a.pdf?token=t`, 'imagem', host)).toBe('');
    expect(urlAnexoSegura('https://evil.example/storage/v1/object/sign/anexos/u/a.pdf', 'pdf', host)).toBe('');
    expect(urlAnexoSegura(`https://${host}/storage/v1/object/sign/avatares/u/a.pdf`, 'pdf', host)).toBe('');
  });
});

describe('bytesParaDataUrl e formatarTamanho (8.23)', () => {
  it('dataURL com o MIME nosso, ida e volta', () => {
    const url = bytesParaDataUrl(bytes('log'), 'text/plain');
    expect(url).toBe('data:text/plain;base64,bG9n');
  });

  it('tamanhos em pt-BR', () => {
    expect(formatarTamanho(512)).toBe('512 B');
    expect(formatarTamanho(12_288)).toBe('12 KB');
    expect(formatarTamanho(1_468_006)).toBe('1,4 MB');
    expect(formatarTamanho(5 * 1024 * 1024)).toBe('5,0 MB');
  });
});
