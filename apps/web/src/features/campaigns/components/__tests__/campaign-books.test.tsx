import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';

import {
  CAMPAIGN_ID,
  errorBody,
  page,
  STRAHD_BOOK,
  VAMPIRE_BOOK,
} from '../../__tests__/campaign-fixtures';
import type { CampaignBook } from '../../api';
import { CampaignBooks } from '../campaign-books';

const BOOKS_URL = `/v1/campaigns/${CAMPAIGN_ID}/books`;

const mock = new MockAdapter(apiClient);

function renderAsOwner(ownedBooks: readonly CampaignBook[] | undefined) {
  return renderRouted(
    <CampaignBooks campaignId={CAMPAIGN_ID} manage={{ ownedBooks }} />,
  );
}

function renderAsPlayer() {
  return renderRouted(<CampaignBooks campaignId={CAMPAIGN_ID} />);
}

afterEach(() => {
  mock.reset();
});

describe('CampaignBooks (player)', () => {
  it('links each shared book to its page, without the menu', async () => {
    mock.onGet(BOOKS_URL).reply(HttpStatus.OK, page([STRAHD_BOOK]));
    renderAsPlayer();

    await expect(
      screen.findByRole('link', { name: 'Curse of Strahd prep' }),
    ).resolves.toHaveAttribute('href', `/account/books/${STRAHD_BOOK.id}`);
    expect(
      screen.queryByRole('button', { name: /manage books/iu }),
    ).not.toBeInTheDocument();
  });

  it('says so when the DM has shared nothing yet', async () => {
    mock.onGet(BOOKS_URL).reply(HttpStatus.OK, page([]));
    renderAsPlayer();

    await expect(
      screen.findByText("Your DM hasn't shared any books yet."),
    ).resolves.toBeInTheDocument();
  });

  it('shows an error state when the request fails', async () => {
    mock
      .onGet(BOOKS_URL)
      .reply(
        HttpStatus.INTERNAL_SERVER_ERROR,
        errorBody(HttpStatus.INTERNAL_SERVER_ERROR, 'INTERNAL'),
      );
    renderAsPlayer();

    await expect(
      screen.findByText(/could not load this campaign's books/iu),
    ).resolves.toBeInTheDocument();
  });
});

describe('CampaignBooks (owner)', () => {
  it("links each enabled book to the owner's book page", async () => {
    mock.onGet(BOOKS_URL).reply(HttpStatus.OK, page([STRAHD_BOOK]));
    renderAsOwner([STRAHD_BOOK, VAMPIRE_BOOK]);

    await expect(
      screen.findByRole('link', { name: 'Curse of Strahd prep' }),
    ).resolves.toHaveAttribute('href', `/account/books/${STRAHD_BOOK.id}`);
  });

  it('turns a book on from the menu, and the list follows', async () => {
    const user = userEvent.setup();
    // the reconcile after the toggle sees the server's new list
    mock
      .onGet(BOOKS_URL)
      .replyOnce(HttpStatus.OK, page([STRAHD_BOOK]))
      .onGet(BOOKS_URL)
      .reply(HttpStatus.OK, page([STRAHD_BOOK, VAMPIRE_BOOK]));
    mock.onPut(`${BOOKS_URL}/${VAMPIRE_BOOK.id}`).reply(HttpStatus.NO_CONTENT);
    renderAsOwner([STRAHD_BOOK, VAMPIRE_BOOK]);

    await user.click(
      await screen.findByRole('button', { name: /manage books/iu }),
    );
    await expect(
      screen.findByRole('menuitemcheckbox', {
        name: 'Curse of Strahd prep',
      }),
    ).resolves.toBeChecked();
    await user.click(
      screen.getByRole('menuitemcheckbox', {
        name: 'Vampire spawn and friends',
      }),
    );
    // the menu stays open for more toggles and hides the page behind it
    await user.keyboard('{Escape}');

    await expect(
      screen.findByRole('link', { name: 'Vampire spawn and friends' }),
    ).resolves.toBeInTheDocument();
    expect(mock.history.put).toHaveLength(1);
  });

  it('turns a book off from the menu', async () => {
    const user = userEvent.setup();
    mock.onGet(BOOKS_URL).reply(HttpStatus.OK, page([STRAHD_BOOK]));
    mock
      .onDelete(`${BOOKS_URL}/${STRAHD_BOOK.id}`)
      .reply(HttpStatus.NO_CONTENT);
    renderAsOwner([STRAHD_BOOK]);

    await user.click(
      await screen.findByRole('button', { name: /manage books/iu }),
    );
    await user.click(
      await screen.findByRole('menuitemcheckbox', {
        name: 'Curse of Strahd prep',
      }),
    );

    await waitFor(() => {
      expect(mock.history.delete).toHaveLength(1);
    });
  });

  it('points an owner with no books at My books', async () => {
    mock.onGet(BOOKS_URL).reply(HttpStatus.OK, page([]));
    renderAsOwner([]);

    await expect(
      screen.findByRole('link', { name: 'Create one in My books' }),
    ).resolves.toHaveAttribute('href', '/account/books');
  });

  it('nudges an owner with books toward the menu when none are on', async () => {
    mock.onGet(BOOKS_URL).reply(HttpStatus.OK, page([]));
    renderAsOwner([STRAHD_BOOK]);

    await expect(
      screen.findByText(/no books are turned on yet/iu),
    ).resolves.toBeInTheDocument();
  });

  it('shows a loading entry while the owner books load', async () => {
    const user = userEvent.setup();
    mock.onGet(BOOKS_URL).reply(HttpStatus.OK, page([]));
    renderAsOwner(undefined);

    await user.click(
      await screen.findByRole('button', { name: /manage books/iu }),
    );
    await expect(
      screen.findByRole('menuitem', { name: 'Loading...' }),
    ).resolves.toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    mock
      .onGet(BOOKS_URL)
      .reply(HttpStatus.OK, page([STRAHD_BOOK, VAMPIRE_BOOK]));
    const { container } = renderAsOwner([STRAHD_BOOK, VAMPIRE_BOOK]);

    await screen.findByRole('link', { name: 'Curse of Strahd prep' });
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
