// Catálogo de serviços: pedidos padronizados com formulário próprio e SLA do
// serviço. O chamado nasce com o serviço e os campos preenchidos. Puro.

import {
  CATEGORIAS,
  dataCalendarioValida,
  PRIORIDADES,
  type CampoPreenchido,
  type Categoria,
  type Prioridade,
} from './domain';
import type { TipoAprovacao } from './aprovacoes';

export type TipoCampo = 'texto' | 'texto_longo' | 'selecao' | 'data' | 'sim_nao';

export interface CampoServico {
  id: string;
  rotulo: string;
  tipo: TipoCampo;
  obrigatorio: boolean;
  /** Opções para 'selecao'. */
  opcoes?: string[];
  ajuda?: string;
}

export type AreaAtendimento = 'TI' | 'RH' | 'Facilities' | 'Financeiro';

export interface Servico {
  /** Área que atende (ESM, v8.5). Ausente = TI, como sempre foi. */
  area?: AreaAtendimento;
  /** Fila (equipe) que recebe o pedido. Ausente = fila padrão da categoria. */
  equipeId?: string;
  id: string;
  nome: string;
  descricao: string;
  categoria: Categoria;
  prioridade: Prioridade;
  /** SLA de resolução do serviço, em horas. */
  slaHoras: number;
  /** Nome do ícone Lucide (ver ICONE_SERVICO em telas). */
  icone: string;
  campos: CampoServico[];
  ativo: boolean;
  /** 5.0: pedido só avança depois de aprovado. Ausente = padrão do serviço (ver aprovacoes.ts). */
  aprovacao?: TipoAprovacao | null;
}

export const ROTULO_TIPO_CAMPO: Record<TipoCampo, string> = {
  texto: 'Texto curto',
  texto_longo: 'Texto longo',
  selecao: 'Lista de opções',
  data: 'Data',
  sim_nao: 'Sim / Não',
};

