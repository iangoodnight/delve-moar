import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { renderRouted } from '@/testing/render-routed';

import { CampaignsEmptyState } from '../campaigns-empty-state';

describe('CampaignsEmptyState', () => {
  it('renders the heading and opens the create dialog from its call to action', async () => {
    const user = userEvent.setup();
    renderRouted(<CampaignsEmptyState />);

    expect(
      screen.getByRole('heading', { name: 'No campaigns yet' }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: /create your first campaign/iu }),
    );
    expect(
      await screen.findByRole('dialog', { name: 'New campaign' }),
    ).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = renderRouted(<CampaignsEmptyState />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
