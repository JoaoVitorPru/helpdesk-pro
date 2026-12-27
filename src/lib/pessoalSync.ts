// Sincronização pessoal (filtros salvos, notificações lidas, voto de
// artigo) a partir das telas que vivem fora do useOperacao. Tudo passa
// pelo mesmo outbox persistente da conta: enfileira primeiro, tenta enviar
// já, e o que não for fica para o próximo flush (reabertura/online/timer
// do useOperacao). Demonstração (sem uuid de conta) nunca enfileira.
import { enfileirarOutbox, flushOutbox } from './outbox';
import { ehUuid, sondarBackend, type UsuarioSync } from './sincronizacao';
import { enviarFiltrosBanco, enviarLidasBanco, enviarVotoBanco } from './sincronizacaoV16';
import { supabase } from './supabase';
import { CHAVE_USUARIO_DEMO, escopoDaPessoa, type EscopoPessoa } from './armazenamento';

export const escopoPessoal = (usuarioId: string): string => `conta:${usuarioId}`;

/** Tenta esvaziar só as operações pessoais/voto da fila desta conta. */
export async function tentarFlushPessoal(usuario: UsuarioSync): Promise<void> {
  await flushOutbox({
    escopo: escopoPessoal(usuario.id),
    executar: async (op) => {
      if (op.tipo !== 'pessoal' && op.tipo !== 'voto') return { ok: false, adiar: true };
      const estado = await sondarBackend();
      if (!estado.v16) return { ok: false, adiar: true };
      const r =
        op.tipo === 'voto'
          ? await enviarVotoBanco(op.artigoId, op.util, usuario)
          : op.chave === 'filtros'
            ? await enviarFiltrosBanco(op.valor as never, usuario)
            : await enviarLidasBanco(op.valor as string[], usuario);
      return r.falhas === 0 ? { ok: true } : { ok: false, permanente: r.permanente };
    },
  }).catch(() => undefined);
}

export function enfileirarPessoal(
  usuario: { id?: string | null; nome: string; papel: UsuarioSync['papel']; cargo?: string },
  chave: 'filtros' | 'lidas',
  valor: unknown,
): void {
  if (!usuario.id || !ehUuid(usuario.id)) return; // demonstração: só local
  enfileirarOutbox(escopoPessoal(usuario.id), { tipo: 'pessoal', chave, valor });
  void tentarFlushPessoal({ id: usuario.id, nome: usuario.nome, papel: usuario.papel, cargo: usuario.cargo });
}

/**
 * Voto "isso resolveu?" na central de ajuda: sem login ou artigo de fábrica
 * (sem uuid no banco) fica só neste navegador — anon não escreve no banco.
 * Logado e artigo do banco: enfileira e tenta enviar na hora.
 */
export async function registrarVotoArtigoBanco(artigoId: string, util: boolean): Promise<void> {
  if (!supabase || !ehUuid(artigoId)) return;
  try {
    const { data } = await supabase.auth.getSession();
    const id = data.session?.user.id;
    if (!id) return;
    enfileirarOutbox(escopoPessoal(id), { tipo: 'voto', artigoId, util });
    await tentarFlushPessoal({ id, nome: '', papel: 'solicitante' });
  } catch {
    /* voto local já registrado; o outbox tenta de novo depois */
  }
}

/**
 * Escopo do voto da central de ajuda neste navegador: conta real logada,
 * perfil da demonstração salvo, ou público sem login. Cada escopo vota
 * uma vez por artigo — o voto de uma pessoa não bloqueia o de outra.
 */
export async function escopoVotosAtual(): Promise<EscopoPessoa> {
  try {
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const id = data.session?.user.id;
      if (id) return escopoDaPessoa({ id });
    }
  } catch { /* sem sessão legível: cai para demo/público */ }
  try {
    const bruto = localStorage.getItem(CHAVE_USUARIO_DEMO);
    if (bruto) {
      const demo = JSON.parse(bruto) as { nome?: string; cargo?: string };
      if (demo && (demo.cargo || demo.nome)) return escopoDaPessoa(demo);
    }
  } catch { /* ignora */ }
  return escopoDaPessoa(null);
}
