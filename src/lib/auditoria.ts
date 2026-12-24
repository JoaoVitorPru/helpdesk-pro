// Trilha de auditoria: quem fez o quê, quando. Puro (quem grava é a camada de operação).

import { ROTULO_PRIORIDADE, ROTULO_STATUS, gerarCsv, type Chamado, type Usuario } from './domain';

export type AcaoAuditoria =
  | 'sessao.entrar'
  | 'sessao.sair'
  | 'chamado.criar'
  | 'chamado.alterar'
  | 'chamado.comentar'
  | 'chamado.avaliar'
  | 'email.importar'
  | 'email.responder'
  | 'macro.aplicar'
  | 'config.alterar'
  | 'automacao.executar'
  | 'lgpd.exportar'
  | 'lgpd.apagar'
  | 'demo.restaurar'
  // 5.0 — Onda 2
  | 'chamado.transferir'
  | 'aprovacao.decidir'
  | 'tempo.apontar'
  | 'chat.converter'
  | 'relatorio.exportar'
  // 7.0 — Onda 4
  | 'itil.alterar'
  | 'plantao.alterar'
  | 'cargos.alterar'
  | 'backup.exportar'
  | 'backup.restaurar'
  // 8.5 — Onda 5
  | 'assistente.usar'
  | 'assistente.alterar'
  | 'mfa.alterar'
  | 'correlacao.decidir'
  | 'retencao.aplicar';

export const ROTULO_ACAO: Record<AcaoAuditoria, string> = {
  'sessao.entrar': 'Entrou',
  'sessao.sair': 'Saiu',
  'chamado.criar': 'Criou chamado',
  'chamado.alterar': 'Alterou chamado',
  'chamado.comentar': 'Comentou',
  'chamado.avaliar': 'Avaliou atendimento',
  'email.importar': 'Importou e-mail',
  'email.responder': 'Respondeu por e-mail',
  'macro.aplicar': 'Aplicou macro',
  'config.alterar': 'Alterou configuração',
  'automacao.executar': 'Automação executada',
  'lgpd.exportar': 'Exportou os próprios dados',
  'lgpd.apagar': 'Apagou os próprios dados',
  'demo.restaurar': 'Restaurou dados de exemplo',
  'chamado.transferir': 'Transferiu de equipe',
  'aprovacao.decidir': 'Decidiu aprovação',
  'tempo.apontar': 'Apontou tempo',
  'chat.converter': 'Converteu chat em chamado',
  'relatorio.exportar': 'Exportou relatório',
  'itil.alterar': 'Alterou problema/mudança (ITIL)',
  'plantao.alterar': 'Alterou escala de plantão',
  'cargos.alterar': 'Alterou cargos/permissões',
  'backup.exportar': 'Exportou backup',
  'backup.restaurar': 'Restaurou backup',
  'assistente.usar': 'Usou o assistente local',
  'assistente.alterar': 'Ligou/desligou o assistente',
  'mfa.alterar': 'Alterou a verificação em duas etapas',
  'correlacao.decidir': 'Decidiu correlação de chamados',
  'retencao.aplicar': 'Aplicou retenção LGPD',
};

export interface RegistroAuditoria {
  id: string;
  em: string;
  ator: string;
  papel: Usuario['papel'] | 'sistema';
  acao: AcaoAuditoria;
  /** Código do chamado ou nome da configuração afetada. */
  alvo: string;
  detalhe: string;
}

export const LIMITE_AUDITORIA = 1000;

let seq = 0;

export function novoRegistro(
  ator: Pick<Usuario, 'nome' | 'papel'> | 'sistema',
  acao: AcaoAuditoria,
  alvo: string,
  detalhe = '',
  agora: Date = new Date(),
): RegistroAuditoria {
  return {
    id: `au-${agora.getTime().toString(36)}-${(++seq).toString(36)}`,
    em: agora.toISOString(),
    ator: ator === 'sistema' ? 'Automação' : ator.nome,
    papel: ator === 'sistema' ? 'sistema' : ator.papel,
    acao,
    alvo,
    detalhe,
  };
}

/** Acrescenta mantendo só os mais recentes (o mais novo primeiro). */
export function anexarAuditoria(lista: RegistroAuditoria[], novos: RegistroAuditoria[], limite = LIMITE_AUDITORIA): RegistroAuditoria[] {
  return [...novos.slice().reverse(), ...lista].slice(0, limite);
}

/** O que mudou entre duas versões do chamado, em frases curtas (para a auditoria). */
export function descreverMudancas(anterior: Chamado, novo: Chamado): string[] {
  const m: string[] = [];
  if (anterior.status !== novo.status) m.push(`status ${ROTULO_STATUS[anterior.status]} → ${ROTULO_STATUS[novo.status]}`);
  if (anterior.prioridade !== novo.prioridade)
    m.push(`prioridade ${ROTULO_PRIORIDADE[anterior.prioridade]} → ${ROTULO_PRIORIDADE[novo.prioridade]}`);
  if (anterior.tecnico !== novo.tecnico) m.push(`técnico ${anterior.tecnico ?? 'nenhum'} → ${novo.tecnico ?? 'nenhum'}`);
  if (anterior.categoria !== novo.categoria) m.push(`categoria ${anterior.categoria} → ${novo.categoria}`);
  if ((anterior.ativoId ?? null) !== (novo.ativoId ?? null)) m.push(novo.ativoId ? 'equipamento vinculado' : 'equipamento desvinculado');
  return m;
}

export interface FiltroAuditoria {
  busca: string;
  ator: string | 'todos';
  acao: AcaoAuditoria | 'todas';
}

export function filtrarAuditoria(lista: RegistroAuditoria[], f: FiltroAuditoria): RegistroAuditoria[] {
  const t = f.busca.trim().toLowerCase();
  return lista.filter((r) => {
    if (f.ator !== 'todos' && r.ator !== f.ator) return false;
    if (f.acao !== 'todas' && r.acao !== f.acao) return false;
    if (t && !`${r.ator} ${r.alvo} ${r.detalhe} ${ROTULO_ACAO[r.acao]}`.toLowerCase().includes(t)) return false;
    return true;
  });
}

export function auditoriaParaCsv(lista: RegistroAuditoria[]): string {
  const dataLegivel = (iso: string) => {
    const d = new Date(iso);
    return Number.isFinite(d.getTime())
      ? d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : iso;
  };
  const papel = (p: RegistroAuditoria['papel']) => (p === 'tecnico' ? 'Técnico' : p === 'sistema' ? 'Sistema' : 'Solicitante');
  return gerarCsv([
    ['Quando', 'Quem', 'Papel', 'Ação', 'Alvo', 'Detalhe'],
    ...lista.map((r) => [dataLegivel(r.em), r.ator, papel(r.papel), ROTULO_ACAO[r.acao], r.alvo, r.detalhe]),
  ]);
}
