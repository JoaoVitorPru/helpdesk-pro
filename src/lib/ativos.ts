// Ativos de TI: cadastro simples (equipamento, patrimônio, responsável,
// garantia), vínculo com chamados e histórico por ativo. Puro.

import type { Chamado } from './domain';
import { chaveData, instanteDeParedeSp } from './expediente';

export type TipoAtivo =
  | 'Notebook'
  | 'Desktop'
  | 'Monitor'
  | 'Impressora'
  | 'Celular'
  | 'Telefone IP'
  | 'Rede'
  | 'Periférico';

export const TIPOS_ATIVO: TipoAtivo[] = ['Notebook', 'Desktop', 'Monitor', 'Impressora', 'Celular', 'Telefone IP', 'Rede', 'Periférico'];

export type SituacaoAtivo = 'em_uso' | 'estoque' | 'manutencao' | 'baixado';

export const ROTULO_SITUACAO_ATIVO: Record<SituacaoAtivo, string> = {
  em_uso: 'Em uso',
  estoque: 'Em estoque',
  manutencao: 'Em manutenção',
  baixado: 'Baixado',
};

export interface Ativo {
  id: string;
  /** Número de patrimônio, único (ex.: PAT-00231). */
  patrimonio: string;
  tipo: TipoAtivo;
  /** Marca e modelo ("Dell Latitude 5440"). */
  modelo: string;
  numeroSerie: string;
  /** Pessoa responsável (mesmo nome usado nos chamados) ou setor, para itens compartilhados. */
  responsavel: string;
  departamento: string;
  /** Fim da garantia (AAAA-MM-DD) ou vazio se não houver. */
  garantiaAte: string;
  situacao: SituacaoAtivo;
  observacao: string;
  /** Empresa dona do equipamento (multi-empresa). Ausente nos dados antigos. */
  empresaId?: string | null;
}

export type EstadoGarantia = 'vigente' | 'vencendo' | 'vencida' | 'sem_garantia';

export const ROTULO_GARANTIA: Record<EstadoGarantia, string> = {
  vigente: 'Garantia vigente',
  vencendo: 'Garantia vencendo',
  vencida: 'Garantia vencida',
  sem_garantia: 'Sem garantia',
};

/** Dias de antecedência para avisar que a garantia está acabando. */
export const AVISO_GARANTIA_DIAS = 60;

/** Estado da garantia no dia de `agora` (garantia vale até o fim do dia informado). */
export function estadoGarantia(ativo: Pick<Ativo, 'garantiaAte'>, agora: Date = new Date()): EstadoGarantia {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ativo.garantiaAte ?? '');
  if (!m) return 'sem_garantia';
  const fim = instanteDeParedeSp(Number(m[1]), Number(m[2]), Number(m[3]), 23, 59, 59).getTime() + 999;
  const diff = fim - agora.getTime();
  if (diff < 0) return 'vencida';
  if (diff <= AVISO_GARANTIA_DIAS * 86_400_000) return 'vencendo';
  return 'vigente';
}

/** Dias até o fim da garantia (negativo = já venceu); null se não houver data. */
export function diasDeGarantia(ativo: Pick<Ativo, 'garantiaAte'>, agora: Date = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ativo.garantiaAte ?? '');
  if (!m) return null;
  const fim = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const hoje = Date.parse(`${chaveData(agora)}T00:00:00Z`);
  return Math.round((fim - hoje) / 86_400_000);
}

/** Chamados do ativo, do mais recente para o mais antigo. */
export function chamadosDoAtivo(chamados: Chamado[], ativoId: string): Chamado[] {
  return chamados
    .filter((c) => c.ativoId === ativoId)
    .sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime());
}

/** Equipamentos sob responsabilidade da pessoa (para "Meus equipamentos"). */
export function ativosDoResponsavel(ativos: Ativo[], nome: string): Ativo[] {
  return ativos.filter((a) => a.responsavel === nome && a.situacao !== 'baixado');
}

/** Reincidência: ativos com N+ chamados — candidatos a troca. */
export function ativosProblematicos(ativos: Ativo[], chamados: Chamado[], minimo = 2): { ativo: Ativo; chamados: number }[] {
  return ativos
    .map((ativo) => ({ ativo, chamados: chamados.filter((c) => c.ativoId === ativo.id).length }))
    .filter((x) => x.chamados >= minimo)
    .sort((a, b) => b.chamados - a.chamados);
}

export function validarAtivo(a: Ativo, existentes: Ativo[]): string | null {
  if (!/^[A-Z]{2,5}-\d{3,6}$/.test(a.patrimonio.trim().toUpperCase()))
    return 'Patrimônio no formato SIGLA-NÚMERO (ex.: PAT-00231).';
  if (existentes.some((x) => x.id !== a.id && x.patrimonio.trim().toUpperCase() === a.patrimonio.trim().toUpperCase()))
    return 'Já existe um ativo com esse patrimônio.';
  if (!TIPOS_ATIVO.includes(a.tipo)) return 'Tipo de equipamento inválido.';
  if (a.modelo.trim().length < 2) return 'Informe marca e modelo.';
  if (!a.responsavel.trim()) return 'Informe o responsável (pessoa ou setor).';
  if (a.garantiaAte && !/^\d{4}-\d{2}-\d{2}$/.test(a.garantiaAte)) return 'Data de garantia inválida.';
  return null;
}

