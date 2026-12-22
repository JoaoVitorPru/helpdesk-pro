// Ícones Lucide por categoria e status (decorativos; o texto ao lado dá o significado).
import {
  ArchiveRestore,
  CircleCheck,
  CircleDot,
  CircleHelp,
  Clock,
  HardDrive,
  LayoutGrid,
  Lock,
  Mail,
  Monitor,
  Phone,
  Printer,
  ShieldCheck,
  Users,
  Wifi,
  type LucideIcon,
} from 'lucide-react';
import type { Categoria, Status } from './lib/domain';

export const ICONE_CATEGORIA: Record<Categoria, LucideIcon> = {
  Windows: Monitor,
  'Microsoft 365': Mail,
  Impressora: Printer,
  Rede: Wifi,
  'Active Directory': Users,
  Hardware: HardDrive,
  Segurança: ShieldCheck,
  Telefonia: Phone,
  Sistemas: LayoutGrid,
  Backup: ArchiveRestore,
  Outro: CircleHelp,
};

export const ICONE_STATUS: Record<Status, LucideIcon> = {
  aberto: CircleDot,
  em_atendimento: Clock,
  resolvido: CircleCheck,
  fechado: Lock,
};
