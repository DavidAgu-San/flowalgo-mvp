import Anthropic from '@anthropic-ai/sdk';

// Reads ANTHROPIC_API_KEY from .env.local automatically.
export const anthropic = new Anthropic();

export const MODEL = process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5';

/** Turns an SDK error into a JSON error response. Rethrows anything that isn't from the SDK. */
export function claudeErrorResponse(error: unknown): Response {
  if (error instanceof Anthropic.AuthenticationError) {
    return Response.json({ error: 'Invalid ANTHROPIC_API_KEY. Check .env.local.' }, { status: 500 });
  }
  if (error instanceof Anthropic.RateLimitError) {
    return Response.json({ error: 'Rate limited. Wait a moment and try again.' }, { status: 429 });
  }
  if (error instanceof Anthropic.APIError) {
    return Response.json({ error: `Claude API error ${error.status}: ${error.message}` }, { status: 502 });
  }
  throw error;
}
