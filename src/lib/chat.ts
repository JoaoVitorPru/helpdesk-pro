// Chat ao vivo: o visitante (central de ajuda pública ou solicitante logado)
// conversa com a TI; o técnico atende numa fila; a conversa vira chamado ao
// encerrar ou a pedido. Na demonstração há visitante e respostas simuladas,
// sempre marcadas como tal. Puro.

import type { Categoria, Prioridade } from './domain';

export type AutorChat = 'visitante' | 'tecnico' | 'sistema';
export type EstadoConversa = 'aguardando' | 'em_atendimento' | 'encerrada';
export type OrigemConversa = 'central' | 'portal' | 'simulada';

export interface MensagemChat {
  id: string;
  autor: AutorChat;
  nome: string;
  texto: string;
  em: string; // ISO
  /** Gerada pela demonstração (visitante ou técnico de mentira). */
  simulada?: boolean;
}

export interface Conversa {
  id: string;
  visitante: string;
  email?: string;
  origem: OrigemConversa;
  estado: EstadoConversa;
  tecnico: string | null;
  mensagens: MensagemChat[];
  criadaEm: string;
  atualizadaEm: string;
  encerradaEm?: string;
  /** Chamado gerado a partir da conversa. */
  chamadoCodigo?: string;
  /** O visitante pediu que a conversa vire chamado. */
  pedidoChamado?: boolean;
  /** Passo do roteiro do visitante simulado (só origem 'simulada'). */
  passoRoteiro?: number;
}

export const ROTULO_ESTADO_CONVERSA: Record<EstadoConversa, string> = {
  aguardando: 'Aguardando técnico',
  em_atendimento: 'Em conversa',
  encerrada: 'Encerrada',
};

let seq = 0;
const novoId = (prefixo: string, agora: Date) => `${prefixo}-${agora.getTime().toString(36)}-${(++seq).toString(36)}`;

function msg(autor: AutorChat, nome: string, texto: string, agora: Date, simulada?: boolean): MensagemChat {
  return { id: novoId('m', agora), autor, nome, texto, em: agora.toISOString(), ...(simulada ? { simulada: true } : {}) };
}

export function validarInicio(nome: string, texto: string): string | null {
  if (nome.trim().length < 2) return 'Diga seu nome para a TI saber com quem fala.';
  if (texto.trim().length < 3) return 'Escreva sua dúvida ou problema.';
  return null;
}

export function iniciarConversa(
  dados: { visitante: string; email?: string; texto: string; origem: OrigemConversa },
  agora: Date = new Date(),
): Conversa {
  const iso = agora.toISOString();
  const simulada = dados.origem === 'simulada';
  return {
    id: novoId('cv', agora),
    visitante: dados.visitante.trim(),
    ...(dados.email?.trim() ? { email: dados.email.trim() } : {}),
    origem: dados.origem,
    estado: 'aguardando',
    tecnico: null,
    mensagens: [
      msg('visitante', dados.visitante.trim(), dados.texto.trim(), agora, simulada),
      msg('sistema', 'HelpDesk Pro', 'Você entrou na fila do chat. Um técnico vai responder por aqui.', agora),
    ],
    criadaEm: iso,
    atualizadaEm: iso,
    ...(simulada ? { passoRoteiro: 0 } : {}),
  };
}

export type ResultadoChat = { ok: true; conversa: Conversa } | { ok: false; erro: string };

export function enviarMensagem(
  c: Conversa,
  autor: Exclude<AutorChat, 'sistema'>,
  nome: string,
  texto: string,
  agora: Date = new Date(),
  simulada = false,
): ResultadoChat {
  if (c.estado === 'encerrada') return { ok: false, erro: 'Esta conversa já foi encerrada.' };
  const t = texto.trim();
  if (!t) return { ok: false, erro: 'Escreva uma mensagem.' };
  if (t.length > 2000) return { ok: false, erro: 'Mensagem longa demais (máx. 2000 caracteres).' };
  // Segundo técnico não responde por cima: precisa assumir explicitamente.
  if (autor === 'tecnico' && c.tecnico && c.tecnico !== nome && !simulada)
    return { ok: false, erro: `Esta conversa está com ${c.tecnico}. Assuma a conversa antes de responder.` };
  if (autor === 'visitante' && c.visitante.trim().toLowerCase() !== nome.trim().toLowerCase() && !simulada)
    return { ok: false, erro: 'Esta conversa pertence a outra pessoa.' };
  const mensagens = [...c.mensagens];
  let { estado, tecnico } = c;
  if (autor === 'tecnico' && !tecnico) {
    tecnico = nome;
    estado = 'em_atendimento';
    mensagens.push(msg('sistema', 'HelpDesk Pro', `${nome} entrou na conversa.`, agora));
  }
  mensagens.push(msg(autor, nome, t, agora, simulada));
  return { ok: true, conversa: { ...c, estado, tecnico, mensagens, atualizadaEm: agora.toISOString() } };
}

