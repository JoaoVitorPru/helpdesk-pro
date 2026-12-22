// Regras de completude do atendimento — escalonamento automático por SLA e
// rascunho de resposta a partir da base de conhecimento. Puras, sem UI.

import {
  ROTULO_PRIORIDADE,
  parsearConteudo,
  progressoSla,
  type Artigo,
  type Chamado,
  type Prioridade,
} from './domain';

/** Fração do prazo de SLA consumida sem atendimento a partir da qual o chamado é escalonado. */
export const LIMIAR_ESCALONAMENTO = 0.25;

const PREFIXO_ESCALONAMENTO = 'Escalonamento automático';

export interface Escalonamento {
  de: Prioridade;
  para: Prioridade;
  motivo: string;
  notificarGestor: true;
}

/** Indica se o chamado já passou por escalonamento automático (evita repetir). */
export function jaEscalonado(chamado: Chamado): boolean {
  return chamado.historico.some((e) => e.descricao.startsWith(PREFIXO_ESCALONAMENTO));
}

/**
 * Avalia se o chamado deve ser escalonado: ainda aberto (sem atendimento),
 * prioridade alta ou crítica, com pelo menos LIMIAR_ESCALONAMENTO do prazo
 * consumido e sem escalonamento anterior. Alta sobe para crítica; crítica
 * permanece crítica e o escalonamento consiste em notificar a gestão.
 */
export function avaliarEscalonamento(
  chamado: Chamado,
  agora: Date = new Date(),
): Escalonamento | null {
  if (chamado.status !== 'aberto') return null;
  if (chamado.prioridade !== 'alta' && chamado.prioridade !== 'critica') return null;
  if (jaEscalonado(chamado)) return null;
  const progresso = progressoSla(chamado, agora);
  if (progresso < LIMIAR_ESCALONAMENTO) return null;

  const percentual = Math.floor(progresso * 100);
  const rotulo = ROTULO_PRIORIDADE[chamado.prioridade].toLowerCase();
  return {
    de: chamado.prioridade,
    para: 'critica',
    motivo: `${percentual}% do prazo de SLA (prioridade ${rotulo}) consumido sem início de atendimento.`,
    notificarGestor: true,
  };
}

/** Aplica o escalonamento, se cabível, retornando um novo chamado; senão retorna o próprio. */
export function aplicarEscalonamento(chamado: Chamado, agora: Date = new Date()): Chamado {
  const esc = avaliarEscalonamento(chamado, agora);
  if (!esc) return chamado;
  const iso = agora.toISOString();
  const mudanca =
    esc.de === esc.para
      ? `prioridade já ${ROTULO_PRIORIDADE[esc.para]}, gestão notificada`
      : `prioridade alterada de ${ROTULO_PRIORIDADE[esc.de]} para ${ROTULO_PRIORIDADE[esc.para]}, gestão notificada`;
  return {
    ...chamado,
    prioridade: esc.para,
    atualizadoEm: iso,
    historico: [
      ...chamado.historico,
      {
        id: `ev-${agora.getTime()}-${chamado.historico.length}-esc`,
        descricao: `${PREFIXO_ESCALONAMENTO}: ${mudanca}. ${esc.motivo}`,
        criadoEm: iso,
      },
    ],
  };
}

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? '';
}

/**
 * Monta um rascunho editável de resposta do técnico ao solicitante com base em
 * um artigo da base de conhecimento. Usa os passos numerados do artigo; se não
 * houver, usa os parágrafos de texto.
 */
export function montarRascunhoResposta(
  chamado: Chamado,
  artigo: Artigo,
  nomeTecnico: string,
): string {
  const blocos = parsearConteudo(artigo.conteudo);
  const passos = blocos.filter((b) => b.tipo === 'passo').map((b) => b.texto);
  const paragrafos = blocos.filter((b) => b.tipo === 'texto').map((b) => b.texto);

  const nome = primeiroNome(chamado.solicitante);
  const saudacao = nome ? `Olá, ${nome}, tudo bem?` : 'Olá, tudo bem?';
  const contexto = `Sobre o chamado ${chamado.codigo} (“${chamado.titulo}”): esse caso costuma ser resolvido com as orientações do nosso artigo “${artigo.titulo}”.`;

  const partes: string[] = [saudacao, contexto];
  if (passos.length > 0) {
    partes.push(
      'Pode seguir estes passos, por favor?',
      passos.map((p, i) => `${i + 1}. ${p}`).join('\n'),
    );
  } else if (paragrafos.length > 0) {
    partes.push('Segue a orientação:', paragrafos.join('\n\n'));
  }
  partes.push(
    'Depois me avise se deu certo. Se o problema continuar, me conte o que apareceu na tela que eu sigo com você.',
    `Abraço,\n${nomeTecnico.trim()}`,
  );
  return partes.join('\n\n');
}
