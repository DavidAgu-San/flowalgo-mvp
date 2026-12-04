/**
 * Turns process notes (plus an optional reference PDF) into a Mermaid flowchart with Claude.
 * Moved here from the old Next.js route (src/app/api/generate/route.ts) so both Lambdas can use it.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { config, MAX_PDF_BYTES, MAX_PDF_PAGES } from './config';
import { getAnthropicApiKey } from './secrets';

// This prompt must stay byte-for-byte identical between requests so the
// cached prefix (system prompt + PDF) is reused.
const SYSTEM_PROMPT = `You are a senior business analyst.

Convert process notes into a valid Mermaid flowchart, plus a short plain-English overview of the process.
The user may also attach a reference document, such as a course syllabus.

Rules for the "mermaid" field:
1. Mermaid syntax only, starting with "flowchart TD".
2. Use decision diamonds, e.g. B{Approved?}, for questions and decisions.
3. Label decision branches, e.g. B -->|Yes| C and B -->|No| D.
   The notes are the primary source. Never invent a step, actor, or outcome.
   If the notes leave a branch's outcome unstated:
   a. If the attached document clearly states that outcome, draw it as a node and record it in "inferred".
   b. Otherwise, label it as unstated, e.g. B -->|No| X["Not specified in notes"].
   Use the document's terminology where it matches steps in the notes.
4. Use short alphanumeric node IDs (A, B, C...) and put text in brackets.
5. Wrap labels containing parentheses, quotes, or other special characters in double quotes, e.g. A["Submit form (online)"].
6. No markdown fences, comments, or styling directives.

Rules for the "summary" field:
- 2-4 sentences describing the process, its key decision points, and its possible outcomes.

Rules for the "inferred" field:
- One entry for every node whose content came from the attached document rather than the notes. Empty if there is no document or nothing was taken from it.
- "nodeId": the node's ID exactly as it appears in the chart.
- "page": the document page number the information is on.
- "quote": the supporting passage copied word for word from the document. Never paraphrase.
- "reason": one sentence naming the gap in the notes this node fills.`;

const FlowchartSchema = z.object({
  mermaid: z.string(),
  summary: z.string(),
  inferred: z.array(
    z.object({
      nodeId: z.string(),
      page: z.number(),
      quote: z.string(),
      reason: z.string(),
    }),
  ),
});

export type Flowchart = z.infer<typeof FlowchartSchema>;

// Dashed amber nodes mark steps filled in from the document. Added in code
// (not by the model) so the chart and the sources panel always agree.
const INFERRED_STYLE = 'classDef inferred fill:#fff8db,stroke:#b8860b,stroke-width:2px,stroke-dasharray:5 3';

/**
 * A failure with a message safe to show the user.
 * `retryable` failures (rate limits, outages) are retried by SQS; the rest fail the job immediately.
 */
export class FlowchartError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = 'FlowchartError';
  }
}

let client: Anthropic | undefined;
async function getClient(): Promise<Anthropic> {
  client ??= new Anthropic({ apiKey: await getAnthropicApiKey() });
  return client;
}

/** Rough page count from the raw PDF. Returns 0 if the page objects are compressed and can't be counted. */
function countPdfPages(bytes: Buffer): number {
  return bytes.toString('latin1').match(/\/Type\s*\/Page(?!s)/g)?.length ?? 0;
}

export function checkPdf(bytes: Buffer): void {
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new FlowchartError('The attached file is not a valid PDF.');
  }
  if (bytes.length > MAX_PDF_BYTES) {
    throw new FlowchartError('The PDF is larger than 3 MB.');
  }
  if (countPdfPages(bytes) > MAX_PDF_PAGES) {
    throw new FlowchartError(`The PDF has more than ${MAX_PDF_PAGES} pages.`);
  }
}

export async function generateFlowchart({ notes, pdf }: { notes: string; pdf?: Buffer }): Promise<Flowchart> {
  if (!notes.trim()) throw new FlowchartError('Please paste some process notes first.');

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (pdf) {
    checkPdf(pdf);
    content.push({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: pdf.toString('base64') },
      title: 'Reference document',
      // Caches system prompt + PDF, so later charts using the same document
      // (within ~5 minutes) read it at a tenth of the input price.
      cache_control: { type: 'ephemeral' },
    });
  }
  content.push({ type: 'text', text: `Notes:\n${notes}` });

  const anthropic = await getClient();
  let response;
  try {
    response = await anthropic.beta.messages.parse({
      model: config.anthropicModel,
      max_tokens: 16000,
      // If a request is declined by safety classifiers, the API retries it on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        effort: 'medium',
        format: betaZodOutputFormat(FlowchartSchema),
      },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content }],
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      throw new FlowchartError('The Anthropic API key is invalid. Update the secret in Secrets Manager.');
    }
    if (error instanceof Anthropic.RateLimitError) {
      throw new FlowchartError('Rate limited by the Claude API.', true);
    }
    if (error instanceof Anthropic.APIConnectionError) {
      throw new FlowchartError('Could not reach the Claude API.', true);
    }
    if (error instanceof Anthropic.APIError) {
      const retryable = error.status === undefined || error.status >= 500;
      throw new FlowchartError(`Claude API error ${error.status}: ${error.message}`, retryable);
    }
    throw error;
  }

  const { usage } = response;
  // Structured log line: easy to query in CloudWatch Logs Insights.
  console.log(
    JSON.stringify({
      event: 'claude_usage',
      model: config.anthropicModel,
      pdf: Boolean(pdf),
      input: usage.input_tokens,
      cacheWrite: usage.cache_creation_input_tokens ?? 0,
      cacheRead: usage.cache_read_input_tokens ?? 0,
      output: usage.output_tokens,
    }),
  );

  if (response.stop_reason === 'refusal') {
    throw new FlowchartError('The model declined this request.');
  }
  if (response.stop_reason === 'max_tokens' || !response.parsed_output) {
    throw new FlowchartError('The response was incomplete. Try shorter notes.');
  }

  const { mermaid, summary, inferred } = response.parsed_output;

  // Keep only entries whose node ID really exists in the chart.
  const valid = inferred.filter(
    (item) => /^\w+$/.test(item.nodeId) && new RegExp(`(^|[^\\w])${item.nodeId}\\s*[\\[\\{\\(]`, 'm').test(mermaid),
  );
  const styled = valid.length
    ? `${mermaid.trimEnd()}\n  ${INFERRED_STYLE}\n  class ${valid.map((item) => item.nodeId).join(',')} inferred`
    : mermaid;

  return { mermaid: styled, summary, inferred: valid };
}
