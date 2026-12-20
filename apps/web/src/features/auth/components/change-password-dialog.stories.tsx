import { expect, userEvent, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { Button } from '@/components/ui/button';

import { resetAuthStory, withAuthProviders } from './auth-story-helpers';
import { ChangePasswordDialog } from './change-password-dialog';

const meta = preview.meta({
  beforeEach: resetAuthStory,
  component: ChangePasswordDialog,
  decorators: [withAuthProviders],
  title: 'Features/Auth/ChangePasswordDialog',
});

export const Default = meta.story({
  render: () => (
    <ChangePasswordDialog>
      <Button>Change password</Button>
    </ChangePasswordDialog>
  ),
});

export const Open = meta.story({
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Change password' }),
    );
    // The dialog portals to document.body, outside the story canvas.
    const dialog = within(await within(document.body).findByRole('dialog'));
    await expect(dialog.getByLabelText('Current password')).toBeInTheDocument();
  },
  render: () => (
    <ChangePasswordDialog>
      <Button>Change password</Button>
    </ChangePasswordDialog>
  ),
});
