import { HttpStatus } from '@goodnight-dev/http';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api-client';

import { LoadError } from '../load-error';

function apiError(status: number): ApiError {
  return new ApiError({
    developerMessage: 'dev',
    envelope: null,
    errorCode: 'X',
    moreInfo: '',
    status,
    userMessage: 'The server said no.',
  });
}

describe('LoadError', () => {
  it('says the record is not there when the api answers 404', () => {
    render(
      <LoadError
        error={apiError(HttpStatus.NOT_FOUND)}
        failed="Could not load item."
        notFound="Item not found."
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Item not found.');
  });

  it('says the load failed, with the reason, for any other error', () => {
    render(
      <LoadError
        error={new Error('Network Error')}
        failed="Could not load item."
        notFound="Item not found."
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not load item. Network Error',
    );
  });
});
