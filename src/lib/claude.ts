import Anthropic from '@anthropic-ai/sdk';

// Reads ANTHROPIC_API_KEY from .env.local automatically.
export const anthropic = new Anthropic();

export const MODEL = process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5';

/**
 * Turns an SDK error into a JSON error response. Rethrows anything that isn't from the SDK.
 * The details go to the server log only, since they can describe the account behind the site.
 */
export function claudeErrorResponse(error: unknown): Response {
  if (!(error instanceof Anthropic.APIError)) throw error;

  console.error(`[claude] ${error.status ?? 'no status'}: ${error.message}`);
  if (error instanceof Anthropic.RateLimitError) {
    return Response.json({ error: 'FlowAlgo is busy. Wait a moment and try again.' }, { status: 429 });
  }
  return Response.json({ error: 'FlowAlgo could not process this right now. Try again later.' }, { status: 502 });
}