export function assumirConversa(c: Conversa, tecnico: string, agora: Date = new Date()): ResultadoChat {
  if (c.estado === 'encerrada') return { ok: false, erro: 'Esta conversa já foi encerrada.' };
  if (c.tecnico === tecnico) return { ok: true, conversa: c };
  const texto = c.tecnico ? `${tecnico} assumiu a conversa (antes com ${c.tecnico}).` : `${tecnico} entrou na conversa.`;
  return {
    ok: true,
    conversa: {
      ...c,
      tecnico,
      estado: 'em_atendimento',
      mensagens: [...c.mensagens, msg('sistema', 'HelpDesk Pro', texto, agora)],
      atualizadaEm: agora.toISOString(),
    },
  };
}

export function encerrarConversa(c: Conversa, por: string, agora: Date = new Date()): Conversa {
  if (c.estado === 'encerrada') return c;
  const iso = agora.toISOString();
  return {
    ...c,
    estado: 'encerrada',
    encerradaEm: iso,
    atualizadaEm: iso,
    mensagens: [...c.mensagens, msg('sistema', 'HelpDesk Pro', `Conversa encerrada por ${por}.`, agora)],
  };
}

/** Visitante pede que a conversa vire chamado (o técnico vê o pedido na fila). */
export function pedirChamado(c: Conversa, agora: Date = new Date()): ResultadoChat {
  if (c.estado === 'encerrada') return { ok: false, erro: 'Esta conversa já foi encerrada; abra uma nova para pedir um chamado.' };
  if (c.chamadoCodigo) return { ok: false, erro: `Esta conversa já virou o chamado ${c.chamadoCodigo}.` };
  if (c.pedidoChamado) return { ok: true, conversa: c };
  return {
    ok: true,
    conversa: {
      ...c,
      pedidoChamado: true,
      atualizadaEm: agora.toISOString(),
      mensagens: [...c.mensagens, msg('sistema', 'HelpDesk Pro', `${c.visitante} pediu que a conversa vire um chamado.`, agora)],
    },
  };
}

export function vincularChamado(c: Conversa, codigo: string, agora: Date = new Date()): Conversa {
  // Trava de conversão: já convertida não vira outro chamado.
  if (c.chamadoCodigo) return c;
  return {
    ...c,
    chamadoCodigo: codigo,
    atualizadaEm: agora.toISOString(),
    mensagens: [...c.mensagens, msg('sistema', 'HelpDesk Pro', `Esta conversa virou o chamado ${codigo}. O acompanhamento segue por lá.`, agora)],
  };
}

