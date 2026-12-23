import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { assert, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { FormTextField } from '@/components/ui/form';
import { renderWithProvider } from '@/testing/setup';

import { FormDialog } from '../form-dialog';

const schema = z.object({ name: z.string().min(1, 'Enter a name.') });

interface RenderOptions {
  readonly defaultValues?: { readonly name: string };
  readonly onOpenChange?: (isOpen: boolean) => void;
  readonly onSubmit?: (
    values: { name: string },
    methods: unknown,
    close: () => void,
  ) => void;
  readonly submitting?: boolean;
  readonly triggerTooltip?: string;
}

async function open(
  user: ReturnType<typeof userEvent.setup>,
): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: 'Open' }));
  return await screen.findByRole('dialog');
}

function renderDialog({
  defaultValues,
  onOpenChange,
  onSubmit = vi.fn<NonNullable<RenderOptions['onSubmit']>>(),
  submitting = false,
  triggerTooltip,
}: RenderOptions = {}) {
  return renderWithProvider(
    <FormDialog
      defaultValues={defaultValues}
      description="A short description."
      onOpenChange={onOpenChange}
      onSubmit={onSubmit}
      schema={schema}
      submitLabel="Save"
      submitting={submitting}
      title="Test dialog"
      trigger={<Button>Open</Button>}
      triggerTooltip={triggerTooltip}
    >
      {() => <FormTextField helpText="Your name." label="Name" name="name" />}
    </FormDialog>,
  );
}

describe('FormDialog', () => {
  it('renders the title and description when opened', async () => {
    const user = userEvent.setup();
    renderDialog();

    const dialog = within(await open(user));
    expect(dialog.getByText('Test dialog')).toBeInTheDocument();
    expect(dialog.getByText('A short description.')).toBeInTheDocument();
  });

  it('passes the parsed values and a close callback to onSubmit', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<NonNullable<RenderOptions['onSubmit']>>();
    renderDialog({ onSubmit });

    const dialog = within(await open(user));
    await user.type(dialog.getByLabelText('Name'), 'Ada');
    await user.click(dialog.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });
    const call = onSubmit.mock.calls[0];
    assert.isDefined(call);
    const [values, , close] = call;
    expect(values).toStrictEqual({ name: 'Ada' });
    expect(close).toBeTypeOf('function');
  });

  it('closes when onSubmit invokes close()', async () => {
    const user = userEvent.setup();
    renderDialog({
      onSubmit: (_values, _methods, close) => {
        close();
      },
    });

    const dialog = within(await open(user));
    await user.type(dialog.getByLabelText('Name'), 'Ada');
    await user.click(dialog.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('blocks submit and shows the validation error on invalid input', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<NonNullable<RenderOptions['onSubmit']>>();
    renderDialog({ onSubmit });

    const dialog = within(await open(user));
    await user.click(dialog.getByRole('button', { name: 'Save' }));

    await expect(
      screen.findByText('Enter a name.'),
    ).resolves.toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('dismisses via Cancel', async () => {
    const user = userEvent.setup();
    renderDialog();

    const dialog = within(await open(user));
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('disables the submit button while submitting', async () => {
    const user = userEvent.setup();
    renderDialog({ submitting: true });

    const dialog = within(await open(user));
    expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('seeds a fresh form from defaultValues on every open', async () => {
    const user = userEvent.setup();
    renderDialog({ defaultValues: { name: 'Ada' } });

    const first = within(await open(user));
    const field = first.getByLabelText('Name');
    expect(field).toHaveValue('Ada');
    await user.clear(field);
    await user.type(field, 'Grace');
    await user.click(first.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const second = within(await open(user));
    expect(second.getByLabelText('Name')).toHaveValue('Ada');
  });

  it('reports every open and close through onOpenChange', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn<(isOpen: boolean) => void>();
    renderDialog({
      onOpenChange,
      onSubmit: (_values, _methods, close) => {
        close();
      },
    });

    const dialog = within(await open(user));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    await user.type(dialog.getByLabelText('Name'), 'Ada');
    await user.click(dialog.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(onOpenChange).toHaveBeenLastCalledWith(false);
    });
    expect(onOpenChange.mock.calls).toStrictEqual([[true], [false]]);
  });

  it('opens from a tooltip-wrapped trigger', async () => {
    const user = userEvent.setup();
    renderDialog({ triggerTooltip: 'Add something' });

    await expect(open(user)).resolves.toBeInTheDocument();
  });

  it('has no accessibility violations when open', async () => {
    const user = userEvent.setup();
    const { baseElement } = renderDialog();
    await open(user);

    await expect(axe(baseElement)).resolves.toHaveNoViolations();
  });
});
