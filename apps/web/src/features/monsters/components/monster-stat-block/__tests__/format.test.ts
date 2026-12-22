import { describe, expect, it } from 'vitest';

import {
  formatArmorClass,
  formatModifier,
  formatProficiency,
  formatProficiencyList,
  formatReferenceList,
  formatSenses,
  formatSignedNumber,
  formatSpeed,
  formatXp,
  partitionProficiencies,
} from '../format';

describe('formatModifier', () => {
  it.each([
    { modifier: '+0', score: 10 },
    { modifier: '+0', score: 11 },
    { modifier: '+3', score: 16 },
    { modifier: '+8', score: 27 },
    { modifier: '-1', score: 8 },
    { modifier: '-5', score: 1 },
  ])(
    'gives a score of $score $modifier, per the 5e formula floor((score - 10) / 2)',
    ({ modifier, score }) => {
      expect(formatModifier(score)).toBe(modifier);
    },
  );
});

describe('formatSignedNumber', () => {
  it.each([
    { text: '+0', value: 0 },
    { text: '+6', value: 6 },
    { text: '-2', value: -2 },
  ])(
    'renders $value as $text, zero and positives with a leading +',
    ({ text, value }) => {
      expect(formatSignedNumber(value)).toBe(text);
    },
  );
});

describe('formatXp', () => {
  it.each([
    { text: '0', xp: 0 },
    { text: '450', xp: 450 },
    { text: '18,000', xp: 18_000 },
    { text: '155,000', xp: 155_000 },
  ])(
    'renders $xp as $text, thousands grouped with commas (en-US)',
    ({ text, xp }) => {
      expect(formatXp(xp)).toBe(text);
    },
  );
});

describe('formatArmorClass', () => {
  it('formats a single entry with type', () => {
    expect(formatArmorClass([{ type: 'natural', value: 19 }])).toBe(
      '19 (natural)',
    );
  });

  it('omits the parenthetical if no type or condition', () => {
    expect(formatArmorClass([{ type: '', value: 12 }])).toBe('12');
  });

  it('joins multiple entries with a comma', () => {
    expect(
      formatArmorClass([
        { type: 'natural', value: 17 },
        { type: 'armor', value: 19 },
      ]),
    ).toBe('17 (natural), 19 (armor)');
  });

  it('phrases a condition entry as "while <condition>"', () => {
    expect(
      formatArmorClass([
        { type: 'natural', value: 14 },
        {
          condition: { index: 'prone', name: 'Prone' },
          type: 'condition',
          value: 11,
        },
      ]),
    ).toBe('14 (natural), 11 (while prone)');
  });
});

describe('formatSpeed', () => {
  it('renders walk without prefix and other modes with a prefix', () => {
    expect(
      formatSpeed({ climb: '40 ft.', fly: '80 ft.', walk: '40 ft.' }),
    ).toBe('40 ft., climb 40 ft., fly 80 ft.');
  });

  it('appends (hover) when hover is true', () => {
    expect(formatSpeed({ fly: '50 ft.', hover: true, walk: '0 ft.' })).toBe(
      '0 ft., fly 50 ft. (hover)',
    );
  });

  it('falls back to "0 ft." when no modes are set', () => {
    expect(formatSpeed({})).toBe('0 ft.');
  });
});

describe('formatSenses', () => {
  it('lists distance senses then passive perception, comma-separated', () => {
    expect(
      formatSenses({
        blindsight: '60 ft.',
        darkvision: '120 ft.',
        passivePerception: 23,
      }),
    ).toBe('Blindsight 60 ft., Darkvision 120 ft., Passive Perception 23');
  });

  it('always includes passive perception even with no other senses', () => {
    expect(formatSenses({ passivePerception: 10 })).toBe(
      'Passive Perception 10',
    );
  });
});

describe('formatReferenceList', () => {
  it('joins reference names with commas', () => {
    expect(
      formatReferenceList([
        { index: 'charmed', name: 'Charmed' },
        { index: 'frightened', name: 'Frightened' },
      ]),
    ).toBe('Charmed, Frightened');
  });
});

describe('partitionProficiencies', () => {
  it('routes saves and skills by index prefix and ignores others', () => {
    const profs = [
      {
        proficiency: { index: 'saving-throw-dex', name: 'Saving Throw: DEX' },
        value: 6,
      },
      {
        proficiency: { index: 'skill-perception', name: 'Skill: Perception' },
        value: 13,
      },
      {
        proficiency: { index: 'weapon-longsword', name: 'Weapon: Longsword' },
        value: 0,
      },
    ];
    const { saves, skills } = partitionProficiencies(profs);
    expect(saves).toHaveLength(1);
    expect(skills).toHaveLength(1);
    expect(saves[0]?.proficiency.index).toBe('saving-throw-dex');
    expect(skills[0]?.proficiency.index).toBe('skill-perception');
  });
});

describe('formatProficiency / formatProficiencyList', () => {
  it('strips the prefix and signs the value', () => {
    expect(
      formatProficiency({
        proficiency: { index: 'saving-throw-dex', name: 'Saving Throw: DEX' },
        value: 6,
      }),
    ).toBe('DEX +6');
  });

  it('joins a list with commas', () => {
    expect(
      formatProficiencyList([
        {
          proficiency: { index: 'saving-throw-dex', name: 'Saving Throw: DEX' },
          value: 6,
        },
        {
          proficiency: {
            index: 'saving-throw-con',
            name: 'Saving Throw: CON',
          },
          value: 13,
        },
      ]),
    ).toBe('DEX +6, CON +13');
  });
});
