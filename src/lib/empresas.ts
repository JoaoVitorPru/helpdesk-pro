// Multi-empresa (onda 3): organizações/clientes separados dentro da mesma
// operação. Técnico enxerga todas e filtra por empresa; solicitante só vê a
// própria. Regras puras — o isolamento é demonstrável e testado aqui; no modo
// real, o mesmo isolamento vira policy de RLS (ver supabase/v6.sql).

import {
  EMPRESA_POR_SOLICITANTE_SEED,
  empresaIdDoChamado,
  estadoSla,
  mediaSatisfacao,
  type Chamado,
  type Usuario,
} from './domain';

export type PlanoEmpresa = 'Essencial' | 'Profissional' | 'Enterprise';

export interface Empresa {
  id: string;
  nome: string;
  segmento: string;
  cidade: string;
  plano: PlanoEmpresa;
  ativa: boolean;
}

export const PLANOS_EMPRESA: PlanoEmpresa[] = ['Essencial', 'Profissional', 'Enterprise'];

/** Empresa dos dados antigos (antes da onda 3) e dos cadastros sem empresa. */
export const EMPRESA_PADRAO_ID = 'emp-vetor';

export const EMPRESAS_PADRAO: Empresa[] = [
  { id: 'emp-vetor', nome: 'Vetor Contabilidade', segmento: 'Contabilidade', cidade: 'Joinville/SC', plano: 'Profissional', ativa: true },
  { id: 'emp-vitta', nome: 'Clínica Vitta Saúde', segmento: 'Saúde', cidade: 'Joinville/SC', plano: 'Enterprise', ativa: true },
  { id: 'emp-horizonte', nome: 'Transportes Horizonte', segmento: 'Logística', cidade: 'Araquari/SC', plano: 'Essencial', ativa: true },
];

/** Conta real começa com uma empresa só (a da própria pessoa), sem fictícias. */
export const EMPRESA_CONTA_REAL: Empresa[] = [
  { id: 'emp-propria', nome: 'Minha empresa', segmento: '', cidade: '', plano: 'Essencial', ativa: true },
];

/** Empresa de cada pessoa dos dados de exemplo (definida no domain). */
export const EMPRESA_POR_SOLICITANTE = EMPRESA_POR_SOLICITANTE_SEED;

export function empresaDoSolicitante(nome: string): string {
  return Object.hasOwn(EMPRESA_POR_SOLICITANTE, nome) ? EMPRESA_POR_SOLICITANTE[nome] : EMPRESA_PADRAO_ID;
}

/** Empresa de um chamado: a gravada nele ou, nos dados antigos, a do solicitante. */
export function empresaDeChamado(chamado: Pick<Chamado, 'empresaId' | 'solicitante'>): string {
  return empresaIdDoChamado(chamado);
}

/** Empresa de um cadastro qualquer (ativo, contrato…) com o mesmo critério. */
export function empresaDeCadastro(
  item: { empresaId?: string | null; responsavel?: string; cliente?: string },
): string {
  if (item.empresaId) return item.empresaId;
  if (item.responsavel) return empresaDoSolicitante(item.responsavel);
  return EMPRESA_PADRAO_ID;
}

export type FiltroEmpresa = string; // id da empresa ou 'todas'

export function chamadosDaEmpresa(chamados: Chamado[], filtro: FiltroEmpresa): Chamado[] {
  if (!filtro || filtro === 'todas') return chamados;
  return chamados.filter((c) => empresaDeChamado(c) === filtro);
}

export function cadastrosDaEmpresa<T extends { empresaId?: string | null; responsavel?: string; cliente?: string }>(
  itens: T[],
  filtro: FiltroEmpresa,
): T[] {
  if (!filtro || filtro === 'todas') return itens;
  return itens.filter((i) => empresaDeCadastro(i) === filtro);
}

/**
 * Quem pode ver o quê: técnico atende todas as empresas (e filtra quando
 * quiser); solicitante só enxerga a própria empresa — mesmo que um chamado de
 * outra empresa apareça na lista bruta, ele é cortado aqui.
 */
export function podeVerEmpresa(
  usuario: Pick<Usuario, 'papel' | 'empresaId' | 'nome'>,
  empresaId: string,
): boolean {
  if (usuario.papel === 'tecnico') return true;
  const minha = usuario.empresaId || empresaDoSolicitante(usuario.nome);
  return minha === empresaId;
}

export function isolarPorEmpresa(
  chamados: Chamado[],
  usuario: Pick<Usuario, 'papel' | 'empresaId' | 'nome'>,
): Chamado[] {
  if (usuario.papel === 'tecnico') return chamados;
  return chamados.filter((c) => podeVerEmpresa(usuario, empresaDeChamado(c)));
}

export interface ResumoEmpresa {
  empresa: Empresa;
  total: number;
  ativos: number;
  slaVencidos: number;
  satisfacaoMedia: number | null;
  avaliacoes: number;
}

export function resumoEmpresas(
  empresas: Empresa[],
  chamados: Chamado[],
  agora: Date = new Date(),
): ResumoEmpresa[] {
  return empresas.map((empresa) => {
    const daEmpresa = chamados.filter((c) => empresaDeChamado(c) === empresa.id);
    const sat = mediaSatisfacao(daEmpresa);
    return {
      empresa,
      total: daEmpresa.length,
      ativos: daEmpresa.filter((c) => c.status === 'aberto' || c.status === 'em_atendimento' || c.status === 'aguardando_solicitante').length,
      slaVencidos: daEmpresa.filter((c) => estadoSla(c, agora) === 'vencido').length,
      satisfacaoMedia: sat.media,
      avaliacoes: sat.avaliacoes,
    };
  });
}

export function nomeEmpresa(empresas: Empresa[], empresaId: string): string {
  return empresas.find((e) => e.id === empresaId)?.nome ?? 'Empresa';
}

export function validarEmpresa(
  empresa: Pick<Empresa, 'id' | 'nome'>,
  existentes: Empresa[],
): string | null {
  if (empresa.nome.trim().length < 2) return 'Informe o nome da empresa.';
  const alvo = empresa.nome.trim().toLowerCase();
  if (existentes.some((e) => e.id !== empresa.id && e.nome.trim().toLowerCase() === alvo))
    return 'Já existe uma empresa com esse nome.';
  return null;
}

/**
 * Salvar a partir de uma lista FILTRADA por empresa sem apagar as outras:
 * a tela edita só o recorte; o merge preserva quem estava fora do filtro,
 * aplica edições/criações do recorte e honra exclusões dentro dele.
 * (Salvar o recorte como lista inteira apagava as demais empresas.)
 */
export function mesclarFiltrados<T extends { id: string }>(completa: T[], recorteAntes: T[], recorteDepois: T[]): T[] {
  const idsRecorte = new Set(recorteAntes.map((i) => i.id));
  const depoisPorId = new Map(recorteDepois.map((i) => [i.id, i]));
  const resultado: T[] = [];
  for (const item of completa) {
    if (!idsRecorte.has(item.id)) resultado.push(item);
    else if (depoisPorId.has(item.id)) resultado.push(depoisPorId.get(item.id)!);
    // estava no recorte e sumiu = excluído na tela
  }
  const idsCompleta = new Set(completa.map((i) => i.id));
  for (const item of recorteDepois) if (!idsCompleta.has(item.id)) resultado.push(item);
  return resultado;
}
