'use client';

import { createAuthClient } from '@neon/auth/next';

export type Account = { id: string; name: string; email: string };
type AccountState = { account: Account | null; pending: boolean };

/** False until the database is connected (see docs/database.md). */
export const SAVING_ENABLED = process.env.SAVING_ENABLED === 'true';

const authClient = SAVING_ENABLED ? createAuthClient() : null;

function useSignedInAccount(): AccountState {
  const { data, isPending } = authClient!.useSession();
  return { account: data?.user ?? null, pending: isPending };
}

const NO_ACCOUNT: AccountState = { account: null, pending: false };

/** The signed-in student. SAVING_ENABLED never changes while the app runs, so the hook order is stable. */
export const useAccount = SAVING_ENABLED ? useSignedInAccount : () => NO_ACCOUNT;

/** Leaves the page for Google, which sends the student back to the home page. */
export async function signInWithGoogle(): Promise<void> {
  const { error } = await authClient!.signIn.social({ provider: 'google', callbackURL: window.location.origin });
  if (error) throw new Error('Google sign-in is unavailable right now. Try again later.');
}

export async function signOut(): Promise<void> {
  await authClient!.signOut();
  // A fresh page, so the next person on a shared computer sees none of this student's work.
  window.location.reload();
}
