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

import { fireballSpell } from '@/features/spells/__tests__/fireball-fixture';
import { apiClient } from '@/lib/api-client';
import { AuthProvider } from '@/lib/auth';

import SpellDetail from '../spell-detail';

const API_RESPONSE = {
  content: fireballSpell.content,
  contentSource: fireballSpell.contentSource,
  id: fireballSpell.id,
  level: fireballSpell.level,
  name: fireballSpell.name,
  school: fireballSpell.school,
  slug: fireballSpell.slug,
};

const mock = new MockAdapter(apiClient);

afterEach(() => {
  mock.reset();
});

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <HelmetProvider>
            <Theme>
              <MemoryRouter initialEntries={[`/spells/${fireballSpell.slug}`]}>
                <Routes>
                  <Route element={children} path="/spells/:slug" />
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

function renderDetail() {
  const Wrapper = makeWrapper();
  return render(
    <Wrapper>
      <SpellDetail />
    </Wrapper>,
  );
}

describe('SpellDetail route', () => {
  it('fetches the spell by slug and renders the detail block', async () => {
    mock
      .onGet(`/v1/spells/${fireballSpell.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();

    await expect(
      screen.findByRole('heading', { level: 1, name: /fireball/iu }),
    ).resolves.toBeInTheDocument();
  });

  it('renders all required stat fields', async () => {
    mock
      .onGet(`/v1/spells/${fireballSpell.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();
    await screen.findByRole('heading', { level: 1 });

    expect(screen.getByText('1 action')).toBeInTheDocument();
    expect(screen.getByText('150 feet')).toBeInTheDocument();
    expect(screen.getByText(/V, S, M/u)).toBeInTheDocument();
    expect(screen.getByText('Instantaneous')).toBeInTheDocument();
  });

  it('renders the description paragraphs', async () => {
    mock
      .onGet(`/v1/spells/${fireballSpell.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();
    await screen.findByRole('heading', { level: 1 });

    expect(screen.getByText(/A bright streak flashes/u)).toBeInTheDocument();
  });

  it('renders the At Higher Levels section', async () => {
    mock
      .onGet(`/v1/spells/${fireballSpell.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();
    await screen.findByRole('heading', { level: 1 });

    expect(
      screen.getByRole('heading', { name: /at higher levels/iu }),
    ).toBeInTheDocument();
  });

  it('renders the attribution footer when data resolves', async () => {
    mock
      .onGet(`/v1/spells/${fireballSpell.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();

    await expect(
      screen.findByRole('link', { name: 'CC BY 4.0' }),
    ).resolves.toBeInTheDocument();
  });

  it('renders a back link to the spells list', async () => {
    mock
      .onGet(`/v1/spells/${fireballSpell.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();
    await screen.findByRole('heading', { level: 1 });

    expect(
      screen.getByRole('link', { name: /back to spells/iu }),
    ).toHaveAttribute('href', '/spells?edition=2014');
  });

  it('renders the loading skeleton (aria-busy) on first load', () => {
    mock
      .onGet(`/v1/spells/${fireballSpell.slug}`)
      .reply(async () => await new Promise(() => undefined));

    const { container } = renderDetail();

    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  it('renders "Spell not found." on 404', async () => {
    mock.onGet(`/v1/spells/${fireballSpell.slug}`).reply(HttpStatus.NOT_FOUND, {
      developerMessage: `Spell not found: ${fireballSpell.slug}`,
      errorCode: 'spell_not_found',
      moreInfo: '',
      status: HttpStatus.NOT_FOUND,
      userMessage: 'That spell could not be found.',
    });

    renderDetail();

    await expect(
      screen.findByText(/spell not found/iu),
    ).resolves.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 1, name: /fireball/iu }),
    ).not.toBeInTheDocument();
  });

  it('renders a generic error callout on non-404 failures', async () => {
    mock
      .onGet(`/v1/spells/${fireballSpell.slug}`)
      .reply(HttpStatus.INTERNAL_SERVER_ERROR, {
        developerMessage: 'Database is down',
        errorCode: 'internal_error',
        moreInfo: '',
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        userMessage: 'Something went wrong on our end.',
      });

    renderDetail();

    await expect(
      screen.findByText(/could not load spell/iu),
    ).resolves.toBeInTheDocument();
  });

  it('has no accessibility violations once the detail block renders', async () => {
    mock
      .onGet(`/v1/spells/${fireballSpell.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    const { container } = renderDetail();
    await screen.findByRole('heading', { level: 1 });

    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
