import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';

import { CAMPAIGN_ID } from '../../__tests__/campaign-fixtures';
import { DeleteCampaignDialog } from '../delete-campaign-dialog';

const mock = new MockAdapter(apiClient);

function renderDialog() {
  return renderRouted(
    <DeleteCampaignDialog
      campaignId={CAMPAIGN_ID}
      campaignName="Curse of Strahd"
    >
      <button type="button">Delete</button>
    </DeleteCampaignDialog>,
    { destinations: { '/account/campaigns': <p>Campaigns page</p> } },
  );
}

afterEach(() => {
  mock.reset();
});

describe('DeleteCampaignDialog', () => {
  it('deletes the campaign and returns to the list', async () => {
    const user = userEvent.setup();
    mock.onDelete(`/v1/campaigns/${CAMPAIGN_ID}`).reply(HttpStatus.NO_CONTENT);
    renderDialog();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await expect(screen.findByRole('alertdialog')).resolves.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete campaign' }));

    await expect(
      screen.findByText('Campaigns page'),
    ).resolves.toBeInTheDocument();
    expect(mock.history.delete).toHaveLength(1);
  });

  it('does not delete when cancelled', async () => {
    const user = userEvent.setup();
    mock.onDelete(`/v1/campaigns/${CAMPAIGN_ID}`).reply(HttpStatus.NO_CONTENT);
    renderDialog();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(mock.history.delete).toHaveLength(0);
  });

  it('has no accessibility violations when open', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog');
    await expect(axe(dialog)).resolves.toHaveNoViolations();
  });
});
