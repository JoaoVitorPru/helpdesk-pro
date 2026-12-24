// LGPD (Lei 13.709/2018): portabilidade (exportar meus dados em JSON) e
// eliminação dos dados pessoais da demonstração. Puro.

import type { Chamado, Usuario } from './domain';
import type { Ativo } from './ativos';
import type { RegistroAuditoria } from './auditoria';

export const ANONIMO = 'Titular removido';
/** O que a pessoa digita para confirmar a exclusão. */
export const FRASE_CONFIRMACAO = 'APAGAR';

export interface IdentidadeTitular { id?: string | null; nome: string; email?: string | null }
/** Cadastros locais que também guardam dado pessoal (resíduos da rodada 2). */
export interface ResiduosOperacao {
  caixa?: { id: string; nome: string; email: string }[];
  aprovacoes?: { chamadoCodigo: string; solicitante?: string; solicitanteId?: string | null; etapas: { por?: string }[] }[];
  apontamentos?: { id: string; tecnico: string }[];
  plantoes?: { id: string; tecnico: string }[];
  equipes?: { id: string; membros: string[] }[];
  atribuicoesCargo?: { nome: string; usuarioId?: string }[];
  conversas?: { id: string; visitante: string; email?: string }[];
}

export interface PacoteDados {
  formato: 'helpdesk-pro/dados-pessoais@1';
  geradoEm: string;
  modo: 'demonstração local' | 'conta real (Supabase)';
  titular: { nome: string; papel: Usuario['papel']; departamento: string | null };
  chamadosAbertos: Chamado[];
  comentariosEmOutrosChamados: { chamado: string; texto: string; criadoEm: string }[];
  chamadosAtendidos: { codigo: string; titulo: string; status: Chamado['status'] }[];
  equipamentos: Ativo[];
  auditoria: RegistroAuditoria[];
  preferencias: Record<string, unknown>;
  /** Resíduos em cadastros locais (caixa, aprovações, apontamentos…). */
  residuos: Record<string, unknown[]>;
  observacao: string;
}

export function montarPacoteDados(
  usuario: Pick<Usuario, 'nome' | 'papel' | 'departamento'> & { id?: string | null; email?: string | null },
  dados: {
    chamados: Chamado[];
    ativos: Ativo[];
    auditoria: RegistroAuditoria[];
    preferencias?: Record<string, unknown>;
    residuos?: ResiduosOperacao;
    modo: 'demo' | 'supabase';
  },
  agora: Date = new Date(),
): PacoteDados {
  const nome = usuario.nome;
  // Identidade por ID quando existe; nome exato só como legado da demo
  // (nunca substring — "Ana" não casa com "Anabela").
  const ehTitular = (id: string | null | undefined, nomeRegistro: string) =>
    usuario.id && id ? id === usuario.id : nomeRegistro === nome;
  const residuosBrutos = dados.residuos ?? {};
  const residuos: Record<string, unknown[]> = {
    caixa: (residuosBrutos.caixa ?? []).filter((x) => x.nome === nome || (!!usuario.email && x.email === usuario.email)),
    aprovacoes: (residuosBrutos.aprovacoes ?? []).filter((x) => ehTitular(x.solicitanteId, x.solicitante ?? '')),
    apontamentos: (residuosBrutos.apontamentos ?? []).filter((x) => x.tecnico === nome),
    plantoes: (residuosBrutos.plantoes ?? []).filter((x) => x.tecnico === nome),
    equipes: (residuosBrutos.equipes ?? []).filter((x) => x.membros.includes(nome)),
    atribuicoesCargo: (residuosBrutos.atribuicoesCargo ?? []).filter((x) => ehTitular(x.usuarioId, x.nome)),
    conversas: (residuosBrutos.conversas ?? []).filter((x) => x.visitante === nome || (!!usuario.email && x.email === usuario.email)),
  };
  return {
    formato: 'helpdesk-pro/dados-pessoais@1',
    geradoEm: agora.toISOString(),
    modo: dados.modo === 'demo' ? 'demonstração local' : 'conta real (Supabase)',
    titular: { nome, papel: usuario.papel, departamento: usuario.departamento ?? null },
    chamadosAbertos: dados.chamados
      .filter((c) => ehTitular(c.solicitanteId, c.solicitante))
      // Nota interna da equipe não entra na exportação de quem pediu ajuda.
      .map((c) => (usuario.papel === 'tecnico' ? c : { ...c, comentarios: c.comentarios.filter((cm) => !cm.interna) })),
    comentariosEmOutrosChamados: dados.chamados
      .filter((c) => !ehTitular(c.solicitanteId, c.solicitante))
      .flatMap((c) =>
        c.comentarios.filter((cm) => cm.autor === nome).map((cm) => ({ chamado: c.codigo, texto: cm.texto, criadoEm: cm.criadoEm })),
      ),
    chamadosAtendidos: dados.chamados
      .filter((c) => ehTitular(c.tecnicoId, c.tecnico ?? ''))
      .map((c) => ({ codigo: c.codigo, titulo: c.titulo, status: c.status })),
    equipamentos: dados.ativos.filter((a) => a.responsavel === nome),
    auditoria: dados.auditoria.filter((r) => r.ator === nome),
    preferencias: dados.preferencias ?? {},
    residuos,
    observacao:
      dados.modo === 'demo'
        ? 'Dados da demonstração, guardados apenas neste navegador (localStorage).'
        : 'Chamados e comentários vindos do banco Supabase que sua conta pode ler, mais os resíduos dos cadastros deste navegador listados em `residuos`. A eliminação na conta real é feita pela equipe no banco (pedido formal nesta tela).',
  };
}

