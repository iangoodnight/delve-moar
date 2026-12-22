import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';

import {
  MEMBER_CAMPAIGN,
  OWNED_CAMPAIGN,
} from '../../__tests__/campaign-fixtures';
import type { Campaign } from '../../api';
import { CampaignOverview } from '../campaign-overview';

const mock = new MockAdapter(apiClient);

function renderOverview(campaign: Campaign, viewerHandle?: string) {
  return renderRouted(
    <CampaignOverview
      campaign={{ body: campaign, etag: '"v1"' }}
      viewerHandle={viewerHandle}
    />,
    { destinations: { '/account/campaigns': <p>Campaigns page</p> } },
  );
}

afterEach(() => {
  mock.reset();
});

describe('CampaignOverview', () => {
  it('heads the page with the name and gives the owner edit and delete', () => {
    renderOverview(OWNED_CAMPAIGN);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Curse of Strahd' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(
      screen.getByText('You run this campaign. 0 players, 1 book.'),
    ).toBeInTheDocument();
  });

  it('shows a player who runs the campaign, without owner controls', () => {
    renderOverview(MEMBER_CAMPAIGN);

    expect(
      screen.getByText('Run by theo. 4 players, 2 books.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /edit/iu }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /delete/iu }),
    ).not.toBeInTheDocument();
  });

  it('lets a player leave once they confirm, back to the list', async () => {
    const user = userEvent.setup();
    mock
      .onDelete(`/v1/campaigns/${MEMBER_CAMPAIGN.id}/members/mara`)
      .reply(HttpStatus.NO_CONTENT);
    renderOverview(MEMBER_CAMPAIGN, 'mara');

    await user.click(screen.getByRole('button', { name: 'Leave' }));
    await expect(screen.findByRole('alertdialog')).resolves.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Leave campaign' }));

    await expect(
      screen.findByText('Campaigns page'),
    ).resolves.toBeInTheDocument();
    expect(mock.history.delete).toHaveLength(1);
  });

  it('keeps a player in when they cancel leaving', async () => {
    const user = userEvent.setup();
    renderOverview(MEMBER_CAMPAIGN, 'mara');

    await user.click(screen.getByRole('button', { name: 'Leave' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(mock.history.delete).toHaveLength(0);
  });

  it('gives the DM no way to leave their own campaign', () => {
    renderOverview(OWNED_CAMPAIGN, 'mara');

    expect(
      screen.queryByRole('button', { name: 'Leave' }),
    ).not.toBeInTheDocument();
  });

  it('renders the description when there is one', () => {
    renderOverview(OWNED_CAMPAIGN);

    expect(screen.getByText('Gothic horror in Barovia.')).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = renderOverview(OWNED_CAMPAIGN);
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
