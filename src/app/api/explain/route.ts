import type Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { MODEL, anthropic, claudeErrorResponse } from '@/lib/claude';
import { hasNode } from '@/lib/flowchart';
import { MAX_NOTES_CHARS } from '@/lib/limits';

// Separate from /api/generate so the chart appears without waiting for the
// explanations, and a failure here never costs the student their chart.

const SYSTEM_PROMPT = `You are a patient tutor helping a student understand a flowchart made from their notes.

You receive the notes, the finished Mermaid flowchart, and any passages quoted from the course syllabus.
Hovering over a component shows the student a small card with only "brief" in it.
Clicking opens a side panel with "detail" and "role" in full.

"concept" is the one main idea the whole flowchart is about:
- "name": 1-5 words, e.g. "Binary search".
- "description": one sentence saying what it is and what it is for.

"nodes" has exactly one entry for every node in the flowchart:
- "nodeId": the node's ID exactly as it appears in the chart.
- "kind": pick what helps the student most with that component.
  "definition" when it centers on a term, formula, or concept the student may need defined.
  "context" when it is an action, decision, or outcome that needs background: why it happens, what it depends on, or what the decision is really asking.
- "lead": decide which one thing the student needs first to follow the chart at this component.
  "meaning" when they would be stuck without the definition or context, e.g. an unfamiliar term, a formula, or a step whose reason isn't obvious.
  "role" when the component is easy to understand by itself but it isn't clear why it is there or what it does for the main concept.
  Judge each component separately, from the student's point of view.
- "brief": the lead in at most 30 words. Cover only the lead, and make it useful even if the student never clicks.
- "detail": the full definition or context. Go deeper than the label, and never just reword it.
- "role": how this component fits the main concept: what it contributes, what it sets up, or what would break without it. Be specific to this position in the chart, and don't repeat "detail".

Match the length of "detail" and "role" to how much the component needs. One or two sentences are enough for a simple step.
For a component that rests on a bigger idea, "detail" can run to three short paragraphs, separated by a blank line: start with the plain idea, then build on it, with a small example if it helps.
Both must make sense to a student who hasn't read "brief".

You may use general knowledge to explain, but:
- Never contradict the notes. If the notes state something that is wrong, say so gently in "detail".
- Never present a rule, number, or policy as coming from the notes or the syllabus unless it is there.
- If a node says something is not specified in the notes, say what the student should find out.
Write plain text only: no Markdown and no LaTeX.`;

const ExplanationsSchema = z.object({
  concept: z.object({ name: z.string(), description: z.string() }),
  nodes: z.array(
    z.object({
      nodeId: z.string(),
      kind: z.enum(['definition', 'context']),
      lead: z.enum(['meaning', 'role']),
      brief: z.string(),
      detail: z.string(),
      role: z.string(),
    }),
  ),
});

// The chart and quotes come back from the browser, so they need limits too.
// Both are well above what /api/generate returns for notes of the longest allowed length.
const MAX_CHART_CHARS = 40_000;
const MAX_QUOTES_CHARS = 40_000;

const RequestSchema = z.object({
  notes: z.string().trim().min(1).max(MAX_NOTES_CHARS),
  mermaid: z.string().trim().min(1).max(MAX_CHART_CHARS),
  inferred: z
    .array(z.object({ nodeId: z.string(), quote: z.string() }))
    .refine((items) => JSON.stringify(items).length <= MAX_QUOTES_CHARS)
    .default([]),
});

export async function POST(req: Request) {
  const body = RequestSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return Response.json({ error: 'Notes and a flowchart are required, and must not be too long.' }, { status: 400 });
  }
  const { notes, mermaid, inferred } = body.data;

  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    { type: 'text', text: `Notes:\n${notes}` },
    { type: 'text', text: `Flowchart:\n${mermaid}` },
  ];
  if (inferred.length > 0) {
    const quotes = inferred.map((item) => `Node ${item.nodeId}: "${item.quote}"`).join('\n');
    content.push({ type: 'text', text: `Syllabus passages:\n${quotes}` });
  }

  try {
    const response = await anthropic.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      // If a request is declined by safety classifiers, the API retries it on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        // The student is already looking at the chart, so favor speed.
        effort: 'low',
        format: betaZodOutputFormat(ExplanationsSchema),
      },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content }],
    });

    console.log(`[explain] usage input=${response.usage.input_tokens} output=${response.usage.output_tokens}`);

    if (response.stop_reason === 'refusal') {
      return Response.json({ error: 'The model declined this request.' }, { status: 422 });
    }
    if (response.stop_reason === 'max_tokens' || !response.parsed_output) {
      return Response.json({ error: 'The explanations were incomplete.' }, { status: 502 });
    }

    const { concept, nodes } = response.parsed_output;
    return Response.json({ concept, nodes: nodes.filter((node) => hasNode(mermaid, node.nodeId)) });
  } catch (error) {
    return claudeErrorResponse(error);
  }
}
