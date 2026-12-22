import { HttpStatus } from '@goodnight-dev/http';

import preview from '#.storybook/preview';
import { ApiError } from '@/lib/api-client';

import { LoadError } from './load-error';

const meta = preview.meta({
  args: {
    error: new Error('Network Error'),
    failed: 'Could not load item.',
    notFound: 'Item not found.',
  },
  component: LoadError,
  parameters: {
    docs: {
      description: {
        component:
          'What a detail page shows when its record fails to load: an ' +
          'amber note when the record is not there, and a red one with ' +
          'the reason for anything else.',
      },
    },
  },
  title: 'Design System/LoadError',
});

export const Failed = meta.story();

export const NotFound = meta.story({
  args: {
    error: new ApiError({
      developerMessage: 'dev',
      envelope: null,
      errorCode: 'RESOURCE_NOT_FOUND',
      moreInfo: '',
      status: HttpStatus.NOT_FOUND,
      userMessage: 'Not found.',
    }),
  },
  // the amber callout's contrast (#700)
  parameters: { a11y: { test: 'todo' } },
});
