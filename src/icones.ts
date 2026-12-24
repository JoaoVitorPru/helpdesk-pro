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
  PauseCircle,
  Phone,
  KeyRound,
  Package,
  Printer,
  ShieldCheck,
  UserMinus,
  UserPlus,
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
  aguardando_solicitante: PauseCircle,
  resolvido: CircleCheck,
  fechado: Lock,
};

/** Ícones disponíveis para serviços do catálogo (nome salvo → componente). */
export const ICONES_SERVICO: Record<string, LucideIcon> = {
  'user-plus': UserPlus,
  'user-minus': UserMinus,
  'key-round': KeyRound,
  package: Package,
  monitor: Monitor,
  'shield-check': ShieldCheck,
  grid: LayoutGrid,
};
