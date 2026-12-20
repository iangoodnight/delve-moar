import { expect, userEvent, within } from 'storybook/test';

import preview from '#.storybook/preview';

import { AccountDangerZone } from './account-danger-zone';
import { resetAuthStory, withAuthProviders } from './auth-story-helpers';

const meta = preview.meta({
  beforeEach: [
    resetAuthStory,
    () => {
      document.cookie = 'dm_csrf=demo';
      return () => {
        document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
      };
    },
  ],
  component: AccountDangerZone,
  decorators: [withAuthProviders],
  title: 'Features/Auth/AccountDangerZone',
});

export const Default = meta.story();

export const ConfirmingDeletion = meta.story({
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Delete account' }),
    );
    // The dialog portals to document.body, outside the story canvas.
    const dialog = within(
      await within(document.body).findByRole('alertdialog'),
    );
    await expect(dialog.getByLabelText('Current password')).toBeInTheDocument();
  },
});
