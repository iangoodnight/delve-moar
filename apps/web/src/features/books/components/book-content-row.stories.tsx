import type { Meta, StoryObj } from '@storybook/react-vite';

import { Column } from '@/components/ui/layout';

import { BookContentRow } from './book-content-row';

function noop() {
  /* no-op */
}

const meta: Meta<typeof BookContentRow> = {
  args: { onRemove: noop },
  component: BookContentRow,
  decorators: [
    (Story) => (
      <Column gap="2" style={{ maxWidth: 480 }}>
        <Story />
      </Column>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'A single in-book content item: the name links to the content ' +
          'detail, with the two secondary sortable fields as badges and a ' +
          'remove-from-book action. Used in the book-detail tabs.',
      },
    },
  },
  title: 'Features/Books/BookContentRow',
};

export default meta;

type Story = StoryObj<typeof BookContentRow>;

export const Monster: Story = {
  args: {
    badges: [{ label: 'Dragon' }, { label: 'CR 17' }],
    href: '/monsters/adult-red-dragon',
    name: 'Adult Red Dragon',
  },
};

export const Spell: Story = {
  args: {
    badges: [{ label: 'Evocation' }, { label: '3rd Level' }],
    href: '/spells/fireball',
    name: 'Fireball',
  },
};

export const Item: Story = {
  args: {
    badges: [
      { label: 'Wondrous Items' },
      { color: 'green', label: 'Uncommon' },
    ],
    href: '/items/bag-of-holding',
    name: 'Bag of Holding',
  },
};
