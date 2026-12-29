import { z } from 'zod';
import { query } from '@/lib/db';
import type { Explanations, SavedChart, SavedChartSummary } from '@/lib/flowchart';
import { MAX_CHART_CHARS, MAX_DATABASE_BYTES, MAX_NOTES_CHARS, MAX_QUOTES_CHARS, MAX_SAVED_CHARTS } from '@/lib/limits';

// Every function takes the user's ID and uses it in the query, so nobody can reach
// another student's charts by guessing an ID.

const MAX_EXPLANATIONS_CHARS = 150_000;

export const ExplanationsSchema = z
  .object({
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
  })
  .refine((value) => JSON.stringify(value).length <= MAX_EXPLANATIONS_CHARS);

export const NewChartSchema = z.object({
  id: z.uuid(),
  title: z.string().max(60),
  notes: z.string().trim().min(1).max(MAX_NOTES_CHARS),
  mermaid: z.string().trim().min(1).max(MAX_CHART_CHARS),
  summary: z.string().max(5_000),
  inferred: z
    .array(z.object({ nodeId: z.string(), page: z.number(), quote: z.string(), reason: z.string() }))
    .refine((items) => JSON.stringify(items).length <= MAX_QUOTES_CHARS),
  pdfName: z.string().max(255).optional(),
  explanations: ExplanationsSchema.optional(),
});

export type SaveResult = 'saved' | 'too-many' | 'full' | 'conflict';

export async function saveChart(userId: string, chart: z.infer<typeof NewChartSchema>): Promise<SaveResult> {
  const rows = await query<{ too_many: boolean; full: boolean; inserted: boolean; existing: boolean }>(
    `with checks as (
       select (select count(*) from flowcharts where user_id = $2) >= $10 as too_many,
              pg_database_size(current_database()) >= $11::bigint as "full",
              exists (select 1 from flowcharts where id = $1 and user_id = $2) as existing
     ), added as (
       insert into flowcharts (id, user_id, title, notes, mermaid, summary, inferred, pdf_name, explanations)
       select $1, $2, $3, $4, $5, $6, $7, $8, $9 from checks where not too_many and not "full"
       on conflict (id) do nothing
       returning id
     )
     select checks.*, exists (select 1 from added) as inserted from checks`,
    [
      chart.id,
      userId,
      chart.title,
      chart.notes,
      chart.mermaid,
      chart.summary,
      JSON.stringify(chart.inferred),
      chart.pdfName ?? null,
      chart.explanations ? JSON.stringify(chart.explanations) : null,
      MAX_SAVED_CHARTS,
      MAX_DATABASE_BYTES,
    ],
  );
  const { too_many, full, inserted, existing } = rows[0];
  // "existing" covers a retry after the first answer got lost.
  if (inserted || existing) return 'saved';
  if (too_many) return 'too-many';
  return full ? 'full' : 'conflict';
}

export function listCharts(userId: string): Promise<SavedChartSummary[]> {
  return query<SavedChartSummary>(
    `select id, title, summary, pdf_name as "pdfName", jsonb_array_length(inferred) as "inferredCount", created_at as "createdAt"
     from flowcharts where user_id = $1 order by created_at desc limit $2`,
    [userId, MAX_SAVED_CHARTS],
  );
}

export async function getChart(userId: string, id: string): Promise<SavedChart | undefined> {
  const rows = await query<SavedChart>(
    `select id, title, notes, mermaid, summary, inferred, pdf_name as "pdfName", explanations, created_at as "createdAt"
     from flowcharts where id = $1 and user_id = $2`,
    [id, userId],
  );
  return rows[0];
}

/** Returns false if the student has no chart with this ID. */
export async function saveExplanations(userId: string, id: string, explanations: Explanations): Promise<boolean> {
  const rows = await query(
    'update flowcharts set explanations = $3, updated_at = now() where id = $1 and user_id = $2 returning id',
    [id, userId, JSON.stringify(explanations)],
  );
  return rows.length > 0;
}

export async function deleteChart(userId: string, id: string): Promise<void> {
  await query('delete from flowcharts where id = $1 and user_id = $2', [id, userId]);
}

export async function deleteAllCharts(userId: string): Promise<void> {
  await query('delete from flowcharts where user_id = $1', [userId]);
}
