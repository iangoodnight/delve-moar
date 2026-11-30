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
            edition: '2024',
            content: {
              ...longswordItem.content,
              mastery: { index: 'sap', name: 'Sap' },
            },
          }}
        />
      </Theme>,
    );

    expect(screen.getByText(/^Mastery:?$/)).toBeInTheDocument();
    expect(screen.getByText('Sap')).toBeInTheDocument();
    expect(screen.getByText('2024')).toBeInTheDocument();
  });

  it('leaves mastery out for 2014 weapons', () => {
    render(
      <Theme>
        <ItemDetailBlock item={longswordItem} />
      </Theme>,
    );
    expect(screen.queryByText(/^Mastery:?$/)).not.toBeInTheDocument();
  });
});
