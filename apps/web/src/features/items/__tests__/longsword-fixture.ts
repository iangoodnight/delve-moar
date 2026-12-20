// Test fixture: Longsword, shaped like the SRD API response (camelCase).
// A mundane weapon — no rarity — that exercises the equipment-side detail
// fields: cost, weight, weapon category and range, damage, two-handed
// damage, and properties.
import type { Item } from '@/features/items/api';

export const longswordItem: Item = {
  content: {
    cost: { quantity: 15, unit: 'gp' },
    damage: {
      damageBonus: 0,
      damageDice: '1d8',
      damageType: { index: 'slashing', name: 'Slashing' },
    },
    desc: [],
    name: 'Longsword',
    properties: [{ index: 'versatile', name: 'Versatile' }],
    twoHandedDamage: {
      damageBonus: 0,
      damageDice: '1d10',
      damageType: { index: 'slashing', name: 'Slashing' },
    },
    weaponCategory: 'Martial',
    weaponRange: 'Melee',
    weight: 3,
  },
  contentSource: {
    attribution: 'Wizards of the Coast LLC',
    dataProvider: '5e-bits/5e-database',
    dataProviderUrl: 'https://github.com/5e-bits/5e-database',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    type: 'srd',
  },
  edition: '2014',
  id: 'ae5fa840-c1c6-4639-9ae7-cbf31c9c701c',
  itemCategory: 'weapon',
  name: 'Longsword',
  rarity: null,
  slug: 'longsword',
};
