import { paths } from '@/config/paths';

export interface LinkDescriptor {
  readonly label: string;
  readonly to: string;
}

export const LINKS: readonly LinkDescriptor[] = [
  {
    label: 'Monsters',
    to: paths.monsters.path,
  },
  {
    label: 'Items',
    to: paths.items.path,
  },
  {
    label: 'Spells',
    to: paths.spells.path,
  },
];
