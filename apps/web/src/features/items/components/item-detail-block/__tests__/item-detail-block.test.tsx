import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { longswordItem } from '@/features/items/__tests__/longsword-fixture';

import { ItemDetailBlock } from '../item-detail-block';

describe('ItemDetailBlock — 2024 content', () => {
  it('shows a weapon mastery and badges the edition', () => {
    render(
      <Theme>
        <ItemDetailBlock
          item={{
            ...longswordItem,
            content: {
              ...longswordItem.content,
              mastery: { index: 'sap', name: 'Sap' },
            },
            edition: '2024',
          }}
        />
      </Theme>,
    );

    expect(screen.getByText(/^Mastery:?$/u)).toBeInTheDocument();
    expect(screen.getByText('Sap')).toBeInTheDocument();
    expect(screen.getByText('2024')).toBeInTheDocument();
  });

  it('leaves mastery out for 2014 weapons', () => {
    render(
      <Theme>
        <ItemDetailBlock item={longswordItem} />
      </Theme>,
    );
    expect(screen.queryByText(/^Mastery:?$/u)).not.toBeInTheDocument();
  });
});
