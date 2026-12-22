import type { Usuario } from './domain';

export const PERFIS_DEMO: Usuario[] = [
  { nome: 'João Prudencio', papel: 'tecnico', departamento: 'TI' },
  { nome: 'Fernanda Rocha', papel: 'solicitante', departamento: 'Financeiro' },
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
