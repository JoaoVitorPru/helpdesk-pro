import { describe, expect, it } from 'vitest';
import { ARTIGOS } from './artigos';
import { local } from './fabricaTeste';
import {
  LIMITE_DESATUALIZADO_DIAS,
  ROTA_AJUDA,
  diasDesdeRevisao,
  estatisticasIniciais,
  governanca,
  consumirContextoArtigo,
  guardarContextoArtigo,
  hashDoArtigo,
  lerRotaAjuda,
  marcarRevisado,
  percentualUtil,
  registrarVisualizacao,
  registrarVoto,
  textoContextoArtigo,
} from './helpcenter';

const agora = local(2026, 12, 23, 10);

describe('base pública', () => {
  it('tem os 45 artigos', () => {
    expect(ARTIGOS).toHaveLength(45);
  });

  it('estatísticas iniciais são determinísticas e cobrem todos os artigos', () => {
    const a = estatisticasIniciais(ARTIGOS, agora);
    const b = estatisticasIniciais(ARTIGOS, agora);
    expect(a).toEqual(b);
    expect(Object.keys(a)).toHaveLength(45);
    for (const e of Object.values(a)) {
      expect(e.visualizacoes).toBeGreaterThan(0);
      expect(e.util + e.naoUtil).toBeLessThanOrEqual(e.visualizacoes);
    }
  });
});

describe('visualização, voto e revisão', () => {
  const id = ARTIGOS[0].id;

  it('não muta o objeto original', () => {
    const s0 = estatisticasIniciais(ARTIGOS, agora);
    const antes = s0[id].visualizacoes;
    const s1 = registrarVisualizacao(s0, id, agora);
    expect(s1[id].visualizacoes).toBe(antes + 1);
    expect(s1[id].ultimaVisualizacao).toBe(agora.toISOString());
    expect(s0[id].visualizacoes).toBe(antes);
  });

  it('votos sim/não alimentam o % útil', () => {
    let s = registrarVoto({}, 'novo', true, agora);
    s = registrarVoto(s, 'novo', true, agora);
    s = registrarVoto(s, 'novo', false, agora);
    expect(s.novo).toMatchObject({ util: 2, naoUtil: 1 });
    expect(Math.round(percentualUtil(s.novo)!)).toBe(67);
    expect(percentualUtil({ util: 0, naoUtil: 0 })).toBeNull();
  });

  it('marcar revisado zera os dias desde a revisão', () => {
    const s = marcarRevisado({ x: { visualizacoes: 1, util: 0, naoUtil: 0, ultimaVisualizacao: null, revisadoEm: '2025-01-01' } }, 'x', agora);
    expect(diasDesdeRevisao(s.x, agora)).toBe(0);
    expect(diasDesdeRevisao({ revisadoEm: '2026-12-13' }, agora)).toBe(10);
  });
});

describe('governança', () => {
  const [a, b, c] = ARTIGOS;
  const stats = {
    [a.id]: { visualizacoes: 100, util: 1, naoUtil: 9, ultimaVisualizacao: null, revisadoEm: '2026-12-01' },
    [b.id]: { visualizacoes: 50, util: 9, naoUtil: 1, ultimaVisualizacao: null, revisadoEm: '2025-01-10' },
    [c.id]: { visualizacoes: 10, util: 0, naoUtil: 2, ultimaVisualizacao: null, revisadoEm: '2026-11-01' },
  };
  const g = governanca([a, b, c], stats, agora);

  it('mais vistos em ordem decrescente', () => {
    expect(g.maisVistos.map((l) => l.artigo.id)).toEqual([a.id, b.id, c.id]);
    expect(g.totalVisualizacoes).toBe(160);
  });

  it('menos úteis exige um mínimo de votos (não julga por 2 votos)', () => {
    expect(g.menosUteis.map((l) => l.artigo.id)).toEqual([a.id, b.id]);
  });

  it(`desatualizados: sem revisão há mais de ${LIMITE_DESATUALIZADO_DIAS} dias`, () => {
    expect(g.desatualizados.map((l) => l.artigo.id)).toEqual([b.id]);
  });

  it('% útil geral pondera todos os votos', () => {
    expect(g.totalVotos).toBe(22);
    expect(Math.round(g.percentualUtilGeral!)).toBe(45);
  });
});

describe('rota pública', () => {
  it('lê #/ajuda e #/ajuda/<artigo>', () => {
    expect(lerRotaAjuda(ROTA_AJUDA)).toEqual({});
    expect(lerRotaAjuda('#/ajuda/kb-wifi')).toEqual({ artigoId: 'kb-wifi' });
    expect(lerRotaAjuda('#/ajuda?q=vpn')).toEqual({});
    expect(lerRotaAjuda('')).toBeNull();
    expect(lerRotaAjuda('#/ajudante')).toBeNull();
    expect(lerRotaAjuda('#conteudo')).toBeNull();
  });

  it('hashDoArtigo faz ida e volta', () => {
    expect(lerRotaAjuda(hashDoArtigo('kb com espaço'))).toEqual({ artigoId: 'kb com espaço' });
    expect(hashDoArtigo()).toBe(ROTA_AJUDA);
  });
});

describe('contexto do artigo que não resolveu', () => {
  function armazenamentoFalso() {
    const mapa = new Map<string, string>();
    return {
      getItem: (k: string) => mapa.get(k) ?? null,
      setItem: (k: string, v: string) => void mapa.set(k, v),
      removeItem: (k: string) => void mapa.delete(k),
    };
  }

  it('monta a frase da descrição e limita o título', () => {
    expect(textoContextoArtigo('Wi-Fi não conecta')).toBe("Tentei o guia 'Wi-Fi não conecta' e não resolveu.");
    expect(textoContextoArtigo('a\n  b')).toBe("Tentei o guia 'a b' e não resolveu.");
    expect(textoContextoArtigo('x'.repeat(300)).length).toBeLessThan(200);
  });

  it('guarda, consome uma única vez e apaga', () => {
    const a = armazenamentoFalso();
    expect(consumirContextoArtigo(a)).toBeNull();
    guardarContextoArtigo(a, 'Impressora offline');
    expect(consumirContextoArtigo(a)).toBe("Tentei o guia 'Impressora offline' e não resolveu.");
    expect(consumirContextoArtigo(a)).toBeNull();
  });

  it('dado inválido no armazenamento vira null, sem quebrar', () => {
    const a = armazenamentoFalso();
    a.setItem('helpdesk-pro-contexto-artigo', 'não é json');
    expect(consumirContextoArtigo(a)).toBeNull();
    a.setItem('helpdesk-pro-contexto-artigo', JSON.stringify({ titulo: 42 }));
    expect(consumirContextoArtigo(a)).toBeNull();
  });
});
