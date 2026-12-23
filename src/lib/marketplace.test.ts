import { describe, expect, it } from 'vitest';
import {
  CATALOGO_INTEGRACOES,
  alternarConexao,
  estadoIntegracao,
  resumoMarketplace,
  type ConexaoIntegracao,
} from './marketplace';

const item = (id: string) => CATALOGO_INTEGRACOES.find((i) => i.id === id)!;

describe('marketplace de integrações', () => {
  it('catálogo cobre comunicação, identidade, dados e desenvolvimento', () => {
    const categorias = new Set(CATALOGO_INTEGRACOES.map((i) => i.categoria));
    expect(categorias.size).toBeGreaterThanOrEqual(4);
    expect(CATALOGO_INTEGRACOES.length).toBeGreaterThanOrEqual(10);
  });

  it('nativa já está conectada; WhatsApp exige custo e não conecta aqui', () => {
    expect(estadoIntegracao(item('api-rest'), [])).toBe('conectada');
    expect(estadoIntegracao(item('whatsapp'), [])).toBe('requer-custo');
    expect(alternarConexao([], item('whatsapp'), 'João')).toEqual([]);
    expect(alternarConexao([], item('api-rest'), 'João')).toEqual([]);
  });

  it('simulada conecta e desconecta registrando quem e quando', () => {
    const agora = new Date('2026-12-23T12:00:00Z');
    const conectadas = alternarConexao([], item('slack'), 'João Prudencio', agora);
    expect(conectadas).toEqual([
      { integracaoId: 'slack', conectadaEm: agora.toISOString(), porQuem: 'João Prudencio' },
    ]);
    expect(estadoIntegracao(item('slack'), conectadas)).toBe('conectada-simulada');
    expect(alternarConexao(conectadas, item('slack'), 'João')).toEqual([]);
  });

  it('resumo conta conectadas reais e simuladas separadas', () => {
    const conexoes: ConexaoIntegracao[] = [
      { integracaoId: 'slack', conectadaEm: '2026-12-23T12:00:00Z', porQuem: 'João' },
    ];
    const r = resumoMarketplace(conexoes);
    expect(r.total).toBe(CATALOGO_INTEGRACOES.length);
    expect(r.conectadas).toBe(4);
    expect(r.simuladasConectadas).toBe(1);
  });
});
