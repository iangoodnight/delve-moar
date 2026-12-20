import '@radix-ui/themes/styles.css';
import '../src/styles/index.css';
import '../src/styles/fonts.local.css';

import { Flex, Theme, ThemePanel } from '@radix-ui/themes';
import addonA11y from '@storybook/addon-a11y';
import addonDocs from '@storybook/addon-docs';
import { definePreview } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router-dom';

import { AppToaster } from '@/components/ui/toaster';
import { notify } from '@/lib/notifications';

import { mswAddon } from './msw';
import { StoryProviders } from './story-providers';

// every story starts signed out with no toasts. the session cookie can sit at
// this page's path or at the root (the dev server's, or the local app's on
// the same host), so both go. a story signs in by setting the cookie in its
// own beforeEach, which runs after this one
function resetSession() {
  const expired = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  document.cookie = expired;
  document.cookie = `${expired}; path=/`;
  notify.dismiss();
}

export default definePreview({
  addons: [addonDocs(), addonA11y(), mswAddon],
  beforeEach: () => {
    resetSession();
    return resetSession;
  },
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
              <ThemePanel defaultOpen={false} />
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
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    // Fill the canvas so the Theme (and its dark/light appearance) covers the
    // whole surface; the decorator handles centering and padding.
    layout: 'fullscreen',
  },
});