export const SERVICOS_PADRAO: Servico[] = [
  {
    id: 'sv-onboarding',
    nome: 'Novo colaborador',
    descricao: 'Conta de rede, e-mail, acessos e equipamento para quem está chegando.',
    categoria: 'Active Directory',
    prioridade: 'media',
    slaHoras: 16,
    icone: 'user-plus',
    ativo: true,
    campos: [
      { id: 'nome', rotulo: 'Nome completo de quem chega', tipo: 'texto', obrigatorio: true },
      { id: 'inicio', rotulo: 'Data de início', tipo: 'data', obrigatorio: true },
      { id: 'cargo', rotulo: 'Cargo', tipo: 'texto', obrigatorio: true },
      { id: 'equipamento', rotulo: 'Equipamento', tipo: 'selecao', obrigatorio: true, opcoes: ['Notebook', 'Desktop', 'Já tem equipamento'] },
      { id: 'acessos', rotulo: 'Sistemas e pastas que precisa acessar', tipo: 'texto_longo', obrigatorio: false, ajuda: 'Ex.: ERP módulo Compras, pasta \\\\servidor\\Compras' },
    ],
  },
  {
    id: 'sv-desligamento',
    nome: 'Desligamento',
    descricao: 'Bloqueio de contas, backup da caixa de e-mail e recolhimento de equipamento.',
    categoria: 'Active Directory',
    prioridade: 'alta',
    slaHoras: 8,
    icone: 'user-minus',
    ativo: true,
    campos: [
      { id: 'nome', rotulo: 'Nome de quem sai', tipo: 'texto', obrigatorio: true },
      { id: 'ultimo_dia', rotulo: 'Último dia', tipo: 'data', obrigatorio: true },
      { id: 'repasse', rotulo: 'Repassar e-mails para', tipo: 'texto', obrigatorio: false },
      { id: 'backup', rotulo: 'Guardar cópia da caixa de e-mail?', tipo: 'sim_nao', obrigatorio: true },
    ],
  },
  {
    id: 'sv-acesso',
    nome: 'Acesso a sistema ou pasta',
    descricao: 'Liberação de acesso com aprovação do gestor.',
    categoria: 'Sistemas',
    prioridade: 'media',
    slaHoras: 8,
    icone: 'key-round',
    ativo: true,
    campos: [
      { id: 'recurso', rotulo: 'Sistema ou pasta', tipo: 'texto', obrigatorio: true },
      { id: 'nivel', rotulo: 'Tipo de acesso', tipo: 'selecao', obrigatorio: true, opcoes: ['Somente leitura', 'Leitura e escrita', 'Administrador'] },
      { id: 'gestor', rotulo: 'Gestor que aprova', tipo: 'texto', obrigatorio: true },
      { id: 'motivo', rotulo: 'Para que precisa', tipo: 'texto_longo', obrigatorio: true },
    ],
  },
  {
    id: 'sv-software',
    nome: 'Instalar programa',
    descricao: 'Instalação de programa licenciado ou gratuito aprovado pela TI.',
    categoria: 'Windows',
    prioridade: 'baixa',
    slaHoras: 24,
    icone: 'package',
    ativo: true,
    campos: [
      { id: 'programa', rotulo: 'Programa', tipo: 'texto', obrigatorio: true },
      { id: 'licenca', rotulo: 'A empresa já tem licença?', tipo: 'sim_nao', obrigatorio: true },
      { id: 'motivo', rotulo: 'Para que vai usar', tipo: 'texto_longo', obrigatorio: false },
    ],
  },
  {
    id: 'sv-equipamento',
    nome: 'Equipamento ou periférico',
    descricao: 'Troca, empréstimo ou compra de notebook, monitor, headset, mouse…',
    categoria: 'Hardware',
    prioridade: 'baixa',
    slaHoras: 40,
    icone: 'monitor',
    ativo: true,
    campos: [
      { id: 'item', rotulo: 'O que você precisa', tipo: 'selecao', obrigatorio: true, opcoes: ['Monitor', 'Headset', 'Mouse/teclado', 'Notebook', 'Webcam', 'Outro'] },
      { id: 'motivo', rotulo: 'Motivo', tipo: 'selecao', obrigatorio: true, opcoes: ['Novo', 'Troca por defeito', 'Empréstimo'] },
      { id: 'detalhes', rotulo: 'Detalhes', tipo: 'texto_longo', obrigatorio: false },
    ],
  },
  {
    id: 'sv-mfa',
    nome: 'Redefinir senha ou segundo fator (MFA)',
    descricao: 'Senha esquecida, conta bloqueada ou celular novo para o autenticador.',
    categoria: 'Segurança',
    prioridade: 'alta',
    slaHoras: 2,
    icone: 'shield-check',
    ativo: true,
    campos: [
      { id: 'conta', rotulo: 'Qual conta', tipo: 'selecao', obrigatorio: true, opcoes: ['Rede/Windows', 'Microsoft 365', 'ERP', 'VPN'] },
      { id: 'situacao', rotulo: 'O que aconteceu', tipo: 'selecao', obrigatorio: true, opcoes: ['Esqueci a senha', 'Conta bloqueada', 'Troquei de celular (MFA)'] },
      { id: 'contato', rotulo: 'Telefone para confirmar sua identidade', tipo: 'texto', obrigatorio: true, ajuda: 'A TI liga para confirmar antes de redefinir.' },
    ],
  },
];

export type ValoresFormulario = Record<string, string>;

/** Erros por campo (id → mensagem); objeto vazio = formulário válido. */
export function validarFormulario(servico: Servico, valores: ValoresFormulario): Record<string, string> {
  const erros: Record<string, string> = {};
  for (const campo of servico.campos) {
    const v = (typeof valores[campo.id] === 'string' ? valores[campo.id] : '').trim();
    // Mensagem diz QUAL campo e como corrigir: ela aparece igual no resumo
    // "Há um problema" e junto ao campo (padrão GOV.UK).
    const nome = `“${campo.rotulo}”`;
    if (campo.obrigatorio && !v) {
      erros[campo.id] =
        campo.tipo === 'selecao' ? `Escolha uma opção em ${nome}.`
        : campo.tipo === 'sim_nao' ? `Responda ${nome} com sim ou não.`
        : `Preencha ${nome}.`;
      continue;
    }
    if (!v) continue;
    if (campo.tipo === 'data' && !dataCalendarioValida(v)) erros[campo.id] = `${nome}: informe uma data válida (dia, mês e ano).`;
    if (campo.tipo === 'selecao' && campo.opcoes && !campo.opcoes.includes(v)) erros[campo.id] = `Escolha uma das opções de ${nome}.`;
    if (campo.tipo === 'sim_nao' && v !== 'Sim' && v !== 'Não') erros[campo.id] = `Responda ${nome} com sim ou não.`;
  }
  return erros;
}

