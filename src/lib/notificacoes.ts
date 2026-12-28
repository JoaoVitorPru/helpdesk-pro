// Notificações internas, derivadas dos chamados (sem backend próprio).
// Cada notificação tem um id estável, então "lida" pode ser guardada por id no navegador.
import {
  ROTULO_STATUS,
  STATUS_LIST,
  estadoSla,
  prazoSla,
  tempoRestanteSla,
  type Chamado,
  type EventoHistorico,
  type Status,
  type Usuario,
} from './domain';
import { estaEncerrado } from './fluxo';
import { ROTULO_STATUS_SIMPLES } from './papeis';

const PREFIXO_AVISO_AUTOMACAO = 'Aviso da automação “';

export type TipoNotificacao =
  | 'atribuido'
  | 'sla_risco'
  | 'sla_vencido'
  | 'comentario'
  | 'status'
  | 'escalonamento'
  | 'automacao'
  | 'mencao'
  | 'loop'; // nota baixa: tarefa de fechamento de loop (onda 3)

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
  /** Evento fora da janela de JANELA_NOTIFICACAO_HORAS: só continua no painel enquanto não lido. */
  antiga?: boolean;
}

/** Eventos lidos mais antigos que isto saem do painel. */
export const JANELA_NOTIFICACAO_HORAS = 72;
/**
 * Não lida não expira em 72h: fica até a pessoa ler, por no máximo isto
 * (teto avisado na tela). Depois disso o histórico do chamado continua tendo tudo.
 */
export const RETENCAO_NAO_LIDA_DIAS = 30;
/** Quantos avisos o painel mostra de uma vez (o resto é avisado, nunca some calado). */
export const MAX_NOTIFICACOES = 30;

const PREFIXO_ATRIBUICAO = 'Atribuído para ';
const RE_STATUS = /^Status alterado de .+? para (.+?)(?: \(.*\))?$/;

function statusPorRotulo(rotulo: string): Status | null {
  return STATUS_LIST.find((s) => ROTULO_STATUS[s] === rotulo) ?? null;
}

/** O chamado interessa ao usuário? (é o técnico ou quem abriu) */
function envolve(c: Chamado, nome: string): boolean {
  return c.tecnico === nome || c.solicitante === nome || (c.seguidores ?? []).includes(nome);
}

/**
 * Foi a própria pessoa que fez? Só exclui quando dá para SABER: o evento traz
 * o id (conta real: historico.autor_id) ou o nome de quem fez. Evento sem
 * autor (dado antigo, automação) continua avisando — não se inventa autor.
 */
export function eventoDaPropriaPessoa(ev: Pick<EventoHistorico, 'autor' | 'autorId'>, usuario: { nome: string; id?: string | null }): boolean {
  if (ev.autorId && usuario.id) return ev.autorId === usuario.id;
  return Boolean(ev.autor) && ev.autor === usuario.nome;
}

/**
 * Gera as notificações do usuário a partir dos chamados:
 * - atribuído a você: evento "Atribuído para <nome>" no histórico (não quando
 *   foi você mesmo quem assumiu);
 * - SLA em risco/vencido: chamados ativos dele (técnico ou solicitante) e, para técnicos,
 *   também os ativos sem técnico;
 * - comentário novo de outra pessoa em chamado dele;
 * - mudança de status em chamado dele, feita por outra pessoa (ou por autor desconhecido).
 * Ordem: SLA vencido primeiro (o mais atrasado no topo), depois o resto do mais
 * recente para o mais antigo. Sem teto aqui: `montarPainel` decide o que cabe e
 * avisa o que ficou de fora. Eventos com mais de 72h entram marcados `antiga`
 * (o painel só os mantém enquanto não lidos), até RETENCAO_NAO_LIDA_DIAS.
 */
