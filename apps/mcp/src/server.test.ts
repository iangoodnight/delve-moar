import { describe, expect, it } from 'vitest';

import { createServer } from './server.js';

describe('createServer', () => {
  it('builds a server with the tools registered without throwing', () => {
    expect(createServer()).toBeDefined();
  });
});
