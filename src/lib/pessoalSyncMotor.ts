// Envio das operações pessoais (filtros, lidas, voto) — chunk LAZY, puxa o
// cliente Supabase. A parte leve (enfileirar na hora) está em ./pessoalSync.
import { enfileirarOutbox, flushOutbox } from './outbox';
import { ehUuid, type UsuarioSync } from './syncLeve';
import { sondarBackend } from './sincronizacao';
import { enviarFiltrosBanco, enviarLidasBanco, enviarVotoBanco } from './sincronizacaoV16';
import { supabase } from './supabase';

export const escopoPessoal = (usuarioId: string): string => `conta:${usuarioId}`;

/** Tenta esvaziar só as operações pessoais/voto da fila desta conta. */
export async function tentarFlushPessoal(usuario: UsuarioSync): Promise<void> {
  await flushOutbox({
    escopo: escopoPessoal(usuario.id),
    // Só pessoal/voto: operação de chamado na mesma fila não é tocada
    // (antes respondia "adiar" e atrasava o chamado em 60 s — Onda 6).
    apenas: (op) => op.tipo === 'pessoal' || op.tipo === 'voto',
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

/** Id da conta real com sessão aberta neste navegador (null = sem sessão). */
export async function idDaSessao(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

export async function registrarVotoArtigoBanco(artigoId: string, util: boolean): Promise<void> {
  if (!supabase || !ehUuid(artigoId)) return;
  try {
    const id = await idDaSessao();
    if (!id) return;
    enfileirarOutbox(escopoPessoal(id), { tipo: 'voto', artigoId, util });
    await tentarFlushPessoal({ id, nome: '', papel: 'solicitante' });
  } catch {
    /* voto local já registrado; o outbox tenta de novo depois */
  }
}
