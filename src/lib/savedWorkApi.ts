import { z } from 'zod';
import { currentUserId } from '@/lib/auth';

/** Runs a handler for the signed-in student. Database errors go to the log, not the visitor. */
export async function forUser(handle: (userId: string) => Promise<Response>): Promise<Response> {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: 'Sign in to use saved work.' }, { status: 401 });
  try {
    return await handle(userId);
  } catch (error) {
    // Only the message: the query's values contain the student's notes.
    console.error(`[saved work] ${error instanceof Error ? error.message : 'unknown error'}`);
    return Response.json({ error: 'Saved work is unavailable right now. Try again later.' }, { status: 503 });
  }
}

export type SaveResult = 'saved' | 'too-many' | 'full' | 'conflict';

/** What to answer when something couldn't be saved. `things` is e.g. "flowcharts". */
export function refusal(result: Exclude<SaveResult, 'saved'>, things: string, max: number): Response {
  const [status, error] = {
    'too-many': [409, `You have ${max} saved ${things}, the most allowed. Delete one, then try again.`] as const,
    full: [507, `FlowAlgo's storage is full, so new ${things} can't be saved. Your saved ones are safe.`] as const,
    conflict: [409, 'This could not be saved.'] as const,
  }[result];
  return Response.json({ error }, { status });
}

/** The ID from the address, or null if it can't be one. Postgres would throw on it. */
export async function idFrom(params: Promise<{ id: string }>): Promise<string | null> {
  return z.uuid().safeParse((await params).id).data ?? null;
}
