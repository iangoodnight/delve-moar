import { Theme } from '@radix-ui/themes';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import type { MonsterSummary } from '@/features/monsters/api';
import { createTestQueryClient } from '@/testing/setup';

import { MonsterCard } from '../monster-card';

const ADULT_RED_DRAGON: MonsterSummary = {
  id: 'c334f14c-dd9e-409a-b05a-aee853f6f6a5',
  slug: 'adult-red-dragon',
  name: 'Adult Red Dragon',
  edition: '2014',
  monsterType: 'dragon',
  challengeRating: '17',
};

const UNTYPED: MonsterSummary = {
  id: 'fec25bca-53fa-48d1-9259-972717c84052',
  slug: 'something-strange',
  name: 'Something Strange',
  edition: '2014',
  monsterType: null,
  challengeRating: '5',
};

function renderCard(monster: MonsterSummary) {
  const queryClient = createTestQueryClient();
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <Theme>
          <MemoryRouter>
            <MonsterCard monster={monster} />
          </MemoryRouter>
        </Theme>
      </QueryClientProvider>,
    ),
  };
}

describe('MonsterCard', () => {
  it('renders the monster name', () => {
    renderCard(ADULT_RED_DRAGON);
    expect(screen.getByText('Adult Red Dragon')).toBeInTheDocument();
  });

  it('renders the monster type', () => {
    renderCard(ADULT_RED_DRAGON);
    expect(screen.getByText('dragon')).toBeInTheDocument();
  });

  it('renders the challenge rating prefixed with CR', () => {
    renderCard(ADULT_RED_DRAGON);
    expect(screen.getByText('CR 17')).toBeInTheDocument();
  });

  it('falls back to "Unknown" when monsterType is null', () => {
    renderCard(UNTYPED);
    expect(screen.getByText('Unknown')).toBeInTheDocument();
  });

  it('links to the monster detail page using the slug', () => {
    renderCard(ADULT_RED_DRAGON);
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/monsters/adult-red-dragon',
    );
  });

  it('exposes the slug via data-monster for keyboard navigation hand-off', () => {
    renderCard(ADULT_RED_DRAGON);
    expect(screen.getByRole('link')).toHaveAttribute(
      'data-monster',
      'adult-red-dragon',
    );
  });

  it('has no accessibility violations', async () => {
    const { container } = renderCard(ADULT_RED_DRAGON);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('warms the monster detail cache on pointer enter', async () => {
    const { queryClient } = renderCard(ADULT_RED_DRAGON);
    const prefetchSpy = vi
      .spyOn(queryClient, 'prefetchQuery')
      .mockResolvedValue(undefined);

    fireEvent.mouseEnter(screen.getByRole('link'));

    await waitFor(() => {
      expect(prefetchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          queryKey: ['monsters', 'detail', 'adult-red-dragon', '2014'],
        }),
      );
    });
  });
});

describe('MonsterCard — edition', () => {
  const GOBLIN_WARRIOR: MonsterSummary = {
    id: '3f1b7c0e-6d1a-4c55-9b55-2f7a3c7e9a01',
    slug: 'goblin-warrior',
    name: 'Goblin Warrior',
    edition: '2024',
    monsterType: 'fey',
    challengeRating: '1/4',
  };

  it('badges the edition', () => {
    renderCard(GOBLIN_WARRIOR);
    expect(screen.getByText('2024')).toBeInTheDocument();
  });

  it('links to the 2024 entry, not the default one', () => {
    renderCard(GOBLIN_WARRIOR);
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/monsters/goblin-warrior?edition=2024',
    );
  });

  it('keeps default-edition links bare', () => {
    renderCard(ADULT_RED_DRAGON);
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/monsters/adult-red-dragon',
    );
  });
});
