import { expect, userEvent, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { DEMO_USER } from '@/testing/fixtures/auth';

import { AccountDangerZone } from './account-danger-zone';

const meta = preview.meta({
  component: AccountDangerZone,
  parameters: { auth: { user: DEMO_USER } },
  title: 'Features/Auth/AccountDangerZone',
});

export const Default = meta.story({
  // the red button's contrast (#667)
  parameters: { a11y: { test: 'todo' } },
});

export const ConfirmingDeletion = meta.story({
  // the red buttons' contrast (#667)
  parameters: { a11y: { test: 'todo' } },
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