export function gerarNotificacoes(
  chamados: Chamado[],
  usuario: Pick<Usuario, 'nome' | 'papel'> & { id?: string | null },
  agora: Date = new Date(),
  tarefasLoop: { id: string; chamadoId: string; codigo: string; responsavel: string; prazoEm: string; motivo: string; estado: string; criadaEm: string }[] = [],
): Notificacao[] {
  const nome = usuario.nome;
  const corte = agora.getTime() - JANELA_NOTIFICACAO_HORAS * 3_600_000;
  const corteRetencao = agora.getTime() - RETENCAO_NAO_LIDA_DIAS * 24 * 3_600_000;
  const dentroDaRetencao = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= corteRetencao && t <= agora.getTime() + 60_000;
  };
  const antiga = (iso: string) => new Date(iso).getTime() < corte;
  const marca = (iso: string) => (antiga(iso) ? { antiga: true } : {});
  const lista: Notificacao[] = [];

  for (const c of chamados) {
    const base = { chamadoId: c.id, codigo: c.codigo, titulo: c.titulo };

    for (const ev of c.historico) {
      if (!dentroDaRetencao(ev.criadoEm)) continue;
      if (ev.descricao === `${PREFIXO_ATRIBUICAO}${nome}`) {
        if (eventoDaPropriaPessoa(ev, usuario)) continue; // assumiu sozinho: não é novidade
        lista.push({ ...base, id: `atr:${c.id}:${ev.id}`, tipo: 'atribuido', texto: 'Chamado atribuído a você', criadoEm: ev.criadoEm, ...marca(ev.criadoEm) });
        continue;
      }
      if (ev.descricao.startsWith('Escalonamento automático')) {
        // Gestão = técnicos (todos) e quem abriu o chamado.
        if (usuario.papel === 'tecnico' || envolve(c, nome)) {
          lista.push({
            ...base,
            id: `esc:${c.id}:${ev.id}`,
            tipo: 'escalonamento',
            texto: usuario.papel === 'tecnico'
              ? 'Escalonado automaticamente — gestão avisada'
              : 'A equipe foi avisada para dar prioridade ao seu pedido',
            criadoEm: ev.criadoEm,
            ...marca(ev.criadoEm),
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
            ...marca(ev.criadoEm),
          });
        }
        continue;
      }
      const m = RE_STATUS.exec(ev.descricao);
      if (m && envolve(c, nome) && !eventoDaPropriaPessoa(ev, usuario)) {
        const para = statusPorRotulo(m[1]);
        lista.push({
          ...base,
          id: `st:${c.id}:${ev.id}`,
          tipo: 'status',
          texto: para
            ? usuario.papel === 'tecnico'
              ? `Status alterado para ${ROTULO_STATUS[para]}`
              : `Seu pedido agora está: ${ROTULO_STATUS_SIMPLES[para].toLowerCase()}`
            : ev.descricao,
          ...(ev.autor ? { autor: ev.autor } : {}),
          criadoEm: ev.criadoEm,
          ...marca(ev.criadoEm),
        });
      }
    }

    for (const cm of c.comentarios) {
      if (cm.autor === nome || !dentroDaRetencao(cm.criadoEm)) continue;
      // Nota interna: só a equipe é avisada, e quem foi @mencionado tem aviso próprio.
      if (cm.interna) {
        if (usuario.papel === 'tecnico' && (cm.mencoes ?? []).includes(nome))
          lista.push({
            ...base,
            id: `men:${c.id}:${cm.id}`,
            tipo: 'mencao',
            texto: `${cm.autor} mencionou você numa nota interna`,
            autor: cm.autor,
            criadoEm: cm.criadoEm,
            ...marca(cm.criadoEm),
          });
        continue;
      }
      if (!envolve(c, nome)) continue;
      lista.push({
        ...base,
        id: `cm:${c.id}:${cm.id}`,
        tipo: 'comentario',
        texto: usuario.papel === 'tecnico' ? `Novo comentário de ${cm.autor}` : `Nova mensagem de ${cm.autor}`,
        autor: cm.autor,
        criadoEm: cm.criadoEm,
        ...marca(cm.criadoEm),
      });
    }

    const interessaSla = envolve(c, nome) || (usuario.papel === 'tecnico' && !c.tecnico);
    if (interessaSla && !estaEncerrado(c.status)) {
      const estado = estadoSla(c, agora);
      if (estado === 'risco' || estado === 'vencido') {
        const inicio = new Date(c.criadoEm).getTime();
        const prazo = prazoSla(c, undefined, agora).getTime();
        const quando = estado === 'vencido' ? prazo : inicio + (prazo - inicio) * 0.75;
        lista.push({
          ...base,
          // O estado entra no id: passar de "em risco" para "vencido" gera um aviso novo.
          id: `sla:${estado}:${c.id}`,
          tipo: estado === 'vencido' ? 'sla_vencido' : 'sla_risco',
          texto: usuario.papel === 'tecnico'
            ? `${estado === 'vencido' ? 'SLA vencido' : 'SLA em risco'} · ${tempoRestanteSla(c, agora)}`
            : `${estado === 'vencido' ? 'Passou do prazo combinado' : 'Perto de passar do prazo combinado'} · ${tempoRestanteSla(c, agora)}`,
          criadoEm: new Date(quando).toISOString(),
        });
      }
    }
  }

  // Fechamento de loop: tarefa aberta do responsável vira aviso (sem janela
  // de 72h — ela fica até ser concluída; vencida ganha o selo no texto).
  if (usuario.papel === 'tecnico') {
    for (const t of tarefasLoop) {
      if (t.estado !== 'aberta' || t.responsavel !== nome) continue;
      const chamado = chamados.find((c) => c.codigo === t.codigo);
      const vencida = new Date(t.prazoEm).getTime() < agora.getTime();
      lista.push({
        chamadoId: chamado?.id ?? t.chamadoId,
        codigo: t.codigo,
        titulo: chamado?.titulo ?? 'Nota baixa para recuperar',
        id: `loop:${t.id}`,
        tipo: 'loop',
        texto: `Nota baixa (${t.motivo}) — fale com a pessoa ${vencida ? '— prazo vencido' : 'dentro do prazo'}`,
        criadoEm: t.criadaEm,
      });
    }
  }

  // SLA vencido no topo (o que venceu há mais tempo primeiro): antes ele
  // levava a data do prazo, ia para o fim e caía no teto calado.
  const ordenada = lista.sort((a, b) => {
    const va = a.tipo === 'sla_vencido' ? 0 : 1;
    const vb = b.tipo === 'sla_vencido' ? 0 : 1;
    if (va !== vb) return va - vb;
    const ta = new Date(a.criadoEm).getTime();
    const tb = new Date(b.criadoEm).getTime();
    return (va === 0 ? ta - tb : tb - ta) || a.id.localeCompare(b.id);
  });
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
      if (primeira) primeira.texto = primeira.texto.replace(/ \(\+\d+ (?:anterior|anteriores|outra|outras)\)$/, '') + (usuario.papel === 'tecnico' ? ` (+${extras} ${extras === 1 ? 'anterior' : 'anteriores'})` : ` (+${extras} ${extras === 1 ? 'outra' : 'outras'})`);
    }
  }
  return agrupada;
}

