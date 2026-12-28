// Regressões da rodada 3 (50 varreduras, 23/12/2026): cada teste aqui
// fecha um achado das frentes A–E. Se um falhar, o furo voltou.
import { describe, expect, it } from 'vitest';
import { gerarCsv, progressoSla, estadoSla, urlImagemSegura, normalizarChamado } from './domain';
import { limparTextoSeguro, cortarTexto, textoDeCampo } from './texto';
import { lerRotaApp, hashDaRota } from './rotas';
import { validarWebhook } from './webhooks';
import { validarBackup } from './backup';
import { limparChamados } from './validacao';
import { substituirVariaveis, MAX_SAIDA_MACRO, type Macro } from './macros';
import { parsearEml } from './email';
import { mesclarChamadoConcorrente } from './repositorio';
import { validarArtigosBanco } from './repositorioSupabase';
import { comTimeout } from './supabase';
import { percentualUtil } from './helpcenter';
import { resumoSolicitante } from './papeis';
import { nivelConsumo, formatarMinutos } from './contratos';
import { chamadoTeste, comentarioTeste } from './fabricaTeste';
import swBruto from '../../public/sw.js?raw';
import pagina404Bruta from '../../public/404.html?raw';

describe('frente A — urlImagemSegura', () => {
  const host = 'projeto.supabase.co';
  it('recusa SVG disfarçado com charset em data:', () => {
    expect(urlImagemSegura('data:image/png;charset=utf-8,<svg onload=alert(1)>', host)).toBe('');
    expect(urlImagemSegura('data:image/svg+xml;base64,PHN2Zz4=', host)).toBe('');
  });
  it('aceita data: raster base64', () => {
    expect(urlImagemSegura('data:image/png;base64,iVBORw0KGgo=', host)).toContain('data:image/png');
  });
  it('recusa credencial embutida, porta arbitrária e %2f', () => {
    expect(urlImagemSegura(`https://user:pass@${host}/storage/v1/object/sign/anexos/a.png`, host)).toBe('');
    expect(urlImagemSegura(`https://${host}:8443/storage/v1/object/sign/anexos/a.png`, host)).toBe('');
    expect(urlImagemSegura(`https://${host}/storage/v1/object/sign/anexos/%2f..%2fsegredo`, host)).toBe('');
  });
  it('aceita URL assinada do projeto e recusa outro host/prefixo', () => {
    expect(urlImagemSegura(`https://${host}/storage/v1/object/sign/anexos/u/a.png?token=x`, host)).not.toBe('');
    expect(urlImagemSegura('https://evil.com/storage/v1/object/sign/anexos/a.png', host)).toBe('');
    expect(urlImagemSegura(`https://${host}/rest/v1/chamados`, host)).toBe('');
  });
});

