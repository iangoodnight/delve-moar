import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { joinMarkdownBlocks } from '../join-markdown-blocks';
import { Markdown } from '../markdown';

// a header row over two body rows
const HEADER_AND_TWO_ROWS = 3;

function levels() {
  return screen.getAllByRole('heading').map((heading) => heading.tagName);
}

function renderMarkdown(source: string) {
  return render(
    <Theme>
      <Markdown>{source}</Markdown>
    </Theme>,
  );
}

describe('Markdown', () => {
  it('renders bold and italic emphasis', () => {
    renderMarkdown('Text with **bold** and _italic_ words.');
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByText('italic').tagName).toBe('EM');
  });

  it('renders inline code', () => {
    renderMarkdown('Press `Enter` to continue.');
    expect(screen.getByText('Enter').tagName).toBe('CODE');
  });

  it('renders ordered and unordered lists', () => {
    const { container } = renderMarkdown('- one\n- two\n\n1. first\n2. second');
    expect(
      [...container.querySelectorAll(':scope ul li')].map(
        (item) => item.textContent,
      ),
    ).toStrictEqual(['one', 'two']);
    expect(
      [...container.querySelectorAll(':scope ol li')].map(
        (item) => item.textContent,
      ),
    ).toStrictEqual(['first', 'second']);
  });

  it('renders links that open safely in a new tab', () => {
    renderMarkdown('See [the SRD](https://example.com/srd).');
    const link = screen.getByRole('link', { name: 'the SRD' });
    expect(link).toHaveAttribute('href', 'https://example.com/srd');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('strips dangerous link protocols', () => {
    renderMarkdown('[click me](javascript:alert(1))');
    const link = screen.getByText('click me').closest('a');
    expect(link?.getAttribute('href') ?? '').not.toContain('javascript:');
  });

  it('renders a markdown table with header and body cells', () => {
    renderMarkdown(
      '| Size | HP |\n| --- | --- |\n| Tiny | 20 |\n| Small | 25 |',
    );
    const table = screen.getByRole('table');
    const headers = within(table).getAllByRole('columnheader');
    expect(headers.map((header) => header.textContent)).toStrictEqual([
      'Size',
      'HP',
    ]);
    expect(within(table).getAllByRole('row')).toHaveLength(HEADER_AND_TWO_ROWS);
    expect(
      within(table).getByRole('cell', { name: 'Tiny' }),
    ).toBeInTheDocument();
  });

  it('keeps column alignment from the delimiter row', () => {
    renderMarkdown('| Roll | Effect |\n| :-: | --- |\n| 1 | Nothing |');
    expect(screen.getByRole('columnheader', { name: 'Roll' })).toHaveStyle({
      textAlign: 'center',
    });
    expect(screen.getByRole('cell', { name: '1' })).toHaveStyle({
      textAlign: 'center',
    });
  });

  it('renders a table from SRD blocks, one row per block', () => {
    renderMarkdown(
      joinMarkdownBlocks([
        'Roll a d4.',
        '| d4 | Effect |',
        '|---|---|',
        '| 1 | Fire |',
        '| 2 | Frost |',
        'The effect lasts 1 minute.',
      ]),
    );
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(
      HEADER_AND_TWO_ROWS,
    );
    expect(screen.getByText('Roll a d4.').tagName).toBe('P');
    expect(screen.getByText('The effect lasts 1 minute.').tagName).toBe('P');
  });

  it('leaves the rest of GFM as plain text', () => {
    const { container } = renderMarkdown(
      '~~struck~~ and www.example.com\n\n- [ ] a task\n\nA note.[^1]\n\n[^1]: The footnote.',
    );
    expect(container.querySelector('del')).toBeNull();
    expect(container.querySelector('sup')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(container).toHaveTextContent('~~struck~~ and www.example.com');
    expect(container).toHaveTextContent('[ ] a task');
    expect(container).toHaveTextContent('A note.[^1]');
  });

  it('does not render raw HTML elements', () => {
    const { container } = renderMarkdown(
      'Hello <script>alert(1)</script> <img alt="x" onerror="alert(1)" src="x"> world',
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  describe('headings', () => {
    it('renders a heading as an h3, one level under the section h2', () => {
      renderMarkdown('##### Animated Object Statistics');
      expect(
        screen.getByRole('heading', {
          level: 3,
          name: 'Animated Object Statistics',
        }),
      ).toBeInTheDocument();
    });

    it('keeps one level of nesting: the shallowest is h3, deeper is h4', () => {
      renderMarkdown('#### Avatar of Death\n\n##### Traits\n\n##### Actions');
      expect(levels()).toStrictEqual(['H3', 'H4', 'H4']);
    });

    it('collapses anything deeper than one level into h4', () => {
      renderMarkdown('# One\n\n### Three\n\n###### Six\n\n# One again');
      expect(levels()).toStrictEqual(['H3', 'H4', 'H4', 'H3']);
    });

    it('starts at h3 even when the first heading is the deeper one', () => {
      renderMarkdown('##### Deeper first\n\n#### Then shallower');
      expect(levels()).toStrictEqual(['H3', 'H3']);
    });
  });

  it('renders a blockquote', () => {
    const { container } = renderMarkdown('> A line of flavor text.');
    expect(container.querySelector('blockquote')).not.toBeNull();
    expect(container).toHaveTextContent('A line of flavor text.');
  });

  it('has no accessibility violations', async () => {
    const { container } = renderMarkdown(
      'Body with **bold**, a [link](https://example.com), and a list:\n\n- one\n- two',
    );
    await expect(axe(container)).resolves.toHaveNoViolations();
  });

  it('has no accessibility violations with headings and a table', async () => {
    const { container } = renderMarkdown(
      'Roll a d4.\n\n##### Effects\n\n| d4 | Effect |\n| --- | --- |\n| 1 | Fire |\n\n###### Notes\n\nNone.',
    );
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
