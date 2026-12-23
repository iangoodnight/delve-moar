import { z } from 'zod';

import { usernameSchema } from '@/lib/auth';

// Mirror the server's password rules (apps/api/app/schemas/auth.py) for fast
// client feedback. The server stays the source of truth.
export const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 128;

const newPassword = z
  .string()
  .min(
    PASSWORD_MIN_LENGTH,
    `Use at least ${String(PASSWORD_MIN_LENGTH)} characters.`,
  )
  .max(
    PASSWORD_MAX_LENGTH,
    `Use at most ${String(PASSWORD_MAX_LENGTH)} characters.`,
  );

function isPasswordConfirmed(data: {
  readonly confirmPassword: string;
  readonly password: string;
}): boolean {
  return data.password === data.confirmPassword;
}

// Not `as const`: zod's refine wants a mutable `path` array.
const PASSWORD_MISMATCH = {
  error: 'Passwords do not match.',
  path: ['confirmPassword'],
};

export const loginSchema = z.object({
  identifier: z.string().min(1, 'Enter your username or email.'),
  password: z.string().min(1, 'Enter your password.'),
});
export type LoginValues = Readonly<z.infer<typeof loginSchema>>;

export const signupSchema = z
  .object({
    confirmPassword: z.string(),
    email: z.email('Enter a valid email address.'),
    password: newPassword,
    username: usernameSchema,
  })
  .refine(isPasswordConfirmed, PASSWORD_MISMATCH);
export type SignupValues = Readonly<z.infer<typeof signupSchema>>;

export const forgotPasswordSchema = z.object({
  identifier: z.string().min(1, 'Enter your username or email.'),
});
export type ForgotPasswordValues = Readonly<
  z.infer<typeof forgotPasswordSchema>
>;

export const resetPasswordSchema = z
  .object({
    confirmPassword: z.string(),
    password: newPassword,
  })
  .refine(isPasswordConfirmed, PASSWORD_MISMATCH);
export type ResetPasswordValues = Readonly<z.infer<typeof resetPasswordSchema>>;

// Changing the password re-authenticates with the current one (present-only;
// the server verifies it), then applies the new password with the shared rules.
export const changePasswordSchema = z
  .object({
    confirmNewPassword: z.string(),
    currentPassword: z.string().min(1, 'Enter your current password.'),
    newPassword,
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    error: 'Passwords do not match.',
    path: ['confirmNewPassword'],
  });
export type ChangePasswordValues = Readonly<
  z.infer<typeof changePasswordSchema>
>;

// Changing the email re-authenticates with the current password (present-only).
export const changeEmailSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newEmail: z.email('Enter a valid email address.'),
});
export type ChangeEmailValues = Readonly<z.infer<typeof changeEmailSchema>>;

// Deleting the account re-authenticates with the current password. It only
// needs to be present; the server verifies it (no length rules here, since
// older passwords may predate the current minimum).
export const accountDeletionSchema = z.object({
  password: z.string().min(1, 'Enter your password.'),
});
export type DeleteAccountValues = Readonly<
  z.infer<typeof accountDeletionSchema>
>;
