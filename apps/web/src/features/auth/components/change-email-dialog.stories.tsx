import { expect, userEvent, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { Button } from '@/components/ui/button';

import { resetAuthStory, withAuthProviders } from './auth-story-helpers';
import { ChangeEmailDialog } from './change-email-dialog';

const meta = preview.meta({
  beforeEach: resetAuthStory,
  component: ChangeEmailDialog,
  decorators: [withAuthProviders],
  title: 'Features/Auth/ChangeEmailDialog',
});

export const Default = meta.story({
  render: () => (
    <ChangeEmailDialog>
      <Button>Change email</Button>
    </ChangeEmailDialog>
  ),
});

export const Open = meta.story({
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Change email' }));
    // The dialog portals to document.body, outside the story canvas.
    const dialog = within(await within(document.body).findByRole('dialog'));
    await expect(dialog.getByLabelText('New email')).toBeInTheDocument();
  },
  render: () => (
    <ChangeEmailDialog>
      <Button>Change email</Button>
    </ChangeEmailDialog>
  ),
});
