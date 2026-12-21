import type { User } from '@/lib/auth';

// the signed-in reader the stories show
export const DEMO_USER: User = {
  createdAt: '2026-01-01T00:00:00Z',
  email: 'mara@example.com',
  emailVerified: true,
  id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  preferences: { preferredEdition: null },
  username: 'mara',
};