export interface ResultadoExclusao {
  chamados: Chamado[];
  ativos: Ativo[];
  auditoria: RegistroAuditoria[];
  /** Cadastros locais já limpos (só as partes que foram passadas). */
  residuos: ResiduosOperacao;
  resumo: {
    chamadosRemovidos: number;
    comentariosAnonimizados: number;
    atendimentosDesvinculados: number;
    equipamentosDevolvidos: number;
    registrosAnonimizados: number;
  };
}

function trocarNome(texto: string, nome: string): string {
  // Só o nome inteiro, delimitado: substring mutilava palavras alheias
  // ("Ana" em "Anabela", "a" em "banana" — rodada 2).
  if (!nome || nome.trim().length < 3) return texto;
  const escapado = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return texto.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapado}(?![\\p{L}\\p{N}])`, 'gu'), ANONIMO);
}

/**
 * Elimina os dados pessoais do titular: remove os chamados que ele abriu,
 * anonimiza autoria e texto dos comentários dele em chamados de outras pessoas,
 * desvincula atendimentos (técnico) e equipamentos, e anonimiza a auditoria
 * (o registro de que algo aconteceu fica; quem fez, não).
 */
export function apagarDadosDoTitular(
  titular: string | IdentidadeTitular,
  dados: { chamados: Chamado[]; ativos: Ativo[]; auditoria: RegistroAuditoria[]; residuos?: ResiduosOperacao },
): ResultadoExclusao {
  const nome = typeof titular === 'string' ? titular : titular.nome;
  const idTitular = typeof titular === 'string' ? null : titular.id;
  const emailTitular = typeof titular === 'string' ? null : titular.email;
  const ehTitular = (id: string | null | undefined, nomeRegistro: string) =>
    idTitular && id ? id === idTitular : nomeRegistro === nome;
  let comentariosAnonimizados = 0;
  let atendimentosDesvinculados = 0;
  const proprios = dados.chamados.filter((c) => ehTitular(c.solicitanteId, c.solicitante));
  const chamados = dados.chamados
    .filter((c) => !ehTitular(c.solicitanteId, c.solicitante))
    .map((c) => {
      const ehTecnico = ehTitular(c.tecnicoId, c.tecnico ?? '');
      if (ehTecnico) atendimentosDesvinculados += 1;
      return {
        ...c,
        tecnico: ehTecnico ? null : c.tecnico,
        tecnicoId: ehTecnico ? null : c.tecnicoId,
        comentarios: c.comentarios.map((cm) => {
          if (cm.autor !== nome) return cm;
          comentariosAnonimizados += 1;
          return { ...cm, autor: ANONIMO, texto: '[comentário removido a pedido do titular]', anexos: [] };
        }),
        historico: c.historico.map((h) => ({ ...h, descricao: trocarNome(h.descricao, nome) })),
      };
    });
  let equipamentosDevolvidos = 0;
  const ativos = dados.ativos.map((a) => {
    if (a.responsavel !== nome) return a;
    equipamentosDevolvidos += 1;
    return { ...a, responsavel: 'Estoque TI', situacao: 'estoque' as const, observacao: 'Devolvido ao estoque (exclusão de dados do responsável).' };
  });
  let registrosAnonimizados = 0;
  const auditoria = dados.auditoria.map((r) => {
    const tocado = r.ator === nome || trocarNome(r.detalhe, nome) !== r.detalhe || trocarNome(r.alvo, nome) !== r.alvo;
    if (!tocado) return r;
    registrosAnonimizados += 1;
    return { ...r, ator: r.ator === nome ? ANONIMO : r.ator, detalhe: trocarNome(r.detalhe, nome), alvo: trocarNome(r.alvo, nome) };
  });
  const rb = dados.residuos ?? {};
  const residuos: ResiduosOperacao = {
    ...(rb.caixa ? { caixa: rb.caixa.filter((x) => x.nome !== nome && !(emailTitular && x.email === emailTitular)) } : {}),
    ...(rb.aprovacoes ? { aprovacoes: rb.aprovacoes.map((a) => ({
      ...a,
      solicitante: ehTitular(a.solicitanteId, a.solicitante ?? '') ? ANONIMO : a.solicitante,
      solicitanteId: ehTitular(a.solicitanteId, a.solicitante ?? '') ? null : a.solicitanteId,
      etapas: a.etapas.map((e) => (e.por === nome ? { ...e, por: ANONIMO } : e)),
    })) } : {}),
    ...(rb.apontamentos ? { apontamentos: rb.apontamentos.map((a) => (a.tecnico === nome ? { ...a, tecnico: ANONIMO } : a)) } : {}),
    ...(rb.plantoes ? { plantoes: rb.plantoes.filter((x) => x.tecnico !== nome) } : {}),
    ...(rb.equipes ? { equipes: rb.equipes.map((e) => ({ ...e, membros: e.membros.filter((m) => m !== nome) })) } : {}),
    ...(rb.atribuicoesCargo ? { atribuicoesCargo: rb.atribuicoesCargo.filter((x) => !ehTitular(x.usuarioId, x.nome)) } : {}),
    ...(rb.conversas ? { conversas: rb.conversas.filter((x) => x.visitante !== nome && !(emailTitular && x.email === emailTitular)) } : {}),
  };
  return {
    chamados,
    ativos,
    auditoria,
    residuos,
    resumo: {
      chamadosRemovidos: proprios.length,
      comentariosAnonimizados,
      atendimentosDesvinculados,
      equipamentosDevolvidos,
      registrosAnonimizados,
    },
  };
}

/** Pedido formal de eliminação (modo real): vira um chamado para a equipe tratar no banco. */
export function pedidoDeExclusao(usuario: Pick<Usuario, 'nome' | 'departamento'>): { titulo: string; descricao: string } {
  return {
    titulo: 'Solicitação LGPD: eliminação dos meus dados pessoais',
    descricao: [
      `Eu, ${usuario.nome}${usuario.departamento ? ` (${usuario.departamento})` : ''}, solicito a eliminação dos meus dados pessoais tratados pelo HelpDesk Pro, nos termos do art. 18, VI, da LGPD.`,
      'Peço confirmação quando concluído e a indicação de dados que precisem ser mantidos por obrigação legal.',
    ].join('\n\n'),
  };
}
