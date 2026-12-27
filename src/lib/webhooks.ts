// Webhooks de saída: quais eventos disparam, payload e log de disparos.
// Na demonstração NADA sai do navegador — o disparo é registrado como simulado.
// No Supabase, o equivalente real são os Database Webhooks (pg_net) — ver /api no app e o README.

import { ROTULO_STATUS, type Chamado } from './domain';

export type EventoWebhook =
  | 'chamado.criado'
  | 'chamado.status_alterado'
  | 'chamado.atribuido'
  | 'chamado.prioridade_alterada'
  | 'chamado.comentado';

export const EVENTOS_WEBHOOK: { id: EventoWebhook; rotulo: string }[] = [
  { id: 'chamado.criado', rotulo: 'Chamado criado' },
  { id: 'chamado.status_alterado', rotulo: 'Status alterado' },
  { id: 'chamado.atribuido', rotulo: 'Técnico atribuído' },
  { id: 'chamado.prioridade_alterada', rotulo: 'Prioridade alterada' },
  { id: 'chamado.comentado', rotulo: 'Comentário adicionado' },
];

export interface Webhook {
  id: string;
  nome: string;
  url: string;
  eventos: EventoWebhook[];
  ativo: boolean;
}

export interface DisparoWebhook {
  id: string;
  webhookId: string;
  webhookNome: string;
  url: string;
  evento: EventoWebhook;
  chamadoCodigo: string;
  em: string;
  /** Sempre 'simulado': nenhuma requisição de rede é feita pelo app. */
  resultado: 'simulado';
  /** Disparo do botão "Testar", com chamado de exemplo — rotulado no log. */
  teste?: boolean;
  payload: PayloadWebhook;
}

export interface PayloadWebhook {
  evento: EventoWebhook;
  enviado_em: string;
  chamado: {
    id: string;
    codigo: string;
    titulo: string;
    status: Chamado['status'];
    prioridade: Chamado['prioridade'];
    categoria: Chamado['categoria'];
    solicitante: string;
    tecnico: string | null;
    atualizado_em: string;
  };
  /** Valores anteriores dos campos que mudaram (só em eventos de alteração). */
  anterior?: Partial<Record<'status' | 'prioridade' | 'tecnico', string | null>>;
  /** Texto do comentário (só em chamado.comentado), cortado em 280 caracteres. */
  comentario?: { autor: string; texto: string };
}

export const WEBHOOKS_PADRAO: Webhook[] = [
  {
    id: 'wh-chat',
    nome: 'Canal #suporte no chat da empresa',
    url: 'https://hooks.exemplo.com.br/suporte',
    eventos: ['chamado.criado', 'chamado.status_alterado'],
    ativo: true,
  },
];

/** Eventos que a mudança de `anterior` para `novo` representa. */
export function eventosDaMudanca(anterior: Chamado | null, novo: Chamado): EventoWebhook[] {
  if (!anterior) return ['chamado.criado'];
  const eventos: EventoWebhook[] = [];
  if (anterior.status !== novo.status) eventos.push('chamado.status_alterado');
  if (anterior.tecnico !== novo.tecnico && novo.tecnico) eventos.push('chamado.atribuido');
  if (anterior.prioridade !== novo.prioridade) eventos.push('chamado.prioridade_alterada');
  const publicos = (c: Chamado) => c.comentarios.filter((cm) => !cm.interna).length;
  if (publicos(novo) > publicos(anterior)) eventos.push('chamado.comentado');
  return eventos;
}

export function montarPayload(
  evento: EventoWebhook,
  novo: Chamado,
  anterior: Chamado | null,
  agora: Date = new Date(),
): PayloadWebhook {
  const payload: PayloadWebhook = {
    evento,
    enviado_em: agora.toISOString(),
    chamado: {
      id: novo.id,
      codigo: novo.codigo,
      titulo: novo.titulo,
      status: novo.status,
      prioridade: novo.prioridade,
      categoria: novo.categoria,
      solicitante: novo.solicitante,
      tecnico: novo.tecnico,
      atualizado_em: novo.atualizadoEm,
    },
  };
  if (anterior && evento === 'chamado.status_alterado') payload.anterior = { status: anterior.status };
  if (anterior && evento === 'chamado.atribuido') payload.anterior = { tecnico: anterior.tecnico };
  if (anterior && evento === 'chamado.prioridade_alterada') payload.anterior = { prioridade: anterior.prioridade };
  if (evento === 'chamado.comentado') {
    const ultimo = [...novo.comentarios].reverse().find((cm) => !cm.interna);
    if (ultimo) payload.comentario = { autor: ultimo.autor, texto: ultimo.texto.slice(0, 280) };
  }
  return payload;
}

