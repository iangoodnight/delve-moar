import { describe, expect, it } from 'vitest';

import {
  DEFAULT_EDITION,
  getEditionOption,
  parseEdition,
  withDetailEdition,
  withListEdition,
} from '../editions';

describe('parseEdition', () => {
  it('accepts the editions the API serves', () => {
    expect(parseEdition('2014')).toBe('2014');
    expect(parseEdition('2024')).toBe('2024');
  });

  it('rejects anything else', () => {
    const numericEdition = 2_024;
    expect(parseEdition('2030')).toBeUndefined();
    expect(parseEdition(null)).toBeUndefined();
    expect(parseEdition(numericEdition)).toBeUndefined();
  });
});

describe('getEditionOption', () => {
  it('describes an edition and has nothing for homebrew', () => {
    expect(getEditionOption('2024')?.description).toBe('2024 rules (SRD 5.2)');
    expect(getEditionOption(null)).toBeUndefined();
  });
});

describe('withDetailEdition', () => {
  it('leaves default-edition detail links bare', () => {
    expect(withDetailEdition('/monsters/goblin', DEFAULT_EDITION)).toBe(
      '/monsters/goblin',
    );
    expect(withDetailEdition('/monsters/goblin', null)).toBe(
      '/monsters/goblin',
    );
  });

  it('names any other edition, after an existing query', () => {
    expect(withDetailEdition('/monsters/goblin-warrior', '2024')).toBe(
      '/monsters/goblin-warrior?edition=2024',
    );
    expect(withDetailEdition('/monsters/aboleth?fromBook=b1', '2024')).toBe(
      '/monsters/aboleth?fromBook=b1&edition=2024',
    );
  });
});

describe('withListEdition', () => {
  it('always names the edition, since bare lists follow the viewer', () => {
    expect(withListEdition('/monsters', '2014')).toBe('/monsters?edition=2014');
  });
});
