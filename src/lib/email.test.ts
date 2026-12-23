import { describe, expect, it } from 'vitest';
import {
  EML_EXEMPLO,
  caixaExemplo,
  codigoNoAssunto,
  decodificarCabecalho,
  decodificarQuotedPrintable,
  emailParaChamado,
  htmlParaTexto,
  limparAssunto,
  limparCorpo,
  montarEmailSaida,
  nomeDoEmail,
  parsearEml,
  parsearRemetente,
} from './email';

const agora = new Date('2026-12-21T15:00:00.000Z');

describe('decodificação MIME', () => {
  it('quoted-printable em UTF-8, inclusive quebra suave', () => {
    expect(decodificarQuotedPrintable('n=C3=A3o consigo=\r\n abrir')).toBe('não consigo abrir');
  });

  it('encoded-words Q e B no cabeçalho', () => {
    expect(decodificarCabecalho('=?UTF-8?Q?Acesso_=C3=A0_pasta?=')).toBe('Acesso à pasta');
    expect(decodificarCabecalho('=?UTF-8?B?Q29uZXjDo28=?=')).toBe('Conexão');
    expect(decodificarCabecalho('Assunto simples')).toBe('Assunto simples');
  });

  it('HTML vira texto legível', () => {
    const t = htmlParaTexto('<p>Olá&nbsp;mundo</p><p>Linha &amp; outra<br>fim</p><script>x()</script>');
    expect(t).toContain('Olá mundo');
    expect(t).toContain('Linha & outra');
    expect(t).not.toContain('x()');
  });
});

describe('remetente', () => {
  it('nome e e-mail, com ou sem aspas', () => {
    expect(parsearRemetente('"Fernanda Rocha" <Fernanda.Rocha@Empresa.example>')).toEqual({
      nome: 'Fernanda Rocha',
      email: 'fernanda.rocha@empresa.example',
    });
    expect(parsearRemetente('thiago.barros@empresa.example')).toEqual({
      nome: 'Thiago Barros',
      email: 'thiago.barros@empresa.example',
    });
  });

  it('nomeDoEmail', () => {
    expect(nomeDoEmail('ana_paula-souza@x.example')).toBe('Ana Paula Souza');
  });
});

describe('parsearEml', () => {
  it('lê o .eml de exemplo (multipart + QP + encoded-word) preferindo o text/plain', () => {
    const e = parsearEml(EML_EXEMPLO, agora);
    expect(e.nome).toBe('Patrícia Lima');
    expect(e.email).toBe('patricia.lima@empresa.example');
    expect(e.assunto).toBe('Acesso à pasta do RH negado');
    expect(e.corpo).toContain('não consigo abrir a pasta');
    expect(e.corpo).not.toContain('<p>');
    expect(e.recebidoEm).toBe('2026-12-21T12:12:00.000Z');
  });

  it('e-mail simples sem MIME, sem data', () => {
    const e = parsearEml('From: joao@empresa.example\nSubject: Teste\n\nCorpo do e-mail.', agora);
    expect(e.assunto).toBe('Teste');
    expect(e.corpo).toBe('Corpo do e-mail.');
    expect(e.recebidoEm).toBe(agora.toISOString());
  });

  it('sem From lança erro amigável', () => {
    expect(() => parsearEml('Subject: oi\n\ntexto', agora)).toThrow(/remetente/);
  });

  it('corta a citação da mensagem anterior', () => {
    expect(limparCorpo('Caiu de novo.\n\nEm seg., Rafael escreveu:\n> Trocamos o switch')).toBe('Caiu de novo.');
    expect(limparCorpo('Ok\n> citado')).toBe('Ok');
    expect(limparCorpo('Valeu\n\nEnviado do meu iPhone')).toBe('Valeu');
  });
});

describe('assunto e conversão em chamado', () => {
  it('reconhece resposta a chamado existente', () => {
    expect(codigoNoAssunto('Re: [CH-1045] Internet caindo')).toBe('CH-1045');
    expect(codigoNoAssunto('RES: ch-1048 Outlook')).toBe('CH-1048');
    expect(codigoNoAssunto('Pedido de monitor')).toBeNull();
  });

  it('limpa prefixos e código', () => {
    expect(limparAssunto('RE: Fwd: [CH-1045] Internet  caindo')).toBe('Internet caindo');
    expect(limparAssunto('ENC: Pedido')).toBe('Pedido');
  });

  it('gera título e descrição válidos mesmo com e-mail curto', () => {
    const c = emailParaChamado({ id: 'x', nome: 'ana souza', email: 'ana@x.example', assunto: 'Ajuda', corpo: 'Oi', recebidoEm: '' }, [
      'Ana Souza',
    ]);
    expect(c.solicitante).toBe('Ana Souza');
    expect(c.titulo.length).toBeGreaterThanOrEqual(8);
    expect(c.descricao.length).toBeGreaterThanOrEqual(20);
    expect(c.emailRemetente).toBe('ana@x.example');
  });

  it('e-mail de saída leva o código no assunto e instruções no rodapé', () => {
    const s = montarEmailSaida(
      { codigo: 'CH-1050', titulo: 'Excel travando', solicitante: 'Fernanda Rocha', emailRemetente: 'fernanda@x.example' },
      'Pode testar agora?',
      'Marina Costa',
    );
    expect(s.para).toBe('fernanda@x.example');
    expect(s.assunto).toBe('Re: [CH-1050] Excel travando');
    expect(s.corpo).toMatch(/^Pode testar agora\?/);
    expect(s.corpo).toContain('mantendo [CH-1050] no assunto');
  });

  it('sem e-mail cadastrado, a prévia deixa isso claro', () => {
    const s = montarEmailSaida({ codigo: 'CH-1', titulo: 't', solicitante: 'Bruno', emailRemetente: null }, 'x', 'y');
    expect(s.para).toBe('Bruno (sem e-mail cadastrado)');
  });
});

describe('caixa de exemplo', () => {
  it('tem 5 e-mails novos, um deles resposta ao CH-1045', () => {
    const caixa = caixaExemplo(agora);
    expect(caixa).toHaveLength(5);
    expect(caixa.every((e) => e.estado === 'novo')).toBe(true);
    expect(caixa.filter((e) => codigoNoAssunto(e.assunto)).map((e) => codigoNoAssunto(e.assunto))).toEqual(['CH-1045']);
    expect(caixa.every((e) => e.email.endsWith('.example'))).toBe(true);
  });
});
