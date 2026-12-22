import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StatusCallout } from '../status-callout';

describe('StatusCallout', () => {
  it('reads out its text as a status', () => {
    render(<StatusCallout>Your email is verified.</StatusCallout>);

    expect(screen.getByRole('status')).toHaveTextContent(
      'Your email is verified.',
    );
  });
});
