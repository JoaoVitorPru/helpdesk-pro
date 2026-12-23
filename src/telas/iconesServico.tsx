import { LayoutGrid, type LucideProps } from 'lucide-react';
import { ICONES_SERVICO } from '../icones';

export function IconeServico({ nome, ...props }: { nome: string } & LucideProps) {
  const Ic = ICONES_SERVICO[nome] ?? LayoutGrid;
  return <Ic {...props} />;
}
