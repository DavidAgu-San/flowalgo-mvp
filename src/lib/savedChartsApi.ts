import { currentUserId } from '@/lib/auth';

/** Runs a handler for the signed-in student. Database errors go to the log, not the visitor. */
export async function forUser(handle: (userId: string) => Promise<Response>): Promise<Response> {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: 'Sign in to use saved flowcharts.' }, { status: 401 });
  try {
    return await handle(userId);
  } catch (error) {
    // Only the message: the query's values contain the student's notes.
    console.error(`[flowcharts] ${error instanceof Error ? error.message : 'unknown error'}`);
    return Response.json({ error: 'Saved flowcharts are unavailable right now. Try again later.' }, { status: 503 });
  }
}
