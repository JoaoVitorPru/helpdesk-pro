import type { Usuario } from './domain';

export const PERFIS_DEMO: Usuario[] = [
  { nome: 'João Prudencio', papel: 'tecnico', departamento: 'TI', empresaId: null },
  { nome: 'Fernanda Rocha', papel: 'solicitante', departamento: 'Financeiro', empresaId: 'emp-vetor' },
];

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