export interface PainelNotificacoes {
  /** O que o painel mostra, na ordem de `gerarNotificacoes`. */
  visiveis: Notificacao[];
  /** Tudo que continua valendo (o contador do sininho conta daqui). */
  todas: Notificacao[];
  /** Quantas ficaram de fora do painel por causa do teto. */
  ocultas: number;
  /** Dessas, quantas ainda não foram lidas. */
  ocultasNaoLidas: number;
}

/**
 * Decide o que o painel mostra:
 * - aviso antigo (> 72h) já lido sai; não lido fica (até RETENCAO_NAO_LIDA_DIAS);
 * - acima do teto, corta primeiro os lidos (dos mais antigos para os mais
 *   recentes) e só depois os não lidos mais antigos — SLA vencido vem primeiro
 *   na ordem, então é o último a sair;
 * - o que ficou de fora é contado para a tela avisar.
 */
export function montarPainel(notificacoes: Notificacao[], lidas: ReadonlySet<string>, max = MAX_NOTIFICACOES): PainelNotificacoes {
  const todas = notificacoes.filter((n) => !(n.antiga && lidas.has(n.id)));
  if (todas.length <= max) return { visiveis: todas, todas, ocultas: 0, ocultasNaoLidas: 0 };
  const naoLidas = todas.filter((n) => !lidas.has(n.id));
  const ficam = new Set<string>(naoLidas.slice(0, max).map((n) => n.id));
  for (const n of todas) {
    if (ficam.size >= max) break;
    if (lidas.has(n.id)) ficam.add(n.id);
  }
  const visiveis = todas.filter((n) => ficam.has(n.id));
  return {
    visiveis,
    todas,
    ocultas: todas.length - visiveis.length,
    ocultasNaoLidas: naoLidas.filter((n) => !ficam.has(n.id)).length,
  };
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

/** Teto visual do contador do sininho; o número real vai para o leitor de tela. */
export function rotuloContadorCurto(n: number, teto = 9): string {
  if (n <= 0) return '';
  return n > teto ? `${teto}+` : String(n);
}

/** Uma linha do painel: aviso solto ou várias repetições do mesmo tipo juntas. */
export type ItemPainel =
  | { tipo: 'unica'; notificacao: Notificacao }
  | { tipo: 'grupo'; chave: string; tipoNotificacao: TipoNotificacao; texto: string; itens: Notificacao[]; criadoEm: string };

/** Nome da regra num aviso de automação: Automação “Nome”: mensagem. */
function regraDoAviso(texto: string): string | null {
  const m = /^Automação “([^”]*)”/.exec(texto);
  return m ? m[1] : null;
}

function chaveDeGrupo(n: Notificacao): string {
  if (n.tipo === 'automacao') return `automacao:${regraDoAviso(n.texto) ?? n.texto}`;
  return n.tipo;
}

function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}

