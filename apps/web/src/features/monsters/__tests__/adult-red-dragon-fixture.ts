// Test fixture: Adult Red Dragon, shaped like the SRD API response
// (camelCase). Trimmed where convenient but covers every stat-block
// section the renderer touches.
import type { Monster } from '@/features/monsters/api';

export const adultRedDragonMonster: Monster = {
  challengeRating: '17',
  content: {
    actions: [
      { desc: 'Melee Weapon Attack: +14 to hit.', name: 'Bite' },
      { desc: 'Melee Weapon Attack: +14 to hit.', name: 'Claw' },
    ],
    alignment: 'chaotic evil',
    armorClass: [{ type: 'natural', value: 19 }],
    challengeRating: 17,
    charisma: 21,
    conditionImmunities: [],
    constitution: 25,
    damageImmunities: ['fire'],
    damageResistances: [],
    damageVulnerabilities: [],
    dexterity: 10,
    hitDice: '19d12',
    hitPoints: 256,
    hitPointsRoll: '19d12+133',
    intelligence: 16,
    languages: 'Common, Draconic',
    legendaryActions: [
      { desc: 'The dragon makes a Wisdom check.', name: 'Detect' },
    ],
    name: 'Adult Red Dragon',
    proficiencies: [
      {
        proficiency: {
          index: 'saving-throw-dex',
          name: 'Saving Throw: DEX',
        },
        value: 6,
      },
      {
        proficiency: {
          index: 'saving-throw-con',
          name: 'Saving Throw: CON',
        },
        value: 13,
      },
      {
        proficiency: {
          index: 'skill-perception',
          name: 'Skill: Perception',
        },
        value: 13,
      },
      {
        proficiency: {
          index: 'skill-stealth',
          name: 'Skill: Stealth',
        },
        value: 6,
      },
    ],
    proficiencyBonus: 6,
    senses: {
      blindsight: '60 ft.',
      darkvision: '120 ft.',
      passivePerception: 23,
    },
    size: 'Huge',
    specialAbilities: [
      {
        desc: 'If the dragon fails a saving throw, it can choose to succeed instead.',
        name: 'Legendary Resistance',
      },
    ],
    speed: { climb: '40 ft.', fly: '80 ft.', walk: '40 ft.' },
    strength: 27,
    type: 'dragon',
    wisdom: 13,
    xp: 18_000,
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
  id: '7c2ed6d9-fad8-45d1-b39c-840992fb36c3',
  monsterType: 'dragon',
  name: 'Adult Red Dragon',
  slug: 'adult-red-dragon',
};
