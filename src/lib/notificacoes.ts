// Notificações internas, derivadas dos chamados (sem backend próprio).
// Cada notificação tem um id estável, então "lida" pode ser guardada por id no navegador.
import {
  ROTULO_STATUS,
  STATUS_LIST,
  estadoSla,
  prazoSla,
  tempoRestanteSla,
  type Chamado,
  type Status,
  type Usuario,
} from './domain';
import { estaEncerrado } from './fluxo';

const PREFIXO_AVISO_AUTOMACAO = 'Aviso da automação “';

export type TipoNotificacao =
  | 'atribuido'
  | 'sla_risco'
  | 'sla_vencido'
  | 'comentario'
  | 'status'
  | 'escalonamento'
  | 'automacao';

export interface Notificacao {
  id: string;
  tipo: TipoNotificacao;
  chamadoId: string;
  codigo: string;
  titulo: string;
  texto: string;
  /** Quem gerou o evento, quando se sabe (autor do comentário). */
  autor?: string;
  criadoEm: string;
}

/** Eventos de histórico/comentários mais antigos que isto não viram notificação. */
export const JANELA_NOTIFICACAO_HORAS = 72;
export const MAX_NOTIFICACOES = 30;

const PREFIXO_ATRIBUICAO = 'Atribuído para ';
const RE_STATUS = /^Status alterado de .+ para (.+)$/;

function statusPorRotulo(rotulo: string): Status | null {
  return STATUS_LIST.find((s) => ROTULO_STATUS[s] === rotulo) ?? null;
}

/** O chamado interessa ao usuário? (é o técnico ou quem abriu) */
function envolve(c: Chamado, nome: string): boolean {
  return c.tecnico === nome || c.solicitante === nome;
}

/**
 * Gera as notificações do usuário a partir dos chamados:
 * - atribuído a você: evento "Atribuído para <nome>" no histórico;
 * - SLA em risco/vencido: chamados ativos dele (técnico ou solicitante) e, para técnicos,
 *   também os ativos sem técnico;
 * - comentário novo de outra pessoa em chamado dele;
 * - mudança de status em chamado dele.
 * Ordena do mais recente para o mais antigo e limita a `MAX_NOTIFICACOES`.
 */