function textoDoGrupo(itens: Notificacao[], papel: Usuario['papel'] = 'tecnico'): string {
  const n = itens[0];
  const chamados = new Set(itens.map((x) => x.chamadoId)).size;
  const emChamados = plural(chamados, 'chamado', 'chamados');
  switch (n.tipo) {
    case 'sla_vencido':
      return papel === 'tecnico' ? `${emChamados} com SLA vencido` : `${emChamados} passaram do prazo combinado`;
    case 'sla_risco':
      return papel === 'tecnico' ? `${emChamados} com SLA em risco` : `${emChamados} perto de passar do prazo combinado`;
    case 'atribuido':
      return `${emChamados} ${chamados === 1 ? 'atribuído' : 'atribuídos'} a você`;
    case 'comentario':
      return papel === 'tecnico' ? `${plural(itens.length, 'comentário novo', 'comentários novos')} em ${emChamados}` : `${plural(itens.length, 'mensagem nova', 'mensagens novas')} em ${emChamados}`;
    case 'status':
      return papel === 'tecnico' ? `${plural(itens.length, 'mudança de status', 'mudanças de status')} em ${emChamados}` : `${emChamados} mudaram de situação`;
    case 'escalonamento':
      return papel === 'tecnico' ? `${emChamados} ${chamados === 1 ? 'escalonado' : 'escalonados'} automaticamente` : `A equipe foi avisada para dar prioridade a ${emChamados}`;
    case 'mencao':
      return `${plural(itens.length, 'menção', 'menções')} em nota interna em ${emChamados}`;
    case 'loop':
      return `${plural(itens.length, 'nota baixa', 'notas baixas')} para recuperar em ${emChamados}`;
    case 'automacao': {
      const regra = regraDoAviso(n.texto);
      return regra ? `${emChamados}: automação “${regra}”` : `${emChamados} com aviso da automação`;
    }
  }
}

/**
 * Junta repetições do mesmo tipo (e da mesma regra, na automação) em uma linha:
 * "4 chamados com SLA vencido" em vez de quatro avisos iguais. Quem tem menos de
 * `minimo` repetições fica como aviso solto. Mantém a ordem pelo mais recente.
 */
export function agruparPorTipo(notificacoes: Notificacao[], minimo = 2, papel: Usuario['papel'] = 'tecnico'): ItemPainel[] {
  const grupos = new Map<string, Notificacao[]>();
  for (const n of notificacoes) {
    const chave = chaveDeGrupo(n);
    const lista = grupos.get(chave);
    if (lista) lista.push(n);
    else grupos.set(chave, [n]);
  }
  const vistos = new Set<string>();
  const saida: ItemPainel[] = [];
  for (const n of notificacoes) {
    const chave = chaveDeGrupo(n);
    const itens = grupos.get(chave)!;
    if (itens.length < minimo) {
      saida.push({ tipo: 'unica', notificacao: n });
      continue;
    }
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push({ tipo: 'grupo', chave, tipoNotificacao: n.tipo, texto: textoDoGrupo(itens, papel), itens, criadoEm: itens[0].criadoEm });
  }
  return saida;
}

/** Chave do localStorage com as lidas de cada usuário. */
export function chaveLidas(usuario: Pick<Usuario, 'id' | 'nome'>): string {
  return `helpdesk-pro-notificacoes-lidas:${usuario.id ?? usuario.nome}`;
}

/**
 * Limita o que se guarda: só as lidas mais recentes. Teto alto (= o que
 * armazenamento.carregarLidas guarda) porque não lida agora vive até 30 dias:
 * podar cedo demais "ressuscitaria" aviso já lido.
 */
export function podarLidas(lidas: ReadonlySet<string>, max = 1_000): string[] {
  const todas = [...lidas];
  return todas.slice(Math.max(0, todas.length - max));
}
