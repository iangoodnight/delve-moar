import preview from '#.storybook/preview';

import { Markdown } from './markdown';

const meta = preview.meta({
  component: Markdown,
  title: 'Components/Markdown',
});

const SAMPLE = [
  'This paragraph has **bold** text, _italic_ text, inline `code`, and a',
  '[link to the SRD](https://example.com/srd).',
  '',
  'An unordered list:',
  '',
  '- First item',
  '- Second item',
  '- Third item',
  '',
  'An ordered list:',
  '',
  '1. Step one',
  '2. Step two',
  '',
  '> A blockquote, for flavor text and quotations.',
].join('\n');

const TABLE = [
  'Tables use pipe syntax. A table wider than its column scrolls sideways.',
  '',
  '##### Animated Object Statistics',
  '',
  '| Size | HP | AC | Attack | Str | Dex |',
  '|---|---|---|---|---|---|',
  '| Tiny | 20 | 18 | +8 to hit, 1d4 + 4 damage | 4 | 18 |',
  '| Small | 25 | 16 | +6 to hit, 1d8 + 2 damage | 6 | 14 |',
  '| Medium | 40 | 13 | +5 to hit, 2d6 + 1 damage | 10 | 12 |',
  '| Large | 50 | 10 | +6 to hit, 2d10 + 2 damage | 14 | 10 |',
  '| Huge | 80 | 10 | +8 to hit, 2d12 + 4 damage | 18 | 6 |',
].join('\n');

const HEADINGS = [
  'Every heading renders one level under the section heading: the shallowest',
  'is an h3 and anything deeper an h4, whatever the source level.',
  '',
  '#### Avatar of Death',
  '',
  '*Medium Undead, Neutral evil*',
  '',
  '##### Traits',
  '',
  '**_Incorporeal Movement._** The avatar can move through other creatures.',
  '',
  '##### Actions',
  '',
  '**_Multiattack._** The avatar makes two Reaping Scythe attacks.',
].join('\n');

const DEGRADES = [
  '~~Strikethrough~~, bare URLs like www.example.com, task lists, and',
  'footnotes are outside the supported subset, so they render as plain text:',
  '',
  '- [ ] a task',
].join('\n');

export const Overview = meta.story({
  args: { children: SAMPLE },
  // the link stands out by color alone (#669)
  parameters: { a11y: { test: 'todo' } },
});

export const Table = meta.story({
  args: { children: TABLE },
});

export const Headings = meta.story({
  args: { children: HEADINGS },
});

export const UnsupportedDegradesToText = meta.story({
  args: { children: DEGRADES },
});
