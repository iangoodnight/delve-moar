import { z } from 'zod';

import preview from '#.storybook/preview';
import { Button } from '@/components/ui/button';
import { Form, FormTextField, TextField } from '@/components/ui/form';
import { Column } from '@/components/ui/layout';

const meta = preview.meta({
  args: {
    label: 'Email',
    placeholder: 'you@example.com',
  },
  component: TextField,
  decorators: [
    // A fixed-width column so the (inline-flex) fields grow to fill it via
    // align-items: stretch, rather than collapsing to their help-text width.
    // The preview's centered layout keeps the column centered.
    (Story) => (
      <Column gap="2" width="360px">
        <Story />
      </Column>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'Form field built on FieldWrapper: a stateful label (arrow-right on ' +
          'focus, prohibit + red on error) over a control, with a reserved ' +
          'message row that swaps between help text and the validation error ' +
          'without shifting layout. Focus a field to see the label turn ' +
          'accent-11 and the arrow slide in.',
      },
    },
  },
  title: 'Design System/Forms/Field',
});

export const Default = meta.story();

export const WithHelpText = meta.story({
  args: { helpText: 'We will only use this to send account emails.' },
});

export const WithError = meta.story({
  args: { error: 'Enter a valid email address.' },
});

// Error wins the message row even when help text is also provided.
export const ErrorWithHelpText = meta.story({
  args: {
    error: 'Enter a valid email address.',
    helpText: 'We will only use this to send account emails.',
  },
});

export const Disabled = meta.story({
  args: {
    defaultValue: 'mara@example.com',
    disabled: true,
    helpText: 'Email changes happen in account settings.',
  },
});

export const States = meta.story({
  render: (args) => (
    <>
      <TextField
        {...args}
        error={undefined}
        helpText={undefined}
        label="Default"
      />
      <TextField
        {...args}
        error={undefined}
        helpText="Help text reserves the message row."
        label="With help text"
      />
      <TextField
        {...args}
        error="This is what an error looks like."
        label="With error"
      />
    </>
  ),
});

const MIN_USERNAME_LENGTH = 3;

const accountSchema = z.object({
  email: z.email('Enter a valid email address.'),
  username: z.string().min(MIN_USERNAME_LENGTH, 'At least 3 characters.'),
});

// Live form: submit empty to see validation drive the field states.
export const InForm = meta.story({
  render: () => (
    <Form onSubmit={() => undefined} schema={accountSchema}>
      {() => (
        <Column gap="2">
          <FormTextField
            helpText="Lowercase letters, numbers, hyphen, and underscore."
            label="Username"
            name="username"
          />
          <FormTextField
            label="Email"
            name="email"
            placeholder="you@example.com"
          />
          <Button type="submit">Create account</Button>
        </Column>
      )}
    </Form>
  ),
});
