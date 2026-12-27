// Sincronização pessoal (filtros salvos, notificações lidas, voto de
// artigo) a partir das telas que vivem fora do useOperacao. Tudo passa
// pelo mesmo outbox persistente da conta: enfileira primeiro (aqui, na
// hora, sem rede), tenta enviar já (./pessoalSyncMotor, chunk lazy com o
// cliente Supabase), e o que não for fica para o próximo flush
// (reabertura/online/timer do useOperacao). Demonstração (sem uuid de
// conta) nunca enfileira nem baixa o motor.
import { enfileirarOutbox } from './outbox';
import { ehUuid, type UsuarioSync } from './syncLeve';
import { haSessaoRealGuardada, supabaseConfigurado } from './supabaseConfig';
import { contaRealCarregada } from './contaReal';
import { CHAVE_USUARIO_DEMO, escopoDaPessoa, type EscopoPessoa } from './armazenamento';

export const escopoPessoal = (usuarioId: string): string => `conta:${usuarioId}`;

const carregarMotor = () => import('./pessoalSyncMotor');

/** Tenta esvaziar só as operações pessoais/voto da fila desta conta. */
export async function tentarFlushPessoal(usuario: UsuarioSync): Promise<void> {
  try {
    await (await carregarMotor()).tentarFlushPessoal(usuario);
  } catch {
    /* motor não baixou (offline): a operação segue no outbox */
  }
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

/** Sessão real possível neste navegador? (sem isso, nem baixa o cliente) */
const podeTerSessaoReal = (): boolean => supabaseConfigurado && (contaRealCarregada() || haSessaoRealGuardada());

/**
 * Voto "isso resolveu?" na central de ajuda: sem login ou artigo de fábrica
 * (sem uuid no banco) fica só neste navegador — anon não escreve no banco.
 * Logado e artigo do banco: enfileira e tenta enviar na hora.
 */
export async function registrarVotoArtigoBanco(artigoId: string, util: boolean): Promise<void> {
  if (!podeTerSessaoReal() || !ehUuid(artigoId)) return;
  try {
    await (await carregarMotor()).registrarVotoArtigoBanco(artigoId, util);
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
    if (podeTerSessaoReal()) {
      const id = await (await carregarMotor()).idDaSessao();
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