/** Próximo número de patrimônio livre (PAT-00001, PAT-00002…). */
export function proximoPatrimonio(ativos: Ativo[]): string {
  const maior = ativos.reduce((m, a) => Math.max(m, Number(/(\d+)$/.exec(a.patrimonio)?.[1] ?? 0)), 0);
  return `PAT-${String(maior + 1).padStart(5, '0')}`;
}

export function buscarAtivos(ativos: Ativo[], termo: string): Ativo[] {
  const t = termo.trim().toLowerCase();
  if (!t) return ativos;
  return ativos.filter((a) =>
    `${a.patrimonio} ${a.tipo} ${a.modelo} ${a.numeroSerie} ${a.responsavel} ${a.departamento}`.toLowerCase().includes(t),
  );
}

/** Data AAAA-MM-DD deslocada em dias a partir de `agora` (seed relativo). */
function dataRelativa(agora: Date, dias: number): string {
  const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Ativos de exemplo (fictícios) ligados às pessoas e chamados do seed. */
export function ativosExemplo(agora: Date = new Date()): Ativo[] {
  const a = (
    id: string,
    patrimonio: string,
    tipo: TipoAtivo,
    modelo: string,
    numeroSerie: string,
    responsavel: string,
    departamento: string,
    garantiaDias: number | null,
    situacao: SituacaoAtivo = 'em_uso',
    observacao = '',
  ): Ativo => ({
    id,
    patrimonio,
    tipo,
    modelo,
    numeroSerie,
    responsavel,
    departamento,
    garantiaAte: garantiaDias === null ? '' : dataRelativa(agora, garantiaDias),
    situacao,
    observacao,
  });
  return [
    a('at-1', 'PAT-00112', 'Notebook', 'Dell Latitude 5440', 'DL5440-8K2M1', 'Fernanda Rocha', 'Financeiro', 410),
    a('at-2', 'PAT-00113', 'Monitor', 'LG 24MP400 24"', 'LG24-55102', 'Fernanda Rocha', 'Financeiro', 25),
    a('at-3', 'PAT-00045', 'Impressora', 'Brother MFC-L8900CDW (2º andar)', 'BR8900-33410', 'Administrativo', 'Administrativo', -120, 'em_uso', 'Multifuncional compartilhada do 2º andar.'),
    a('at-4', 'PAT-00078', 'Impressora', 'Zebra ZD220 (etiquetas)', 'ZB220-77201', 'Expedição', 'Expedição', 190),
    a('at-5', 'PAT-00090', 'Rede', 'Switch TP-Link 24p (rack Expedição)', 'TPL-SG1024-1901', 'Expedição', 'Expedição', 540),
    a('at-6', 'PAT-00131', 'Desktop', 'Lenovo ThinkCentre M70s', 'LNM70-11873', 'Renata Alves', 'Financeiro', -30),
    a('at-7', 'PAT-00140', 'Notebook', 'Lenovo ThinkPad E14', 'TPE14-6621', 'Camila Ribeiro', 'Marketing', 280),
    a('at-8', 'PAT-00141', 'Monitor', 'Samsung 27" F27T350', 'SMF27-90012', 'Lucas Ferreira', 'Marketing', 45),
    a('at-9', 'PAT-00150', 'Telefone IP', 'Grandstream GXP1610 (recepção)', 'GXP-161044', 'Recepção', 'Administrativo', null),
    a('at-10', 'PAT-00151', 'Periférico', 'Kit mouse e teclado Logitech MK270', 'LGMK270-5521', 'Juliana Prado', 'Comercial', 300),
    a('at-11', 'PAT-00160', 'Notebook', 'Dell Vostro 3520', 'DV3520-4410', 'Lucas Ferreira', 'Marketing', 15),
    a('at-13', 'PAT-00134', 'Notebook', 'HP ProBook 440 G8', 'HP440-22871', 'Renata Alves', 'Financeiro', -400, 'em_uso', 'Disco de 256 GB quase cheio.'),
    a('at-12', 'PAT-00170', 'Notebook', 'Dell Latitude 3440', 'DL3440-0091', 'Estoque TI', 'TI', 700, 'estoque', 'Reserva para novos colaboradores.'),
  ];
}

/** Quais chamados do seed vêm vinculados a ativos (código → id do ativo). */
export const VINCULOS_SEED: Record<string, string> = {
  'CH-1048': 'at-1',
  'CH-1047': 'at-3',
  'CH-1045': 'at-5',
  'CH-1044': 'at-11',
  'CH-1038': 'at-4',
  'CH-1036': 'at-10',
  'CH-1033': 'at-6',
  'CH-1031': 'at-8',
  'CH-1029': 'at-9',
  'CH-1041': 'at-13',
  'CH-1039': 'at-7',
};
