import { z } from 'zod';

// Mirror the server's rules (apps/api/app/schemas/auth.py) for fast client
// feedback. The server stays the source of truth; it also enforces a reserved
// username denylist we deliberately do not replicate here.
const USERNAME_MIN_LENGTH = 3;
const USERNAME_MAX_LENGTH = 30;
const USERNAME_PATTERN = /^[-0-9_a-z]+$/u;

// shared by signup and anything that names a user by their handle
export const usernameSchema = z
  .string()
  .min(
    USERNAME_MIN_LENGTH,
    `Use at least ${String(USERNAME_MIN_LENGTH)} characters.`,
  )
  .max(
    USERNAME_MAX_LENGTH,
    `Use at most ${String(USERNAME_MAX_LENGTH)} characters.`,
  )
  .regex(
    USERNAME_PATTERN,
    'Use lowercase letters, numbers, hyphen, and underscore only.',
  );
