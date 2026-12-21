import { useState } from 'react';

import preview from '#.storybook/preview';
import { Box } from '@/components/ui/layout';

import { SearchField } from './search-field';

const meta = preview.meta({
  component: SearchField,
  decorators: [
    (Story) => (
      <Box maxWidth="24rem" width="100%">
        <Story />
      </Box>
    ),
  ],
  parameters: { layout: 'fullscreen' },
  title: 'Design System/SearchField',
});

// uncontrolled: type to see the clear button appear on hover/focus
export const Default = meta.story({
  args: { 'aria-label': 'Search spells', placeholder: 'Search spells...' },
});

// controlled, pre-filled so the clear affordance shows on hover/focus
export const Controlled = meta.story({
  render: () => {
    const [value, setValue] = useState('fireball');
    return (
      <SearchField
        aria-label="Search spells"
        onChange={setValue}
        placeholder="Search spells..."
        value={value}
      />
    );
  },
});

// press "/" (while not focused in another input) to jump into the field
export const SlashToFocus = meta.story({
  args: {
    'aria-label': 'Search',
    focusOnSlash: true,
    placeholder: 'Press / to focus',
  },
});
