import { BookOpenIcon, PlusIcon } from '@phosphor-icons/react';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { Button } from '@/components/ui/button';
import { Box } from '@/components/ui/layout';

import { EmptyState } from './empty-state';

const meta = {
  component: EmptyState,
  args: {
    description:
      'Books are your own collections of monsters, spells, and items. ' +
      'Create your first one to start curating.',
    icon: BookOpenIcon,
    title: 'No books yet',
  },
  decorators: [
    (Story) => (
      <Box style={{ maxWidth: 640, width: '100%' }}>
        <Story />
      </Box>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'The card a list shows when it has nothing in it yet. Features ' +
          'pass the icon, copy, and the call to action.',
      },
    },
  },
  title: 'Design System/EmptyState',
} satisfies Meta<typeof EmptyState>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    action: (
      <Button size="3">
        <PlusIcon aria-hidden="true" weight="bold" />
        Create your first book
      </Button>
    ),
  },
};

export const WithoutAction: Story = {};
