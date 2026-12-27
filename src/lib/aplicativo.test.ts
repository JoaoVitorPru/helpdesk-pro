import { describe, expect, it } from 'vitest';
import { ATALHOS_APP, CHECKLIST_APP, deveNotificarLocal, telaDoAtalho } from './aplicativo';

describe('aplicativo instalável', () => {
  it('atalhos do ícone apontam para rotas que o app entende', () => {
    expect(ATALHOS_APP).toHaveLength(4);
    expect(telaDoAtalho('#/atalho/novo')).toBe('novo');
    expect(telaDoAtalho('#/atalho/chamados')).toBe('chamados');
    expect(telaDoAtalho('#/atalho/chat')).toBe('conversa');
    // Por papel: técnico cai na fila de chat da Entrada, não na tela do solicitante.
    expect(telaDoAtalho('#/atalho/chat', 'tecnico')).toBe('chat');
    expect(telaDoAtalho('#/atalho/chat', 'solicitante')).toBe('conversa');
    expect(telaDoAtalho('#/atalho/chamados', 'tecnico')).toBe('chamados');
    expect(telaDoAtalho('#/atalho/chamados', 'solicitante')).toBe('inicio');
    expect(telaDoAtalho('#/atalho/novo', 'tecnico')).toBe('novo');
    expect(telaDoAtalho('#/ajuda')).toBeNull();
    expect(telaDoAtalho('')).toBeNull();
  });

  it('checklist é honesto: loja nunca aparece como pronta', () => {
    const loja = CHECKLIST_APP.filter((i) => i.estado === 'loja');
    expect(loja.length).toBe(2);
    for (const item of loja) expect(item.detalhe).toMatch(/conta|Exige/);
    expect(CHECKLIST_APP.some((i) => i.estado === 'pronto')).toBe(true);
  });

  it('notificação local só com permissão e página em segundo plano', () => {
    expect(deveNotificarLocal('granted', false)).toBe(true);
    expect(deveNotificarLocal('granted', true)).toBe(false);
    expect(deveNotificarLocal('denied', false)).toBe(false);
    expect(deveNotificarLocal('indisponivel', false)).toBe(false);
  });
});