/** Transcrição em texto (vai na descrição do chamado). Marca o que foi simulado. */
export function transcricao(c: Conversa): string {
  return c.mensagens
    .filter((m) => m.autor !== 'sistema')
    .map((m) => {
      const hora = new Date(m.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      return `[${hora}] ${m.nome}${m.simulada ? ' (simulado)' : ''}: ${m.texto}`;
    })
    .join('\n');
}

/** Dados do chamado gerado pela conversa. Título = primeira mensagem do visitante, resumida. */
export function conversaParaChamado(c: Conversa): {
  titulo: string;
  descricao: string;
  solicitante: string;
  categoria: Categoria;
  prioridade: Prioridade;
} {
  const primeira = c.mensagens.find((m) => m.autor === 'visitante')?.texto ?? 'Conversa do chat';
  const linha = primeira.replace(/\s+/g, ' ').trim();
  const titulo = linha.length > 80 ? `${linha.slice(0, 77).trimEnd()}…` : linha;
  const cabecalho = `Conversa do chat ao vivo com ${c.visitante}${c.email ? ` <${c.email}>` : ''}${c.origem === 'simulada' ? ' (visitante simulado da demonstração)' : ''}.`;
  return {
    titulo: titulo.length >= 5 ? titulo : `Chat: ${titulo}`,
    descricao: `${cabecalho}\n\n${transcricao(c)}`,
    solicitante: c.visitante,
    categoria: 'Outro',
    prioridade: 'media',
  };
}

/** Fila do técnico: aguardando primeiro (mais antigas no topo), depois em conversa, depois encerradas recentes. */
export function filaDeChat(conversas: Conversa[]): Conversa[] {
  const peso: Record<EstadoConversa, number> = { aguardando: 0, em_atendimento: 1, encerrada: 2 };
  return [...conversas].sort((a, b) => {
    if (peso[a.estado] !== peso[b.estado]) return peso[a.estado] - peso[b.estado];
    if (a.estado === 'encerrada') return b.atualizadaEm.localeCompare(a.atualizadaEm);
    return a.criadaEm.localeCompare(b.criadaEm);
  });
}

/** Minutos esperando a primeira resposta humana (0 se já atendida). */
export function minutosEsperando(c: Conversa, agora: Date = new Date()): number {
  if (c.estado !== 'aguardando') return 0;
  return Math.max(0, Math.floor((agora.getTime() - new Date(c.criadaEm).getTime()) / 60_000));
}

export function contarAguardando(conversas: Conversa[]): number {
  return conversas.filter((c) => c.estado === 'aguardando').length;
}

/** Conversas do próprio visitante/solicitante (pelo nome). */
export function conversasDe(conversas: Conversa[], visitante: string): Conversa[] {
  const alvo = visitante.trim().toLowerCase();
  return conversas.filter((c) => c.visitante.trim().toLowerCase() === alvo);
}

// ---- demonstração: visitante e técnico simulados ---------------------------

/** Roteiro do visitante simulado: abre com a 1ª fala e responde as próximas a cada mensagem do técnico. */
export const ROTEIRO_VISITANTE = {
  nome: 'Paulo Henrique (visitante simulado)',
  abertura: 'Oi! O Wi-Fi da sala de treinamento não conecta em nenhum notebook desde cedo.',
  respostas: [
    'Aparece “Não é possível conectar a esta rede”. Já tentei esquecer a rede e conectar de novo.',
    'São uns 6 notebooks, todos do treinamento de hoje à tarde.',
    'Pode abrir um chamado, sim. Obrigado!',
  ],
};

/** Próxima fala do visitante simulado, ou null se o roteiro acabou / a conversa não é simulada. */
export function respostaSimuladaVisitante(c: Conversa, agora: Date = new Date()): Conversa | null {
  if (c.origem !== 'simulada' || c.estado === 'encerrada') return null;
  const passo = c.passoRoteiro ?? 0;
  const texto = ROTEIRO_VISITANTE.respostas[passo];
  if (!texto) return null;
  const r = enviarMensagem(c, 'visitante', c.visitante, texto, agora, true);
  return r.ok ? { ...r.conversa, passoRoteiro: passo + 1 } : null;
}

export function conversaSimulada(agora: Date = new Date()): Conversa {
  return iniciarConversa({ visitante: ROTEIRO_VISITANTE.nome, texto: ROTEIRO_VISITANTE.abertura, origem: 'simulada' }, agora);
}

export const NOME_TECNICO_SIMULADO = 'Técnico de plantão (simulado)';

/** Resposta de técnico simulada para o visitante testar o widget sozinho na demonstração. */
export function respostaSimuladaTecnico(c: Conversa, agora: Date = new Date()): ResultadoChat {
  const respondidas = c.mensagens.filter((m) => m.autor === 'tecnico').length;
  const texto =
    respondidas === 0
      ? `Olá, ${c.visitante.split(' ')[0]}! Recebi sua mensagem. Pode me contar desde quando acontece e se aparece alguma mensagem de erro?`
      : 'Obrigado pelos detalhes. Vou registrar um chamado com esta conversa para acompanharmos por lá.';
  return enviarMensagem(c, 'tecnico', NOME_TECNICO_SIMULADO, texto, agora, true);
}

/** Conversa pertence a este dono? (nome ou e-mail, quando informado) */
export function conversaDoDono(c: Conversa, dono: { nome: string; email?: string }): boolean {
  if (dono.email && c.email) return c.email.trim().toLowerCase() === dono.email.trim().toLowerCase();
  return c.visitante.trim().toLowerCase() === dono.nome.trim().toLowerCase();
}
