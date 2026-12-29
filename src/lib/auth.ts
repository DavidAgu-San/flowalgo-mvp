import { createNeonAuth } from '@neon/auth/next/server';

const baseUrl = process.env.NEON_AUTH_BASE_URL;
const secret = process.env.NEON_AUTH_COOKIE_SECRET;

/** Null until Neon is connected (see docs/database.md). The app then works without sign-in. */
export const auth = baseUrl && secret ? createNeonAuth({ baseUrl, cookies: { secret } }) : null;

/** The signed-in student's ID, or null. */
export async function currentUserId(): Promise<string | null> {
  if (!auth) return null;
  const { data } = await auth.getSession();
  return data?.user?.id ?? null;
}
