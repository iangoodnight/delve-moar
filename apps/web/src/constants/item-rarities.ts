// Rarity values mirror what the seeder stores: lowercase strings matching
// the SRD `rarity.name` field. Badge colors use the Radix accent palette.
// Shared across features (items browse, books contents).

export interface ItemRarityOption {
  readonly badgeColor:
    'amber' | 'blue' | 'gray' | 'green' | 'orange' | 'purple' | 'red';
  readonly label: string;
  readonly value: ItemRarityValue;
}

export type ItemRarityValue =
  | 'artifact'
  | 'common'
  | 'legendary'
  | 'rare'
  | 'uncommon'
  | 'varies'
  | 'very rare';

export const ITEM_RARITIES: ItemRarityOption[] = [
  { badgeColor: 'gray', label: 'Common', value: 'common' },
  { badgeColor: 'green', label: 'Uncommon', value: 'uncommon' },
  { badgeColor: 'blue', label: 'Rare', value: 'rare' },
  { badgeColor: 'purple', label: 'Very Rare', value: 'very rare' },
  { badgeColor: 'orange', label: 'Legendary', value: 'legendary' },
  { badgeColor: 'red', label: 'Artifact', value: 'artifact' },
  { badgeColor: 'amber', label: 'Varies', value: 'varies' },
];

export function getRarityOption(
  rarity: string | null | undefined,
): ItemRarityOption | undefined {
  return rarity
    ? ITEM_RARITIES.find((r) => r.value === rarity.toLowerCase())
    : undefined;
}