function formatarValor(campo: CampoServico, v: string): string {
  if (campo.tipo === 'data') {
    const [a, m, d] = v.split('-');
    return a && m && d ? `${d}/${m}/${a}` : v;
  }
  return v;
}

/** Campos preenchidos (rótulo + valor legível), na ordem do formulário. */
export function camposPreenchidos(servico: Servico, valores: ValoresFormulario): CampoPreenchido[] {
  return servico.campos
    .map((c) => ({ campo: c, v: (typeof valores[c.id] === 'string' ? valores[c.id] : '').trim() }))
    .filter(({ v }) => v)
    .map(({ campo, v }) => ({ rotulo: campo.rotulo, valor: formatarValor(campo, v) }));
}

export interface PedidoCatalogo {
  titulo: string;
  descricao: string;
  categoria: Categoria;
  prioridade: Prioridade;
  slaHoras: number;
  servicoId: string;
  servicoNome: string;
  camposServico: CampoPreenchido[];
  area: AreaAtendimento;
  equipeId?: string;
}

/** Título/descrição do chamado a partir do serviço e do formulário. */
export function montarPedido(servico: Servico, valores: ValoresFormulario, observacao = ''): PedidoCatalogo {
  const campos = camposPreenchidos(servico, valores);
  const destaque = campos[0]?.valor;
  const titulo = `${servico.nome}${destaque ? `: ${destaque}` : ''}`.slice(0, 200);
  const linhas = campos.map((c) => `• ${c.rotulo}: ${c.valor}`);
  const descricao = [
    `Pedido pelo catálogo de serviços — ${servico.nome}.`,
    ...linhas,
    observacao.trim() ? `\nObservação: ${observacao.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return {
    titulo: titulo.length >= 8 ? titulo : `Pedido: ${titulo}`,
    descricao: descricao.length >= 20 ? descricao : `${descricao} (pedido do catálogo)`,
    categoria: servico.categoria,
    prioridade: servico.prioridade,
    slaHoras: servico.slaHoras,
    servicoId: servico.id,
    servicoNome: servico.nome,
    camposServico: campos,
    area: servico.area ?? 'TI',
    equipeId: servico.equipeId,
  };
}

export function validarServico(s: Servico, existentes: Servico[] = []): string | null {
  if (s.nome.trim().length < 3) return 'Dê um nome ao serviço (mínimo de 3 caracteres).';
  if (existentes.some((x) => x.id !== s.id && x.nome.trim().toLowerCase() === s.nome.trim().toLowerCase()))
    return 'Já existe um serviço com esse nome.';
  if (!CATEGORIAS.includes(s.categoria)) return 'Categoria inválida.';
  if (!PRIORIDADES.includes(s.prioridade)) return 'Prioridade inválida.';
  if (!Number.isFinite(s.slaHoras) || s.slaHoras < 1 || s.slaHoras > 720) return 'O SLA do serviço deve ficar entre 1 e 720 horas.';
  const ids = new Set<string>();
  for (const c of s.campos) {
    if (!c.rotulo.trim()) return 'Todo campo precisa de um rótulo.';
    if (ids.has(c.id)) return 'Há campos repetidos.';
    ids.add(c.id);
    if (c.tipo === 'selecao' && (!c.opcoes || c.opcoes.filter((o) => o.trim()).length < 2))
      return `O campo “${c.rotulo}” precisa de pelo menos duas opções.`;
  }
  return null;
}

/** id estável a partir do rótulo ("Data de início" → "data_de_inicio"). */
export function idDoRotulo(rotulo: string, usados: string[] = []): string {
  const base =
    rotulo
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 30) || 'campo';
  const RESERVADOS = ['constructor', '__proto__', 'prototype', 'toString', 'valueOf', 'hasOwnProperty'];
  let id = RESERVADOS.includes(base) ? `${base}_campo` : base;
  for (let i = 2; usados.includes(id); i++) id = `${base}_${i}`;
  return id;
}

/** Busca no catálogo (nome + descrição), só serviços ativos para quem pede. */
export function buscarServicos(servicos: Servico[], termo: string, incluirInativos = false): Servico[] {
  const t = termo
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  return servicos.filter((s) => {
    if (!incluirInativos && !s.ativo) return false;
    if (!t) return true;
    const alvo = `${s.nome} ${s.descricao}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return t.split(/\s+/).every((p) => alvo.includes(p));
  });
}
