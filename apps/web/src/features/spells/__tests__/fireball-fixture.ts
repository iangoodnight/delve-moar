// Test fixture: Fireball (3rd-level evocation), shaped like the SRD API
// response (camelCase). Covers all required detail fields: components
// with material, concentration false, higherLevel, and two caster classes.
import type { Spell } from '@/features/spells/api';

export const fireballSpell: Spell = {
  content: {
    castingTime: '1 action',
    classes: [
      { index: 'sorcerer', name: 'Sorcerer' },
      { index: 'wizard', name: 'Wizard' },
    ],
    components: ['V', 'S', 'M'],
    concentration: false,
    desc: [
      'A bright streak flashes from your pointing finger to a point you choose within range and then blossoms with a low roar into an explosion of flame.',
      "The fire spreads around corners. It ignites flammable objects in the area that aren't being worn or carried.",
    ],
    duration: 'Instantaneous',
    higherLevel: [
      'When you cast this spell using a spell slot of 4th level or higher, the damage increases by 1d6 for each slot level above 3rd.',
    ],
    level: 3,
    material: 'A tiny ball of bat guano and sulfur',
    name: 'Fireball',
    range: '150 feet',
    ritual: false,
    school: { index: 'evocation', name: 'Evocation' },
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
  id: '979283ce-bda8-43f4-983e-91c588a987c9',
  level: '3rd',
  name: 'Fireball',
  school: 'evocation',
  slug: 'fireball',
};
