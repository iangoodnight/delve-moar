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

import { longswordItem } from '@/features/items/__tests__/longsword-fixture';
import { apiClient } from '@/lib/api-client';
import { AuthProvider } from '@/lib/auth';

import ItemDetail from '../item-detail';

const API_RESPONSE = {
  content: longswordItem.content,
  contentSource: longswordItem.contentSource,
  id: longswordItem.id,
  itemCategory: longswordItem.itemCategory,
  name: longswordItem.name,
  rarity: longswordItem.rarity,
  slug: longswordItem.slug,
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
              <MemoryRouter initialEntries={[`/items/${longswordItem.slug}`]}>
                <Routes>
                  <Route element={children} path="/items/:slug" />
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
      <ItemDetail />
    </Wrapper>,
  );
}

describe('ItemDetail route', () => {
  it('fetches the item by slug and renders the detail block', async () => {
    mock
      .onGet(`/v1/items/${longswordItem.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();

    await expect(
      screen.findByRole('heading', { level: 1, name: /longsword/iu }),
    ).resolves.toBeInTheDocument();
  });

  it('renders the core stat fields for a weapon', async () => {
    mock
      .onGet(`/v1/items/${longswordItem.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();
    await screen.findByRole('heading', { level: 1 });

    expect(screen.getByText('15 gp')).toBeInTheDocument();
    expect(screen.getByText('3 lb.')).toBeInTheDocument();
    expect(screen.getByText('1d8 slashing')).toBeInTheDocument();
  });

  it('renders the attribution footer when data resolves', async () => {
    mock
      .onGet(`/v1/items/${longswordItem.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();

    await expect(
      screen.findByRole('link', { name: 'CC BY 4.0' }),
    ).resolves.toBeInTheDocument();
  });

  it('renders a back link to the items list', async () => {
    mock
      .onGet(`/v1/items/${longswordItem.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    renderDetail();
    await screen.findByRole('heading', { level: 1 });

    expect(
      screen.getByRole('link', { name: /back to items/iu }),
    ).toHaveAttribute('href', '/items?edition=2014');
  });

  it('renders the loading skeleton (aria-busy) on first load', () => {
    mock
      .onGet(`/v1/items/${longswordItem.slug}`)
      .reply(async () => await new Promise(() => undefined));

    const { container } = renderDetail();

    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  it('renders "Item not found." on 404', async () => {
    mock.onGet(`/v1/items/${longswordItem.slug}`).reply(HttpStatus.NOT_FOUND, {
      developerMessage: `Item not found: ${longswordItem.slug}`,
      errorCode: 'item_not_found',
      moreInfo: '',
      status: HttpStatus.NOT_FOUND,
      userMessage: 'That item could not be found.',
    });

    renderDetail();

    await expect(
      screen.findByText(/item not found/iu),
    ).resolves.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 1, name: /longsword/iu }),
    ).not.toBeInTheDocument();
  });

  it('renders a generic error callout on non-404 failures', async () => {
    mock
      .onGet(`/v1/items/${longswordItem.slug}`)
      .reply(HttpStatus.INTERNAL_SERVER_ERROR, {
        developerMessage: 'Database is down',
        errorCode: 'internal_error',
        moreInfo: '',
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        userMessage: 'Something went wrong on our end.',
      });

    renderDetail();

    await expect(
      screen.findByText(/could not load item/iu),
    ).resolves.toBeInTheDocument();
  });

  it('has no accessibility violations once the detail block renders', async () => {
    mock
      .onGet(`/v1/items/${longswordItem.slug}`)
      .reply(HttpStatus.OK, API_RESPONSE);

    const { container } = renderDetail();
    await screen.findByRole('heading', { level: 1 });

    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
