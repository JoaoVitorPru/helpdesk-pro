// LGPD (Lei 13.709/2018): portabilidade (exportar meus dados em JSON) e
// eliminação dos dados pessoais da demonstração. Puro.

import type { Chamado, Usuario } from './domain';
import type { Ativo } from './ativos';
import type { RegistroAuditoria } from './auditoria';

export const ANONIMO = 'Titular removido';
/** O que a pessoa digita para confirmar a exclusão. */
export const FRASE_CONFIRMACAO = 'APAGAR';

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
  observacao: string;
}

export function montarPacoteDados(
  usuario: Pick<Usuario, 'nome' | 'papel' | 'departamento'>,
  dados: {
    chamados: Chamado[];
    ativos: Ativo[];
    auditoria: RegistroAuditoria[];
    preferencias?: Record<string, unknown>;
    modo: 'demo' | 'supabase';
  },
  agora: Date = new Date(),
): PacoteDados {
  const nome = usuario.nome;
  return {
    formato: 'helpdesk-pro/dados-pessoais@1',
    geradoEm: agora.toISOString(),
    modo: dados.modo === 'demo' ? 'demonstração local' : 'conta real (Supabase)',
    titular: { nome, papel: usuario.papel, departamento: usuario.departamento ?? null },
    chamadosAbertos: dados.chamados.filter((c) => c.solicitante === nome),
    comentariosEmOutrosChamados: dados.chamados
      .filter((c) => c.solicitante !== nome)
      .flatMap((c) =>
        c.comentarios.filter((cm) => cm.autor === nome).map((cm) => ({ chamado: c.codigo, texto: cm.texto, criadoEm: cm.criadoEm })),
      ),
    chamadosAtendidos: dados.chamados
      .filter((c) => c.tecnico === nome)
      .map((c) => ({ codigo: c.codigo, titulo: c.titulo, status: c.status })),
    equipamentos: dados.ativos.filter((a) => a.responsavel === nome),
    auditoria: dados.auditoria.filter((r) => r.ator === nome),
    preferencias: dados.preferencias ?? {},
    observacao:
      dados.modo === 'demo'
        ? 'Dados da demonstração, guardados apenas neste navegador (localStorage).'
        : 'Chamados e comentários vindos do banco Supabase que sua conta pode ler; cadastros locais deste navegador incluídos à parte.',
  };
}

export interface ResultadoExclusao {
  chamados: Chamado[];
  ativos: Ativo[];
  auditoria: RegistroAuditoria[];
  resumo: {
    chamadosRemovidos: number;
    comentariosAnonimizados: number;
    atendimentosDesvinculados: number;
    equipamentosDevolvidos: number;
    registrosAnonimizados: number;
  };
}

function trocarNome(texto: string, nome: string): string {
  return nome ? texto.split(nome).join(ANONIMO) : texto;
}

/**
 * Elimina os dados pessoais do titular: remove os chamados que ele abriu,
 * anonimiza autoria e texto dos comentários dele em chamados de outras pessoas,
 * desvincula atendimentos (técnico) e equipamentos, e anonimiza a auditoria
 * (o registro de que algo aconteceu fica; quem fez, não).
 */
export function apagarDadosDoTitular(
  nome: string,
  dados: { chamados: Chamado[]; ativos: Ativo[]; auditoria: RegistroAuditoria[] },
): ResultadoExclusao {
  let comentariosAnonimizados = 0;
  let atendimentosDesvinculados = 0;
  const proprios = dados.chamados.filter((c) => c.solicitante === nome);
  const chamados = dados.chamados
    .filter((c) => c.solicitante !== nome)
    .map((c) => {
      const tecnico = c.tecnico === nome ? null : c.tecnico;
      if (c.tecnico === nome) atendimentosDesvinculados += 1;
      return {
        ...c,
        tecnico,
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
    const tocado = r.ator === nome || r.detalhe.includes(nome) || r.alvo.includes(nome);
    if (!tocado) return r;
    registrosAnonimizados += 1;
    return { ...r, ator: r.ator === nome ? ANONIMO : r.ator, detalhe: trocarNome(r.detalhe, nome), alvo: trocarNome(r.alvo, nome) };
  });
  return {
    chamados,
    ativos,
    auditoria,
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
