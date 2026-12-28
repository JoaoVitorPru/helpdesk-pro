// Histórico do chamado em linguagem simples (só exibição do solicitante).
// Fora de lib/papeis para não pesar no bundle inicial: quem usa é o detalhe.
import { ROTULO_STATUS, STATUS_LIST } from './domain';
import { ROTULO_STATUS_SIMPLES } from './papeis';

/**
 * Histórico na língua de quem pede (exibição; o dado gravado não muda).
 * Evento interno da equipe (regra, macro, tag, campo, lote, tempo apontado…)
 * devolve null: ele não é escondido do técnico, só não aparece para quem
 * pediu — a conversa e as mudanças de situação contam a história dele.
 * O que não casa com padrão conhecido e não traz jargão passa como está.
 */
export function traduzirHistoricoSolicitante(descricao: string): string | null {
  const texto = descricao.replace(/\s*\[(?:regra|macro):[^\]]+\]/g, '').trim();
  const mStatus = /^Status alterado de .+? para (.+?)(?: \(.*\))?$/.exec(texto);
  if (mStatus) {
    const para = STATUS_LIST.find((st) => ROTULO_STATUS[st] === mStatus[1]);
    if (para) return `Seu pedido agora está: ${ROTULO_STATUS_SIMPLES[para].toLowerCase()}`;
    return 'A situação do seu pedido mudou';
  }
  const mAtrib = /^Atribuído para (.+)$/.exec(texto);
  if (mAtrib) return `${mAtrib[1]} passou a cuidar do seu pedido`;
  if (/^Atribuição removida/.test(texto)) return 'A equipe vai definir quem cuida do seu pedido';
  if (texto.startsWith('Escalonamento automático'))
    return 'A equipe foi avisada para dar prioridade ao seu pedido';
  if (/^Chamado (aberto|criado)( por .+)?$/.test(texto)) return 'Você abriu este pedido';
  if (/^(Chamado )?(criado|aberto) (pelo|via|por) (catálogo|serviço)/i.test(texto))
    return 'Você abriu este pedido por um serviço';
  if (/^(Chamado )?(criado|aberto) (pelo|via|por) e-?mail/i.test(texto))
    return 'Seu pedido chegou por e-mail';
  if (/^Registrado por .+/.test(texto)) return 'A equipe registrou este pedido para você';
  if (/^Comentário de .+/.test(texto)) return 'Você recebeu uma mensagem na conversa';
  if (/confirmou que o problema foi resolvido$/.test(texto)) return 'Você confirmou que o problema foi resolvido';
  const mAval = /^Atendimento avaliado pelo solicitante: (\d) de 5/.exec(texto);
  if (mAval) return `Você avaliou o atendimento com ${mAval[1]} de 5`;
  if (/^Lembrete automático/.test(texto)) return 'Enviamos um lembrete pedindo sua resposta';
  const mFechado = /^Fechado automaticamente após (\d+) dias/.exec(texto);
  if (mFechado) return `Seu pedido foi concluído depois de ${mFechado[1]} dias sem resposta`;
  if (/^Aguardando aprovação/.test(texto)) return 'Seu pedido está aguardando uma aprovação interna';
  const mAprov = /^Etapa “[^”]+” (aprovada|recusada)/.exec(texto);
  if (mAprov) return mAprov[1] === 'aprovada' ? 'Uma aprovação do seu pedido foi concluída' : 'Uma aprovação do seu pedido não foi liberada';
  if (/^Mesclado em (CH-[\w-]+)/.test(texto)) return 'Este pedido foi juntado a outro igual, e o atendimento continua lá';
  if (/separado em chamado novo/.test(texto)) return 'Um assunto deste pedido virou um pedido separado';
  if (/^(Vinculado como filho|Desvinculado do chamado pai)/.test(texto)) return null;
  if (/^Resolvido pelo problema/.test(texto)) return 'A equipe resolveu a causa deste problema';
  if (/^(Prioridade|Categoria|Equipamento|Ativo|Departamento|Empresa) alterad[oa]/.test(texto)) return null;
  if (/^(Tag (adicionada|removida)|Macro |Automação|Aviso da automação|Ação em lote|Distribuição automática|Transferido para a equipe|Equipe alterada|Campo |Tempo apontado|Apontamento|Seguidores|Plantão|Plantonista)/.test(texto)) return null;
  if (/^[^:]{1,60}: .+/.test(texto) && /(campo|tag|macro|regra|automação|lote|ola|sla)/i.test(texto)) return null;
  // Rede de segurança: jargão interno nunca chega a quem pediu.
  if (/\b(SLA|OLA|macro|automação|regra interna|nota interna|triagem|escalonamento|CMDB|ITIL|webhook)\b/i.test(texto)) return null;
  return texto;
}