/** Disparos (simulados) para os webhooks ativos inscritos em cada evento. */
export function simularDisparos(
  webhooks: Webhook[],
  anterior: Chamado | null,
  novo: Chamado,
  agora: Date = new Date(),
): DisparoWebhook[] {
  const eventos = eventosDaMudanca(anterior, novo);
  const disparos: DisparoWebhook[] = [];
  let n = 0;
  for (const evento of eventos) {
    for (const w of webhooks) {
      if (!w.ativo || !w.eventos.includes(evento)) continue;
      disparos.push({
        id: `dp-${agora.getTime().toString(36)}-${(n++).toString(36)}`,
        webhookId: w.id,
        webhookNome: w.nome,
        url: w.url,
        evento,
        chamadoCodigo: novo.codigo,
        em: agora.toISOString(),
        resultado: 'simulado',
        payload: montarPayload(evento, novo, anterior, agora),
      });
    }
  }
  return disparos;
}

export function validarWebhook(w: Pick<Webhook, 'nome' | 'url' | 'eventos'>): string | null {
  if (w.nome.trim().length < 3) return 'Dê um nome ao webhook (mínimo de 3 caracteres).';
  let url: URL;
  try {
    url = new URL(w.url.trim());
  } catch {
    return 'Informe uma URL completa, começando com https://';
  }
  if (url.protocol !== 'https:') return 'Use HTTPS: o payload leva dados de chamados.';
  // SSRF: mesmo simulado hoje, não cadastrar destino interno/metadata nem
  // credencial embutida (a URL fica guardada e vai no backup).
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (
    url.username || url.password || host === 'localhost' || host.endsWith('.localhost') ||
    host.endsWith('.local') || host.endsWith('.internal') || !host.includes('.') ||
    host === 'metadata.google.internal' || host === 'instance-data' ||
    /(^|\.)(127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+)\./.test(host) ||
    // Paliativo anti DNS→loopback: serviços que resolvem nome p/ IP interno
    // e rótulo localhost em qualquer posição. A defesa de verdade (resolver
    // no remetente e conectar no IP validado) é pré-requisito p/ ligar
    // disparo real — ver SECURITY.md.
    /(^|\.)localhost(\.|$)/.test(host) ||
    ['lvh.me', 'localtest.me', 'nip.io', 'sslip.io'].some((suf) => host === suf || host.endsWith(`.${suf}`)) ||
    /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':') ||
    (url.port !== '' && url.port !== '443')
  )
    return 'Use um endereço público (sem IP, localhost ou credencial na URL).';
  if (w.eventos.length === 0) return 'Escolha pelo menos um evento.';
  return null;
}

/** Resumo de uma linha para o log ("Status alterado · CH-1048 · Aberto → Em atendimento"). */
export function resumoDisparo(d: DisparoWebhook): string {
  const rotulo = EVENTOS_WEBHOOK.find((e) => e.id === d.evento)?.rotulo ?? d.evento;
  if (d.evento === 'chamado.status_alterado' && d.payload.anterior?.status) {
    const de = ROTULO_STATUS[d.payload.anterior.status as Chamado['status']] ?? d.payload.anterior.status;
    return `${rotulo} · ${d.chamadoCodigo} · ${de} → ${ROTULO_STATUS[d.payload.chamado.status]}`;
  }
  return `${rotulo} · ${d.chamadoCodigo}`;
}

/** Exemplo do corpo que um Database Webhook do Supabase envia (formato do próprio Supabase). */
export function exemploPayloadSupabase(): string {
  return JSON.stringify(
    {
      type: 'UPDATE',
      table: 'chamados',
      schema: 'public',
      record: { id: 'b7c1…', codigo: 'CH-1049', status: 'em_atendimento', prioridade: 'alta', tecnico_id: '4f0a…' },
      old_record: { id: 'b7c1…', codigo: 'CH-1049', status: 'aberto', prioridade: 'alta', tecnico_id: null },
    },
    null,
    2,
  );
}
