import { HttpStatus } from '@goodnight-dev/http';
import { screen } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderWithProvider } from '@/testing/setup';

import { VerifyEmailPanel } from '../verify-email-panel';

const mock = new MockAdapter(apiClient);

function renderVerifyEmailPanel(
  initialEntry = '/verify-email?token=verify-token',
) {
  return renderWithProvider(
    <MemoryRouter initialEntries={[initialEntry]}>
      <VerifyEmailPanel />
    </MemoryRouter>,
  );
}

describe('VerifyEmailPanel', () => {
  afterEach(() => {
    mock.reset();
  });

  it('shows an invalid-link message and makes no request without a token', () => {
    renderVerifyEmailPanel('/verify-email');
    expect(
      screen.getByText(/this verification link is invalid/iu),
    ).toBeInTheDocument();
    expect(mock.history.post).toHaveLength(0);
  });

  it('verifies the token on mount and confirms success', async () => {
    mock.onPost('/v1/auth/verify-email').reply(HttpStatus.NO_CONTENT);
    renderVerifyEmailPanel();

    await expect(
      screen.findByText('Your email is verified.'),
    ).resolves.toBeInTheDocument();
    expect(JSON.parse(mock.history.post[0]?.data as string)).toStrictEqual({
      token: 'verify-token',
    });
  });

  it('reaches success under StrictMode and fires a single request', async () => {
    mock.onPost('/v1/auth/verify-email').reply(HttpStatus.NO_CONTENT);
    renderWithProvider(
      <StrictMode>
        <MemoryRouter initialEntries={['/verify-email?token=verify-token']}>
          <VerifyEmailPanel />
        </MemoryRouter>
      </StrictMode>,
    );

    await expect(
      screen.findByText('Your email is verified.'),
    ).resolves.toBeInTheDocument();
    // The ref guard keeps StrictMode's double effect to one (single-use) token
    // submission, and the panel still settles out of "verifying".
    expect(mock.history.post).toHaveLength(1);
  });

  it('shows an error when the token is invalid', async () => {
    mock.onPost('/v1/auth/verify-email').reply(HttpStatus.BAD_REQUEST, {
      developerMessage: 'Token is invalid.',
      errorCode: 'INVALID_TOKEN',
      moreInfo: '',
      status: HttpStatus.BAD_REQUEST,
      userMessage: 'This link is invalid or has expired.',
    });
    renderVerifyEmailPanel();

    await expect(
      screen.findByText(/this verification link is invalid or has expired/iu),
    ).resolves.toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    mock.onPost('/v1/auth/verify-email').reply(HttpStatus.NO_CONTENT);
    const { container } = renderVerifyEmailPanel();
    await screen.findByText('Your email is verified.');
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
