import { describe, expect, it } from 'vitest';
import {
  CATALOGO_INTEGRACOES,
  alternarConexao,
  estadoIntegracao,
  resumoMarketplace,
  rotuloIntegracao,
  type ConexaoIntegracao,
} from './marketplace';

const item = (id: string) => CATALOGO_INTEGRACOES.find((i) => i.id === id)!;

describe('marketplace de integrações', () => {
  it('catálogo cobre comunicação, identidade, dados e desenvolvimento', () => {
    const categorias = new Set(CATALOGO_INTEGRACOES.map((i) => i.categoria));
    expect(categorias.size).toBeGreaterThanOrEqual(4);
    expect(CATALOGO_INTEGRACOES.length).toBeGreaterThanOrEqual(10);
  });

  it('nativa tem selo honesto por modo; WhatsApp exige custo e não conecta aqui', () => {
    // Na demo, API/webhooks são simulados; e-mail é parcial; só o chat funciona.
    expect(estadoIntegracao(item('api-rest'), [], 'demo')).toBe('simulado-aqui');
    expect(estadoIntegracao(item('webhooks'), [], 'demo')).toBe('simulado-aqui');
    expect(estadoIntegracao(item('email'), [], 'demo')).toBe('parcial');
    expect(estadoIntegracao(item('chat'), [], 'demo')).toBe('funciona-no-app');
    // Na conta real, API funciona; webhooks são parciais (envio fora do app).
    expect(estadoIntegracao(item('api-rest'), [], 'real')).toBe('funciona-no-app');
    expect(estadoIntegracao(item('webhooks'), [], 'real')).toBe('parcial');
    expect(estadoIntegracao(item('email'), [], 'real')).toBe('parcial');
    expect(rotuloIntegracao(item('email'), 'parcial')).toBe('Parcial — falta provedor');
    expect(rotuloIntegracao(item('api-rest'), 'simulado-aqui')).toBe('Simulado aqui');
    expect(estadoIntegracao(item('whatsapp'), [])).toBe('requer-custo');
    expect(alternarConexao([], item('whatsapp'), 'João')).toEqual([]);
    expect(alternarConexao([], item('api-rest'), 'João')).toEqual([]);
  });

  it('simulada conecta e desconecta registrando quem e quando', () => {
    const agora = new Date('2026-12-23T12:00:00Z');
    const conectadas = alternarConexao([], item('slack'), 'Alex Ribeiro', agora);
    expect(conectadas).toEqual([
      { integracaoId: 'slack', conectadaEm: agora.toISOString(), porQuem: 'Alex Ribeiro' },
    ]);
    expect(estadoIntegracao(item('slack'), conectadas)).toBe('conectada-simulada');
    expect(alternarConexao(conectadas, item('slack'), 'João')).toEqual([]);
  });

  it('resumo não infla o contador com nativas', () => {
    const conexoes: ConexaoIntegracao[] = [
      { integracaoId: 'slack', conectadaEm: '2026-12-23T12:00:00Z', porQuem: 'João' },
    ];
    const demo = resumoMarketplace(conexoes, 'demo');
    expect(demo.total).toBe(CATALOGO_INTEGRACOES.length);
    expect(demo.funcionando).toBe(1); // só o chat, na demo
    expect(demo.simuladasConectadas).toBe(1);
    expect(demo.conectaveis).toBe(CATALOGO_INTEGRACOES.filter((i) => i.natureza === 'simulada').length);
    expect(resumoMarketplace(conexoes, 'real').funcionando).toBe(2); // API + chat
  });
});
