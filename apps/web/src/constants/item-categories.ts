export interface ItemCategoryOption {
  readonly label: string;
  readonly rarityCapable: boolean;
  readonly value: string;
}

export const ITEM_CATEGORIES: ItemCategoryOption[] = [
  { label: 'Weapon', rarityCapable: true, value: 'weapon' },
  { label: 'Armor', rarityCapable: true, value: 'armor' },
  {
    label: 'Adventuring Gear',
    rarityCapable: false,
    value: 'adventuring-gear',
  },
  { label: 'Ammunition', rarityCapable: false, value: 'ammunition' },
  { label: 'Equipment Packs', rarityCapable: false, value: 'equipment-packs' },
  { label: 'Tools', rarityCapable: false, value: 'tools' },
  {
    label: 'Mounts & Vehicles',
    rarityCapable: false,
    value: 'mounts-and-vehicles',
  },
  { label: 'Trade Goods', rarityCapable: false, value: 'trade-goods' },
  { label: 'Wondrous Items', rarityCapable: true, value: 'wondrous-items' },
  { label: 'Potions', rarityCapable: true, value: 'potion' },
  { label: 'Rings', rarityCapable: true, value: 'ring' },
  { label: 'Rods', rarityCapable: true, value: 'rod' },
  { label: 'Scrolls', rarityCapable: true, value: 'scroll' },
  { label: 'Staves', rarityCapable: true, value: 'staff' },
  { label: 'Wands', rarityCapable: true, value: 'wand' },
];

export function getItemCategoryLabel(
  category: string | null | undefined,
): string {
  return category
    ? (ITEM_CATEGORIES.find((c) => c.value === category)?.label ?? category)
    : 'Uncategorized';
}

export function isRarityCapable(category: string | undefined): boolean {
  return category
    ? (ITEM_CATEGORIES.find((c) => c.value === category)?.rarityCapable ??
        false)
    : true;
}
