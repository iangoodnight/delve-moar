import { afterEach, describe, expect, it, vi } from 'vitest';

describe('createEnvironment', () => {
  // environment.ts calls createEnvironment() at module level, so each test must:
  //   - stub import.meta.env via vi.stubEnv before importing
  //   - do a fresh dynamic import (module cache cleared by vi.resetModules)
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('returns parsed env when VITE_APP_API_URL is a valid URL', async () => {
    vi.stubEnv('VITE_APP_API_URL', 'http://localhost:8000');
    const { environment } = await import('./environment');
    expect(environment.API_URL).toBe('http://localhost:8000');
  });

  it('throws when VITE_APP_API_URL is not a valid URL', async () => {
    vi.stubEnv('VITE_APP_API_URL', 'not-a-url');
    await expect(import('./environment')).rejects.toThrow(
      'Invalid env provided',
    );
  });

  it('throws when VITE_APP_API_URL is empty', async () => {
    vi.stubEnv('VITE_APP_API_URL', '');
    await expect(import('./environment')).rejects.toThrow(
      'Invalid env provided',
    );
  });

  it('error message includes the field name from prettifyError', async () => {
    vi.stubEnv('VITE_APP_API_URL', 'bad');
    await expect(import('./environment')).rejects.toThrow(/API_URL/u);
  });

  it('fONT_SOURCE defaults to "local" when not set', async () => {
    vi.stubEnv('VITE_APP_API_URL', 'http://localhost:8000');
    const { environment } = await import('./environment');
    expect(environment.FONT_SOURCE).toBe('local');
  });

  it('fONT_SOURCE accepts "local" explicitly', async () => {
    vi.stubEnv('VITE_APP_API_URL', 'http://localhost:8000');
    vi.stubEnv('VITE_APP_FONT_SOURCE', 'local');
    const { environment } = await import('./environment');
    expect(environment.FONT_SOURCE).toBe('local');
  });

  it('fONT_SOURCE accepts "google" explicitly', async () => {
    vi.stubEnv('VITE_APP_API_URL', 'http://localhost:8000');
    vi.stubEnv('VITE_APP_FONT_SOURCE', 'google');
    const { environment } = await import('./environment');
    expect(environment.FONT_SOURCE).toBe('google');
  });

  it('fONT_SOURCE rejects invalid values', async () => {
    vi.stubEnv('VITE_APP_API_URL', 'http://localhost:8000');
    vi.stubEnv('VITE_APP_FONT_SOURCE', 'bunny-cdn');
    await expect(import('./environment')).rejects.toThrow(/FONT_SOURCE/u);
  });

  it('tITLE defaults to "DelveMoar" when not set', async () => {
    vi.stubEnv('VITE_APP_API_URL', 'http://localhost:8000');
    const { environment } = await import('./environment');
    expect(environment.TITLE).toBe('DelveMoar');
  });

  it('tITLE accepts custom value', async () => {
    vi.stubEnv('VITE_APP_API_URL', 'http://localhost:8000');
    vi.stubEnv('VITE_APP_TITLE', 'My App');
    const { environment } = await import('./environment');
    expect(environment.TITLE).toBe('My App');
  });
});
