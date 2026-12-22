import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { renderRouted } from '@/testing/render-routed';

import {
  MEMBER_CAMPAIGN,
  OWNED_CAMPAIGN,
  toSummary,
} from '../../__tests__/campaign-fixtures';
import type { CampaignSummary } from '../../api';
import { CampaignCard } from '../campaign-card';

function renderCard(campaign: CampaignSummary = toSummary(OWNED_CAMPAIGN)) {
  return renderRouted(<CampaignCard campaign={campaign} />);
}

describe('CampaignCard', () => {
  it("links the name to the campaign's page", () => {
    renderCard();

    expect(
      screen.getByRole('link', { name: 'Curse of Strahd' }),
    ).toHaveAttribute('href', `/account/campaigns/${OWNED_CAMPAIGN.id}`);
  });

  it('badges a campaign you run as DM, with no "run by" line', () => {
    renderCard();

    expect(screen.getByText('DM')).toBeInTheDocument();
    expect(screen.queryByText(/run by/iu)).not.toBeInTheDocument();
  });

  it('badges a campaign you play in and names its DM', () => {
    renderCard(toSummary(MEMBER_CAMPAIGN));

    expect(screen.getByText('Player')).toBeInTheDocument();
    expect(screen.getByText('Run by theo')).toBeInTheDocument();
  });

  it('renders the description, and omits it when there is none', () => {
    const { unmount } = renderCard();
    expect(screen.getByText('Gothic horror in Barovia.')).toBeInTheDocument();
    unmount();

    renderCard(toSummary(MEMBER_CAMPAIGN));
    expect(
      screen.queryByText('Gothic horror in Barovia.'),
    ).not.toBeInTheDocument();
  });

  it('offers no edit or delete controls on the card', () => {
    renderCard();

    expect(
      screen.queryByRole('button', { name: /edit/iu }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /delete/iu }),
    ).not.toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = renderCard();
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
