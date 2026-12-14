import { describe, expect, it } from 'vitest';

import { joinMarkdownBlocks } from '../join-markdown-blocks';

describe('joinMarkdownBlocks', () => {
  it('returns an empty string for no blocks', () => {
    expect(joinMarkdownBlocks([])).toBe('');
  });

  it('returns a single block unchanged', () => {
    expect(joinMarkdownBlocks(['Only one.'])).toBe('Only one.');
  });

  it('separates paragraphs with a blank line', () => {
    expect(joinMarkdownBlocks(['One.', 'Two.'])).toBe('One.\n\nTwo.');
  });

  it('keeps consecutive table rows on adjacent lines', () => {
    expect(
      joinMarkdownBlocks([
        'Roll on the table.',
        '| d4 | Effect |',
        '|---|---|',
        '| 1 | Fire |',
        '| 2 | Frost |',
        'The effect lasts 1 minute.',
      ]),
    ).toBe(
      'Roll on the table.\n\n| d4 | Effect |\n|---|---|\n| 1 | Fire |\n| 2 | Frost |\n\nThe effect lasts 1 minute.',
    );
  });

  it('keeps two tables apart when a paragraph sits between them', () => {
    expect(
      joinMarkdownBlocks(['| a |', '|---|', 'Between.', '| b |', '|---|']),
    ).toBe('| a |\n|---|\n\nBetween.\n\n| b |\n|---|');
  });
});
