import preview from '#.storybook/preview';
import { Box } from '@/components/ui/layout';

import { withQueryClient } from './book-story-helpers';
import { BooksEmptyState } from './books-empty-state';

const meta = preview.meta({
  component: BooksEmptyState,
  decorators: [
    withQueryClient,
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
          'Shown on My Books when the signed-in user owns no books. The CTA ' +
          'opens the same create dialog as the header button.',
      },
    },
  },
  title: 'Features/Books/BooksEmptyState',
});

export const Default = meta.story();
