import '@radix-ui/themes/styles.css';
import '../src/styles/index.css';
import '../src/styles/fonts.local.css';

import { Flex, Theme, ThemePanel } from '@radix-ui/themes';
import addonA11y from '@storybook/addon-a11y';
import addonDocs from '@storybook/addon-docs';
import { definePreview } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router-dom';

import { AppToaster } from '@/components/ui/toaster';

import { mswAddon } from './msw';
import { sessionAddon } from './session';
import { StoryProviders } from './story-providers';

export default definePreview({
  addons: [addonDocs(), addonA11y(), sessionAddon, mswAddon],
  decorators: [
    (Story, context) => {
      // Stories that depend on the URL (e.g. a ?token= param) set
      // `parameters.router.initialEntries`; everything else starts at "/".
      const params = context.parameters as {
        router?: { initialEntries?: string[] };
      };
      const initialEntries = params.router?.initialEntries ?? ['/'];
      // In a story canvas, stretch the Theme to fill the iframe so its
      // appearance (incl. dark mode via the ThemePanel) covers the whole
      // surface rather than just the centered content. Skipped in docs, where
      // each block must stay its natural height.
      const isStory = context.viewMode !== 'docs';
      return (
        <MemoryRouter initialEntries={initialEntries}>
          <StoryProviders>
            <Theme
              accentColor="indigo"
              radius="medium"
              style={
                isStory ? { minHeight: '100vh', width: '100%' } : undefined
              }
            >
              {/* not in the story tests, where it would be most of the markup a
                  failed query prints */}
              {import.meta.env.MODE !== 'test' && (
                <ThemePanel defaultOpen={false} />
              )}
              {isStory ? (
                <Flex align="center" direction="column" p="5">
                  <Story />
                </Flex>
              ) : (
                <Story />
              )}
              {/* one toaster, in the canvas: a docs page renders many stories */}
              {isStory && <AppToaster />}
            </Theme>
          </StoryProviders>
        </MemoryRouter>
      );
    },
  ],
  parameters: {
    // a violation fails the story's test. a story with a known one lowers its
    // test to the setting that only warns, and names its issue
    a11y: { test: 'error' },
    controls: {
      matchers: {
        color: /(?:background|color)$/iu,
        date: /date$/iu,
      },
    },
    // Fill the canvas so the Theme (and its dark/light appearance) covers the
    // whole surface; the decorator handles centering and padding.
    layout: 'fullscreen',
  },
});
