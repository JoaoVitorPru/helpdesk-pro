import {
  aguardandoDesde,
  estadoSla,
  filtrarChamados,
  formatarDuracao,
  prazoSla,
  situacaoPrimeiraResposta,
  type Chamado,
  type Filtros,
  type OrdemFila,
  type Prioridade,
} from './domain';

/**
 * Por que o chamado está em "Precisa de você agora". Cada chamado entra em UM
 * grupo só — o primeiro desta ordem que se aplica (é também a ordem da lista):
 * 1. 'vencido'            — aberto/em atendimento com SLA de resolução vencido;
 * 2. 'resposta_vencida'   — aberto/em atendimento com a 1ª resposta atrasada;
 * 3. 'sem_tecnico'        — aberto, sem técnico, há mais de LIMIAR_SEM_TECNICO_HORAS;
 * 4. 'aguardando_vencido' — aguardando o solicitante com o SLA já vencido;
 * 5. 'risco'              — aberto/em atendimento com SLA em risco (≥ 75% do prazo);
 * 6. 'meu'                — ativo, atribuído a quem está logado.
 */
export type MotivoHoje = 'vencido' | 'resposta_vencida' | 'sem_tecnico' | 'aguardando_vencido' | 'risco' | 'meu';

export const ORDEM_MOTIVO: MotivoHoje[] = ['vencido', 'resposta_vencida', 'sem_tecnico', 'aguardando_vencido', 'risco', 'meu'];

/**
 * Sem técnico há mais que isto (tempo corrido desde a abertura) = parado.
 * Mesmo limiar da regra pronta "Sem resposta há 4 horas" (lib/regras.ts).
 */
export const LIMIAR_SEM_TECNICO_HORAS = 4;

export interface ItemHoje {
  chamado: Chamado;
  motivo: MotivoHoje;
}

const PESO: Record<Prioridade, number> = { critica: 0, alta: 1, media: 2, baixa: 3 };

function motivoDe(c: Chamado, agora: Date, nomeUsuario?: string): MotivoHoje | null {
  const ativoTrabalho = c.status === 'aberto' || c.status === 'em_atendimento';
  if (!ativoTrabalho && c.status !== 'aguardando_solicitante') return null;
  const sla = estadoSla(c, agora);
  if (ativoTrabalho) {
    if (sla === 'vencido') return 'vencido';
    if (situacaoPrimeiraResposta(c, agora).estado === 'vencida') return 'resposta_vencida';
    const idade = (agora.getTime() - new Date(c.criadoEm).getTime()) / 3_600_000;
    if (c.status === 'aberto' && !c.tecnico && Number.isFinite(idade) && idade > LIMIAR_SEM_TECNICO_HORAS) return 'sem_tecnico';
    if (sla === 'risco') return 'risco';
  } else if (sla === 'vencido') {
    return 'aguardando_vencido';
  }
  return nomeUsuario && c.tecnico === nomeUsuario ? 'meu' : null;
}

/**
 * Fila "Precisa de você agora" da tela Hoje, na ordem dos grupos de `MotivoHoje`.
 * Dentro de cada grupo, a prioridade mais alta primeiro e, no empate, o prazo
 * mais antigo (o mais atrasado). Ignora o período do painel: o que venceu no
 * mês passado continua precisando de alguém hoje.
 */
export function precisaDeVoce(chamados: Chamado[], agora: Date, nomeUsuario?: string): ItemHoje[] {
  const itens: (ItemHoje & { prazo: number })[] = [];
  for (const c of chamados) {
    const motivo = motivoDe(c, agora, nomeUsuario);
    if (!motivo) continue;
    const prazo = prazoSla(c, undefined, agora).getTime();
    itens.push({ chamado: c, motivo, prazo: Number.isFinite(prazo) ? prazo : Number.MAX_SAFE_INTEGER });
  }
  return itens
    .sort(
      (a, b) =>
        ORDEM_MOTIVO.indexOf(a.motivo) - ORDEM_MOTIVO.indexOf(b.motivo) ||
        PESO[a.chamado.prioridade] - PESO[b.chamado.prioridade] ||
        a.prazo - b.prazo,
    )
    .map(({ chamado, motivo }) => ({ chamado, motivo }));
}

/** Rótulo curto do motivo, para a linha da lista de Hoje. */
export function rotuloMotivo(item: ItemHoje, agora: Date): string {
  const c = item.chamado;
  switch (item.motivo) {
    case 'vencido':
      return 'prazo vencido';
    case 'resposta_vencida':
      return 'sem 1ª resposta no prazo';
    case 'sem_tecnico':
      return `sem técnico há ${formatarDuracao((agora.getTime() - new Date(c.criadoEm).getTime()) / 3_600_000)}`;
    case 'aguardando_vencido': {
      const desde = aguardandoDesde(c);
      return desde
        ? `esperando resposta há ${formatarDuracao((agora.getTime() - desde.getTime()) / 3_600_000)} · prazo vencido`
        : 'esperando resposta · prazo vencido';
    }
    case 'risco':
      return 'prazo perto de vencer';
    case 'meu':
      return 'na sua fila';
  }
}

/**
 * Filtro da fila com o recorte "Precisa de você" (que depende de agora e de
 * quem está logado, por isso fica aqui e não em domain.filtrarChamados).
 */
export function filtrarFila(
  chamados: Chamado[],
  filtros: Filtros,
  ordem: OrdemFila,
  agora: Date,
  nomeUsuario: string,
): Chamado[] {
  const base = filtros.precisaDeVoce
    ? (() => {
        const ids = new Set(precisaDeVoce(chamados, agora, nomeUsuario).map((i) => i.chamado.id));
        return chamados.filter((c) => ids.has(c.id));
      })()
    : chamados;
  return filtrarChamados(base, filtros, ordem, agora);
}
