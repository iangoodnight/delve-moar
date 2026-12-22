import * as z from 'zod';

function createEnvironment() {
  const EnvironmentSchema = z.object({
    // empty/unset disables analytics (dev, CI, opted-out self-hosters); when
    // set it is the Plausible data-domain. ANALYTICS_SRC points at the script
    // (cloud default; self-hosters override to their own instance).
    ANALYTICS_DOMAIN: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().optional(),
    ),
    ANALYTICS_SRC: z.url().default('https://plausible.io/js/script.js'),
    API_URL: z.url(),
    FONT_SOURCE: z.enum(['local', 'google']).default('local'),
    // empty/unset disables error tracking (dev, CI); a set DSN must be a URL
    SENTRY_DSN: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.url().optional(),
    ),
    TITLE: z.string().default('DelveMoar'),
  });

  const environmentVariables = Object.entries(import.meta.env).reduce<
    Record<string, string>
  >((accumulator, current) => {
    const [key, value] = current as [string, string];
    if (key.startsWith('VITE_APP_')) {
      accumulator[key.replace('VITE_APP_', '')] = value;
    }
    return accumulator;
  }, {});

  const parsedEnvironment = EnvironmentSchema.safeParse(environmentVariables);
  if (!parsedEnvironment.success) {
    throw new Error(
      `Invalid env provided.\n${z.prettifyError(parsedEnvironment.error)}`,
    );
  }

  return parsedEnvironment.data;
}

export const environment = createEnvironment();