export function gerarNotificacoes(
  chamados: Chamado[],
  usuario: Pick<Usuario, 'nome' | 'papel'>,
  agora: Date = new Date(),
): Notificacao[] {
  const nome = usuario.nome;
  const corte = agora.getTime() - JANELA_NOTIFICACAO_HORAS * 3_600_000;
  const recente = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= corte && t <= agora.getTime() + 60_000;
  };
  const lista: Notificacao[] = [];

  for (const c of chamados) {
    const base = { chamadoId: c.id, codigo: c.codigo, titulo: c.titulo };

    for (const ev of c.historico) {
      if (!recente(ev.criadoEm)) continue;
      if (ev.descricao === `${PREFIXO_ATRIBUICAO}${nome}`) {
        lista.push({ ...base, id: `atr:${c.id}:${ev.id}`, tipo: 'atribuido', texto: 'Chamado atribuído a você', criadoEm: ev.criadoEm });
        continue;
      }
      if (ev.descricao.startsWith('Escalonamento automático')) {
        // Gestão = técnicos (todos) e quem abriu o chamado.
        if (usuario.papel === 'tecnico' || envolve(c, nome)) {
          lista.push({
            ...base,
            id: `esc:${c.id}:${ev.id}`,
            tipo: 'escalonamento',
            texto: 'Escalonado automaticamente — gestão avisada',
            criadoEm: ev.criadoEm,
          });
        }
        continue;
      }
      if (ev.descricao.startsWith(PREFIXO_AVISO_AUTOMACAO)) {
        // Aviso de regra do motor de automação: vai para a equipe técnica.
        if (usuario.papel === 'tecnico') {
          // Formato do motor: Aviso da automação “Nome” [regra:id]: mensagem
          const mAviso = /^Aviso da automação “([^”]*)”\s*(?:\[regra:[^\]]+\])?:\s*(.*)$/.exec(ev.descricao);
          const texto = mAviso ? `Automação “${mAviso[1]}”: ${mAviso[2]}` : ev.descricao.replace(/\s*\[regra:[^\]]+\]/g, '');
          lista.push({
            ...base,
            id: `aut:${c.id}:${ev.id}`,
            tipo: 'automacao',
            texto: texto || 'Aviso da automação',
            criadoEm: ev.criadoEm,
          });
        }
        continue;
      }
      const m = RE_STATUS.exec(ev.descricao);
      if (m && envolve(c, nome)) {
        const para = statusPorRotulo(m[1]);
        lista.push({
          ...base,
          id: `st:${c.id}:${ev.id}`,
          tipo: 'status',
          texto: para ? `Status alterado para ${ROTULO_STATUS[para]}` : ev.descricao,
          criadoEm: ev.criadoEm,
        });
      }
    }

    if (envolve(c, nome)) {
      for (const cm of c.comentarios) {
        if (cm.autor === nome || !recente(cm.criadoEm)) continue;
        lista.push({
          ...base,
          id: `cm:${c.id}:${cm.id}`,
          tipo: 'comentario',
          texto: `Novo comentário de ${cm.autor}`,
          autor: cm.autor,
          criadoEm: cm.criadoEm,
        });
      }
    }

    const interessaSla = envolve(c, nome) || (usuario.papel === 'tecnico' && !c.tecnico);
    if (interessaSla && !estaEncerrado(c.status)) {
      const estado = estadoSla(c, agora);
      if (estado === 'risco' || estado === 'vencido') {
        const inicio = new Date(c.criadoEm).getTime();
        const prazo = prazoSla(c).getTime();
        const quando = estado === 'vencido' ? prazo : inicio + (prazo - inicio) * 0.75;
        lista.push({
          ...base,
          // O estado entra no id: passar de "em risco" para "vencido" gera um aviso novo.
          id: `sla:${estado}:${c.id}`,
          tipo: estado === 'vencido' ? 'sla_vencido' : 'sla_risco',
          texto: `${estado === 'vencido' ? 'SLA vencido' : 'SLA em risco'} · ${tempoRestanteSla(c, agora)}`,
          criadoEm: new Date(quando).toISOString(),
        });
      }
    }
  }

  const ordenada = lista.sort(
    (a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime() || a.id.localeCompare(b.id),
  );
  // Agrupa repetições do mesmo tipo no mesmo chamado: fica a mais recente,
  // com "(+N anteriores)" — 12 avisos iguais não viram 12 linhas.
  const agrupada: Notificacao[] = [];
  const porChave = new Map<string, number>();
  for (const n of ordenada) {
    const chave = `${n.chamadoId}:${n.tipo}`;
    const extras = porChave.get(chave) ?? 0;
    porChave.set(chave, extras + 1);
    if (extras === 0) agrupada.push(n);
    else {
      const primeira = agrupada.find((x) => `${x.chamadoId}:${x.tipo}` === chave);
      if (primeira) primeira.texto = primeira.texto.replace(/ \(\+\d+ anteriores\)$/, '') + ` (+${extras} ${extras === 1 ? 'anterior' : 'anteriores'})`;
    }
  }
  return agrupada.slice(0, MAX_NOTIFICACOES);
}

export function contarNaoLidas(notificacoes: Notificacao[], lidas: ReadonlySet<string>): number {
  return notificacoes.reduce((n, x) => n + (lidas.has(x.id) ? 0 : 1), 0);
}

/** Marca uma notificação como lida (novo Set; o original não muda). */
export function marcarLida(lidas: ReadonlySet<string>, id: string): Set<string> {
  const novo = new Set(lidas);
  novo.add(id);
  return novo;
}

/** Marca todas as notificações atuais como lidas, mantendo as já lidas. */
export function marcarTodasLidas(notificacoes: Notificacao[], lidas: ReadonlySet<string>): Set<string> {
  const novo = new Set(lidas);
  for (const n of notificacoes) novo.add(n.id);
  return novo;
}

/** Contador do sininho: o número real (igual ao que o leitor de tela anuncia). */
export function rotuloContador(n: number): string {
  if (n <= 0) return '';
  return String(n);
}

/** Chave do localStorage com as lidas de cada usuário. */
export function chaveLidas(usuario: Pick<Usuario, 'id' | 'nome'>): string {
  return `helpdesk-pro-notificacoes-lidas:${usuario.id ?? usuario.nome}`;
}

/** Limita o que se guarda: só as lidas mais recentes (as notificações saem da janela de qualquer forma). */
export function podarLidas(lidas: ReadonlySet<string>, max = 400): string[] {
  const todas = [...lidas];
  return todas.slice(Math.max(0, todas.length - max));
}
