import { estadoSla, prazoSla, type Chamado, type Prioridade } from './domain';

export type MotivoHoje = 'vencido' | 'risco' | 'meu';

/**
 * Fila "Precisa de você agora" da tela Hoje: chamados ativos com SLA vencido,
 * em risco e os da minha fila, nessa ordem. Dentro de cada grupo, a prioridade
 * mais alta primeiro e, no empate, o prazo mais antigo (o mais atrasado).
 * Ignora o período do painel: o que venceu no mês passado continua precisando
 * de alguém hoje.
 */
export function precisaDeVoce(
  chamados: Chamado[],
  agora: Date,
  nomeUsuario?: string,
): { chamado: Chamado; motivo: MotivoHoje }[] {
  const peso: Record<Prioridade, number> = { critica: 0, alta: 1, media: 2, baixa: 3 };
  const ordem: Record<MotivoHoje, number> = { vencido: 0, risco: 1, meu: 2 };
  const itens: { chamado: Chamado; motivo: MotivoHoje; prazo: number }[] = [];
  for (const c of chamados) {
    if (c.status !== 'aberto' && c.status !== 'em_atendimento') continue;
    const sla = estadoSla(c, agora);
    const motivo: MotivoHoje | null =
      sla === 'vencido' ? 'vencido' : sla === 'risco' ? 'risco' : nomeUsuario && c.tecnico === nomeUsuario ? 'meu' : null;
    if (motivo) itens.push({ chamado: c, motivo, prazo: prazoSla(c).getTime() });
  }
  return itens
    .sort(
      (a, b) =>
        ordem[a.motivo] - ordem[b.motivo] ||
        peso[a.chamado.prioridade] - peso[b.chamado.prioridade] ||
        a.prazo - b.prazo,
    )
    .map(({ chamado, motivo }) => ({ chamado, motivo }));
}
