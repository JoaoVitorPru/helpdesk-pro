import { describe, expect, it } from 'vitest';
import { chamadoTeste, comentarioTeste } from './fabricaTeste';
import {
  WEBHOOKS_PADRAO,
  eventosDaMudanca,
  exemploPayloadSupabase,
  montarPayload,
  resumoDisparo,
  simularDisparos,
  validarWebhook,
  type Webhook,
} from './webhooks';

const agora = new Date('2026-03-09T13:00:00.000Z');
const antes = chamadoTeste({ codigo: 'CH-1049' });

describe('eventosDaMudanca', () => {
  it('criação, status, atribuição, prioridade e comentário', () => {
    expect(eventosDaMudanca(null, antes)).toEqual(['chamado.criado']);
    const depois = {
      ...antes,
      status: 'em_atendimento' as const,
      tecnico: 'Marina Costa',
      prioridade: 'alta' as const,
      comentarios: [comentarioTeste()],
    };
    expect(eventosDaMudanca(antes, depois)).toEqual([
      'chamado.status_alterado',
      'chamado.atribuido',
      'chamado.prioridade_alterada',
      'chamado.comentado',
    ]);
  });

  it('tirar o técnico não é “atribuído”; nada mudou = nenhum evento', () => {
    expect(eventosDaMudanca({ ...antes, tecnico: 'X' }, { ...antes, tecnico: null })).toEqual([]);
    expect(eventosDaMudanca(antes, { ...antes })).toEqual([]);
  });
});

describe('payload', () => {
  it('leva o chamado e os valores anteriores', () => {
    const depois = { ...antes, status: 'em_atendimento' as const };
    const p = montarPayload('chamado.status_alterado', depois, antes, agora);
    expect(p).toMatchObject({
      evento: 'chamado.status_alterado',
      enviado_em: agora.toISOString(),
      chamado: { codigo: 'CH-1049', status: 'em_atendimento' },
      anterior: { status: 'aberto' },
    });
  });

  it('comentário vai cortado em 280 caracteres', () => {
    const depois = { ...antes, comentarios: [comentarioTeste({ texto: 'x'.repeat(400) })] };
    expect(montarPayload('chamado.comentado', depois, antes, agora).comentario?.texto).toHaveLength(280);
  });
});

describe('simularDisparos', () => {
  const webhooks: Webhook[] = [
    ...WEBHOOKS_PADRAO,
    { id: 'wh-off', nome: 'Desligado', url: 'https://x.example', eventos: ['chamado.criado'], ativo: false },
    { id: 'wh-coment', nome: 'Comentários', url: 'https://y.example', eventos: ['chamado.comentado'], ativo: true },
  ];

  it('só webhooks ativos inscritos no evento, sempre rotulados como simulado', () => {
    const d = simularDisparos(webhooks, null, antes, agora);
    expect(d.map((x) => x.webhookId)).toEqual(['wh-chat']);
    expect(d[0].resultado).toBe('simulado');
  });

  it('resumo legível com a transição de status', () => {
    const depois = { ...antes, status: 'em_atendimento' as const };
    const [d] = simularDisparos(webhooks, antes, depois, agora);
    expect(resumoDisparo(d)).toBe('Status alterado · CH-1049 · Aberto → Em atendimento');
  });
});

describe('validarWebhook', () => {
  it('exige nome, URL https e ao menos um evento', () => {
    const ok = { nome: 'Teams', url: 'https://hooks.example/abc', eventos: ['chamado.criado' as const] };
    expect(validarWebhook(ok)).toBeNull();
    expect(validarWebhook({ ...ok, nome: 'x' })).toMatch(/nome/);
    expect(validarWebhook({ ...ok, url: 'hooks.example' })).toMatch(/URL completa/);
    expect(validarWebhook({ ...ok, url: 'http://hooks.example' })).toMatch(/HTTPS/);
    expect(validarWebhook({ ...ok, eventos: [] })).toMatch(/evento/);
  });

  it('o exemplo do Supabase é JSON válido no formato de Database Webhook', () => {
    const p = JSON.parse(exemploPayloadSupabase());
    expect(p).toMatchObject({ type: 'UPDATE', table: 'chamados', schema: 'public' });
    expect(p.old_record.status).toBe('aberto');
  });
});
