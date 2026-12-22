import { HttpStatus } from '@goodnight-dev/http';
import { Theme } from '@radix-ui/themes';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { adultRedDragonMonster } from '@/features/monsters/__tests__/adult-red-dragon-fixture';
import { apiClient } from '@/lib/api-client';
import { AuthProvider } from '@/lib/auth';

import MonsterDetail from '../monster-detail';

const API_RESPONSE = {
  challengeRating: adultRedDragonMonster.challengeRating,
  content: adultRedDragonMonster.content,
  contentSource: adultRedDragonMonster.contentSource,
  id: adultRedDragonMonster.id,
  monsterType: adultRedDragonMonster.monsterType,
  name: adultRedDragonMonster.name,
  slug: adultRedDragonMonster.slug,
};

const mock = new MockAdapter(apiClient);

afterEach(() => {
  mock.reset();
});

function makeWrapper(entry = `/monsters/${adultRedDragonMonster.slug}`) {
  // Fresh QueryClient per render so cache state from one test never leaks
  // into another. retry: false so error states surface on the first failure.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <HelmetProvider>
            <Theme>
              <MemoryRouter initialEntries={[entry]}>
                <Routes>
                  <Route element={children} path="/monsters/:slug" />
                </Routes>
              </MemoryRouter>
            </Theme>
          </HelmetProvider>
        </AuthProvider>
      </QueryClientProvider>
    );
  }
  return Wrapper;
}

function renderDetail(entry?: string) {
  const Wrapper = makeWrapper(entry);
  return render(
    <Wrapper>
      <MonsterDetail />
    </Wrapper>,
  );
}

describe('MonsterDetail route', () => {
  it('fetches the monster by slug and renders the stat block', async () => {
    mock
      .onGet(`/v1/monsters/${adultRedDragonMonster.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();

    await expect(
      screen.findByRole('heading', {
        level: 1,
        name: /adult red dragon/iu,
      }),
    ).resolves.toBeInTheDocument();
    expect(screen.getByText(/Huge dragon, chaotic evil/u)).toBeInTheDocument();
  });

  it('renders the attribution footer when data resolves', async () => {
    mock
      .onGet(`/v1/monsters/${adultRedDragonMonster.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();

    await expect(
      screen.findByRole('link', { name: 'CC BY 4.0' }),
    ).resolves.toBeInTheDocument();
  });

  it('renders a back link to the monsters list', async () => {
    mock
      .onGet(`/v1/monsters/${adultRedDragonMonster.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();
    await screen.findByRole('heading', { level: 1 });

    expect(
      screen.getByRole('link', { name: /back to monsters/iu }),
    ).toHaveAttribute('href', '/monsters?edition=2014');
  });

  it('has no accessibility violations once the stat block renders', async () => {
    mock
      .onGet(`/v1/monsters/${adultRedDragonMonster.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    const { container } = renderDetail();
    await screen.findByRole('heading', { level: 1 });

    await expect(axe(container)).resolves.toHaveNoViolations();
  });

  it('renders the loading skeleton (aria-busy) on first load', () => {
    // Resolve never — keeps the query in pending state long enough to assert
    // the skeleton container is visible.
    mock
      .onGet(`/v1/monsters/${adultRedDragonMonster.slug}`)
      .reply(async () => await new Promise(() => undefined));

    const { container } = renderDetail();

    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  it('renders "Monster not found." on 404', async () => {
    mock
      .onGet(`/v1/monsters/${adultRedDragonMonster.slug}`)
      .reply(HttpStatus.NOT_FOUND, {
        developerMessage: `Monster not found: ${adultRedDragonMonster.slug}`,
        errorCode: 'monster_not_found',
        moreInfo: '',
        status: HttpStatus.NOT_FOUND,
        userMessage: 'That monster could not be found.',
      });

    renderDetail();

    await expect(
      screen.findByText(/monster not found/iu),
    ).resolves.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 1, name: /adult red dragon/iu }),
    ).not.toBeInTheDocument();
  });

  it('renders a generic error callout on non-404 failures', async () => {
    mock
      .onGet(`/v1/monsters/${adultRedDragonMonster.slug}`)
      .reply(HttpStatus.INTERNAL_SERVER_ERROR, {
        developerMessage: 'Database is down',
        errorCode: 'internal_error',
        moreInfo: '',
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        userMessage: 'Something went wrong on our end.',
      });

    renderDetail();

    await expect(
      screen.findByText(/could not load monster/iu),
    ).resolves.toBeInTheDocument();
  });
});

describe('MonsterDetail route — edition', () => {
  it('loads the edition the URL names and links back to that list', async () => {
    mock
      .onGet(`/v1/monsters/${adultRedDragonMonster.slug}`)
      .reply(HttpStatus.OK, { ...API_RESPONSE, edition: '2024' });

    renderDetail(`/monsters/${adultRedDragonMonster.slug}?edition=2024`);
    await screen.findByRole('heading', { level: 1 });

    expect(mock.history.get[0]?.params).toMatchObject({ edition: '2024' });
    expect(
      screen.getByRole('link', { name: /back to monsters/iu }),
    ).toHaveAttribute('href', '/monsters?edition=2024');
  });

  it('treats a bare detail url as the default edition', async () => {
    mock
      .onGet(`/v1/monsters/${adultRedDragonMonster.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();
    await screen.findByRole('heading', { level: 1 });

    expect(mock.history.get[0]?.params).toMatchObject({ edition: '2014' });
  });
});
