import type { Parameters } from '@storybook/react-vite';
import type { AnyHandler } from 'msw';

import type { User } from '@/lib/auth';

// the parameters our addons read, which the stories set
export interface StoryParameters {
  // parameters.auth signs a story in as its user; without it a story is
  // signed out
  readonly auth?: { readonly user?: User };
  // a story's handlers: an array, or named groups so a story can swap one
  // group and keep the rest of its meta's
  readonly msw?: {
    readonly handlers?: AnyHandler[] | Record<string, AnyHandler[]>;
  };
  // a story that depends on the URL (a ?token= param) sets where it starts
  readonly router?: { readonly initialEntries?: string[] };
}

// storybook types parameters as a record of any, which takes this shape as it
// is: the stories set the ones named here
export function storyParameters(
  parameters: Readonly<Parameters>,
): StoryParameters {
  return parameters;
}
