import type { Usuario } from './domain';

export const PERFIS_DEMO: Usuario[] = [
  { nome: 'João Prudencio', papel: 'tecnico', cargo: 'admin', departamento: 'TI', empresaId: null },
  { nome: 'Fernanda Rocha', papel: 'solicitante', cargo: 'solicitante', departamento: 'Financeiro', empresaId: 'emp-vetor' },
  { nome: 'Beatriz Santos', papel: 'tecnico', cargo: 'atendente', departamento: 'TI', empresaId: null },
  { nome: 'Clara Auditora', papel: 'tecnico', cargo: 'auditor', departamento: 'Auditoria', empresaId: null },
];

export const VERSAO_APP = '7.1.0';

export const DEPARTAMENTOS = [
  'Administrativo',
  'Comercial',
  'Diretoria',
  'Expedição',
  'Financeiro',
  'Marketing',
  'Recursos Humanos',
  'TI',
];
