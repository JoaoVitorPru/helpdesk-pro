// Ícones Lucide por categoria e status (decorativos; o texto ao lado dá o significado).
import { CircleCheck, CircleDot, CircleHelp, Clock, HardDrive, Lock, Mail, Monitor, Printer, Users, Wifi, type LucideIcon } from 'lucide-react';
import type { Categoria, Status } from './lib/domain';

export const ICONE_CATEGORIA: Record<Categoria, LucideIcon> = {
  Windows: Monitor,
  'Microsoft 365': Mail,
  Impressora: Printer,
  Rede: Wifi,
  'Active Directory': Users,
  Hardware: HardDrive,
  Outro: CircleHelp,
};

export const ICONE_STATUS: Record<Status, LucideIcon> = {
  aberto: CircleDot,
  em_atendimento: Clock,
  resolvido: CircleCheck,
  fechado: Lock,
};