describe('frente A — service worker e 404', () => {
  // ?raw: lê o arquivo como texto sem depender de tipos do Node no build.
  const sw = swBruto;
  const pagina404 = pagina404Bruta;
  it('SW só grava shell da raiz e confere content-type por extensão', () => {
    expect(sw).toContain('index.html');
    expect(sw).toMatch(/content-type/i);
  });
  it('404 tem CSP e não redireciona para fora da origem', () => {
    expect(pagina404).toContain('Content-Security-Policy');
    expect(pagina404).toContain('location.replace(pai)');
    expect(pagina404).not.toMatch(/location\.(replace|href)\s*=\s*['"]\/\//);
  });
});

describe('frente C — texto seguro', () => {
  it('remove bidi/zero-width/tag chars e preserva ZWJ de emoji composto', () => {
    expect(limparTextoSeguro('a\u202Eb\u200Bc\u{E0041}d')).toBe('abcd');
    expect(limparTextoSeguro('família 👨\u200D👩\u200D👧')).toContain('\u200D');
  });
  it('cortarTexto não parte emoji nem surrogate', () => {
    const cortado = cortarTexto('abc😀def', 4);
    expect(cortado).not.toContain('\uFFFD');
    expect([...cortado].length).toBeLessThanOrEqual(4);
  });
  it('textoDeCampo limpa e corta no teto', () => {
    expect(textoDeCampo('x'.repeat(300), 200)).toHaveLength(200);
  });
});

describe('frente C — CSV anti-fórmula e NaN', () => {
  it('fórmula atrás de zero-width/bidi é neutralizada', () => {
    expect(gerarCsv([['\u200B=2+2']])).toContain("'=");
    expect(gerarCsv([['\u202E@SUM(A1)']])).toContain("'@");
  });
  it('NaN/Infinity viram célula vazia', () => {
    expect(gerarCsv([[Number.NaN, Number.POSITIVE_INFINITY, 3]])).toBe(';;3');
  });
});

describe('frente C — backup/validação nunca lançam e truncam', () => {
  it('validarBackup com ciclo e getter hostil devolve erro, não exceção', () => {
    const ciclico: Record<string, unknown> = { formato: 'helpdesk-pro-backup' };
    ciclico.eu = ciclico;
    expect(() => validarBackup(ciclico)).not.toThrow();
    expect(validarBackup(ciclico).ok).toBe(false);
    const hostil = {};
    Object.defineProperty(hostil, 'formato', { get() { throw new Error('boom'); } });
    expect(() => validarBackup(hostil)).not.toThrow();
  });
  it('limparChamados trunca título gigante e limpa bidi em vez de recusar tudo', () => {
    const bruto = [{ ...chamadoTeste(), titulo: `${'x'.repeat(60_000)}\u202E` }];
    const r = limparChamados(bruto);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const titulo = String(r.valor[0].titulo);
      expect(titulo.length).toBeLessThanOrEqual(200);
      expect(titulo).not.toContain('\u202E');
    }
  });
});

describe('frente C — macro sem explosão de memória', () => {
  it('saída respeita o teto mesmo com variável repetida', () => {
    const macro: Macro = {
      id: 'm1', nome: 'Teste', texto: '{titulo}'.repeat(5_000),
      acoes: {},
    } as Macro;
    const saida = substituirVariaveis(macro.texto, chamadoTeste({ titulo: 'y'.repeat(60_000) }), 'Técnico');
    expect(saida.length).toBeLessThanOrEqual(MAX_SAIDA_MACRO);
  });
});

describe('frente C — .eml adversarial e data futura', () => {
  it('HTML com tags sem fechamento não trava e vira texto', () => {
    const corpo = `<div ${'a'.repeat(200_000)}`;
    const eml = `From: a@b.com\r\nSubject: teste\r\nContent-Type: text/html\r\n\r\n${corpo}`;
    const inicio = Date.now();
    const email = parsearEml(eml);
    expect(Date.now() - inicio).toBeLessThan(2_000);
    expect(email.assunto).toBe('teste');
  });
  it('Date no ano 9999 cai para agora', () => {
    const eml = 'From: a@b.com\r\nSubject: x\r\nDate: Fri, 01 Jan 9999 00:00:00 +0000\r\n\r\ncorpo';
    const email = parsearEml(eml, new Date('2026-12-23T12:00:00Z'));
    expect(new Date(email.recebidoEm).getFullYear()).toBeLessThan(2100);
  });
});

describe('frente C — concorrência entre abas', () => {
  it('não reverte resolução nem ressuscita anexo removido', () => {
    const anterior = chamadoTeste({
      status: 'em_atendimento', atualizadoEm: '2026-01-01T10:00:00.000Z',
      comentarios: [comentarioTeste({ id: 'cm1' })],
    });
    const outraAba = {
      ...anterior, status: 'resolvido' as const, resolvidoEm: '2026-01-01T11:00:00.000Z',
      atualizadoEm: '2026-01-01T11:00:00.000Z',
    };
    const minhaEdicao = { ...anterior, prioridade: 'alta' as const, atualizadoEm: '2026-01-01T10:30:00.000Z' };
    const mesclado = mesclarChamadoConcorrente(outraAba, minhaEdicao, anterior);
    expect(mesclado.status).toBe('resolvido');
    expect(mesclado.prioridade).toBe('alta');
  });
});

describe('frente C — timeout/abort e artigos do banco', () => {
  it('comTimeout aborta a fábrica no timeout', async () => {
    let abortado = false;
    const promessa = comTimeout(
      (signal) => new Promise<string>((_resolve, reject) => {
        signal.addEventListener('abort', () => { abortado = true; reject(new Error('abortado')); });
      }),
      30,
    );
    await expect(promessa).rejects.toBeTruthy();
    expect(abortado).toBe(true);
  });
  it('validarArtigosBanco descarta linha inválida e corta tetos', () => {
    const artigos = validarArtigosBanco([
      { id: 'a1', titulo: 'Ok', categoria: 'Rede', conteudo: 'passo', palavras_chave: ['vpn'] },
      { id: 42, titulo: null },
      'lixo',
      { id: 'a2', titulo: 'x'.repeat(500), categoria: 'Inexistente', conteudo: 'y', palavras_chave: 'não-array' },
    ]);
    expect(artigos).toHaveLength(2);
    expect(artigos[1].titulo.length).toBeLessThanOrEqual(200);
    expect(artigos[1].categoria).toBe('Outro');
  });
});

describe('frente D — rotas, contadores, percentual', () => {
  it('rota de tela e de chamado ida e volta; lixo vira null', () => {
    expect(lerRotaApp('#/chamados')).toEqual({ tela: 'chamados' });
    expect(lerRotaApp('#/chamado/ch-1048')).toEqual({ chamadoCodigo: 'CH-1048' });
    expect(lerRotaApp('#/chamado/%3Cscript%3E')).toBeNull();
    expect(lerRotaApp('#/ajuda')).toBeNull();
    expect(hashDaRota('chamados', 'CH-1048')).toBe('#/chamado/CH-1048');
    expect(hashDaRota('dashboard')).toBe('#/dashboard');
    // #/status é público; a tela interna tem slug próprio e ida/volta.
    expect(lerRotaApp('#/status')).toBeNull();
    expect(lerRotaApp('#/pagina-status')).toEqual({ tela: 'status' });
    expect(hashDaRota('status')).toBe('#/pagina-status');
    expect(lerRotaApp('#/campos')).toEqual({ tela: 'campos' });
    expect(lerRotaApp('#/retencao')).toEqual({ tela: 'retencao' });
    expect(lerRotaApp('#/assistente')).toEqual({ tela: 'assistente' });
  });
  it('contadores da home somam o total', () => {
    const lista = [
      chamadoTeste({ status: 'aberto' }),
      chamadoTeste({ status: 'resolvido', satisfacao: null }),
      chamadoTeste({ status: 'fechado', satisfacao: 5 }),
      chamadoTeste({ status: 'resolvido', satisfacao: 4 }),
    ];
    const r = resumoSolicitante(lista);
    expect(r.emAndamento + r.aguardandoAvaliacao + r.concluidos).toBe(r.total);
  });
  it('percentual de artigo nunca é negativo nem acima de 100', () => {
    expect(percentualUtil({ util: -5, naoUtil: 10 })).toBe(0);
    expect(percentualUtil({ util: 10, naoUtil: -5 })).toBe(100);
    expect(percentualUtil({ util: Number.NaN, naoUtil: 1 })).toBeNull();
  });
});

describe('frente C/D — datas inválidas e NaN', () => {
  it('progressoSla nunca devolve NaN/Infinity', () => {
    const c = chamadoTeste({ criadoEm: 'lixo' });
    expect(Number.isFinite(progressoSla(c, new Date()))).toBe(true);
    expect(estadoSla(c, new Date())).toBe('invalido');
  });
  it('contrato com NaN não parece saudável', () => {
    expect(nivelConsumo(Number.NaN, 600)).toBe('esgotado');
    expect(formatarMinutos(Number.NaN)).toBe('—');
  });
});

describe('frente A — webhook bloqueia DNS que resolve para loopback', () => {
  const base = { nome: 'Teste', eventos: ['chamado.criado'] as never[] };
  it.each([
    'https://lvh.me/hook',
    'https://app.localtest.me/hook',
    'https://127.0.0.1.nip.io/hook',
    'https://localhost.evil.com/hook',
    'https://evil.localhost/hook',
  ])('recusa %s', (url) => {
    expect(validarWebhook({ ...base, url })).not.toBeNull();
  });
});

describe('frente E — Object.hasOwn nos lookups', () => {
  it('solicitante chamado "constructor" não quebra a normalização', () => {
    const c = normalizarChamado(chamadoTeste({ solicitante: 'constructor' }));
    expect(c.solicitante).toBe('constructor');
  });
});
