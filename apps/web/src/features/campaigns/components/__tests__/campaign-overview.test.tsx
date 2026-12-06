import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { renderRouted } from '@/testing/render-routed';

import {
  MEMBER_CAMPAIGN,
  OWNED_CAMPAIGN,
} from '../../__tests__/campaign-fixtures';
import type { Campaign } from '../../api';
import { CampaignOverview } from '../campaign-overview';

function renderOverview(campaign: Campaign) {
  return renderRouted(
    <CampaignOverview campaign={{ body: campaign, etag: '"v1"' }} />,
  );
}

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
      screen.queryByRole('button', { name: /edit/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /delete/i }),
    ).not.toBeInTheDocument();
  });

  it('renders the description when there is one', () => {
    renderOverview(OWNED_CAMPAIGN);

    expect(screen.getByText('Gothic horror in Barovia.')).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = renderOverview(OWNED_CAMPAIGN);
    expect(await axe(container)).toHaveNoViolations();
  });
});
