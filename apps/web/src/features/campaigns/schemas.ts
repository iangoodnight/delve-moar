import { z } from 'zod';

import { usernameSchema } from '@/lib/auth';

// Mirror the server's rules (apps/api/app/schemas/campaigns.py) for fast
// client feedback. The server stays the source of truth.
export const CAMPAIGN_NAME_MAX_LENGTH = 255;
export const CAMPAIGN_DESCRIPTION_MAX_LENGTH = 2_000;

export const campaignFormSchema = z.object({
  description: z
    .string()
    .trim()
    .max(
      CAMPAIGN_DESCRIPTION_MAX_LENGTH,
      `Use at most ${String(CAMPAIGN_DESCRIPTION_MAX_LENGTH)} characters.`,
    ),
  name: z
    .string()
    .trim()
    .min(1, 'Enter a name.')
    .max(
      CAMPAIGN_NAME_MAX_LENGTH,
      `Use at most ${String(CAMPAIGN_NAME_MAX_LENGTH)} characters.`,
    ),
});
export type CampaignFormValues = Readonly<z.infer<typeof campaignFormSchema>>;

export const invitePlayerSchema = z.object({
  // forgive how people write a handle: " @Sable " is sable
  handle: z
    .string()
    .trim()
    .overwrite((value) => value.replace(/^@/u, ''))
    .toLowerCase()
    .min(1, "Enter your player's username.")
    .pipe(usernameSchema),
});
export type InvitePlayerValues = Readonly<z.infer<typeof invitePlayerSchema>>;
