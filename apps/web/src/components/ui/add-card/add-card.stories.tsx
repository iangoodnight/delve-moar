import preview from '#.storybook/preview';
import { Card } from '@/components/ui/card';
import { Grid } from '@/components/ui/layout';
import { Text } from '@/components/ui/typography';

import { AddCard } from './add-card';

const meta = preview.meta({
  args: { label: 'New book' },
  component: AddCard,
  parameters: {
    docs: {
      description: {
        component:
          'The dashed tile that closes out a card grid (My Books, Campaigns). ' +
          'It spreads its props and ref onto a button, so it can be a dialog ' +
          'trigger.',
      },
    },
  },
  title: 'Design System/Cards/AddCard',
});

export const Default = meta.story();

export const InAGrid = meta.story({
  render: (args) => (
    <Grid columns="2" gap="4" style={{ maxWidth: 640 }}>
      <Card size="3">
        <Text>An existing card</Text>
      </Card>
      <AddCard {...args} />
    </Grid>
  ),
});
