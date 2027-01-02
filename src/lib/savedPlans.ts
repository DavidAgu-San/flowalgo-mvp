import { z } from 'zod';
import { query } from '@/lib/db';
import { SEASONS, type SavedPlan, type SavedPlanSummary } from '@/lib/degree';
import { MAX_DATABASE_BYTES, MAX_SAVED_PLANS } from '@/lib/limits';
import type { SaveResult } from '@/lib/savedWorkApi';

// As in savedCharts.ts, every query is limited to the signed-in student.

// Well above what /api/requirements returns.
const MAX_REQUIREMENTS_CHARS = 150_000;

const Term = z.object({ season: z.enum(SEASONS), year: z.int().min(2000).max(2200) });

export const PlanSchema = z.object({
  major: z.string().trim().min(1).max(200),
  minor: z.string().trim().max(200),
  // The same limits as /api/requirements.
  requirementsText: z.string().trim().min(1).max(60_000),
  completedText: z.string().trim().max(5_000),
  requirements: z
    .object({
      courses: z.array(
        z.object({
          code: z.string(),
          title: z.string(),
          about: z.string(),
          credits: z.number().nullable(),
          offered: z.array(z.enum(SEASONS)),
          prerequisites: z.array(z.array(z.string())),
          corequisites: z.array(z.string()),
          minimumYear: z.number().min(1).max(4).nullable().optional(),
          early: z.boolean().optional(),
        }),
      ),
      groups: z.array(
        z.object({ name: z.string(), program: z.enum(['major', 'minor']), choose: z.number(), courses: z.array(z.string()) }),
      ),
      completed: z.array(z.string()),
      other: z.array(z.string()),
    })
    .refine((value) => JSON.stringify(value).length <= MAX_REQUIREMENTS_CHARS),
  settings: z.object({
    year: z.int().min(1).max(4),
    calendar: z.enum(['semesters', 'quarters']),
    summer: z.boolean(),
    start: Term,
    target: Term,
    maxCredits: z.number().min(1).max(30),
  }),
});

/** Saves a new plan. For one the student already has, only the settings can change. */
export async function savePlan(userId: string, id: string, plan: z.infer<typeof PlanSchema>): Promise<SaveResult> {
  const rows = await query<{ too_many: boolean; full: boolean; written: boolean }>(
    `with checks as (
       select (select count(*) from degree_plans where user_id = $2) >= $9 as too_many,
              pg_database_size(current_database()) >= $10::bigint as "full",
              exists (select 1 from degree_plans where id = $1 and user_id = $2) as existing
     ), saved as (
       insert into degree_plans (id, user_id, major, minor, requirements_text, completed_text, requirements, settings)
       select $1, $2, $3, $4, $5, $6, $7, $8 from checks where existing or (not too_many and not "full")
       on conflict (id) do update set settings = excluded.settings, updated_at = now()
         where degree_plans.user_id = excluded.user_id
       returning id
     )
     select too_many, "full", exists (select 1 from saved) as written from checks`,
    [
      id,
      userId,
      plan.major,
      plan.minor,
      plan.requirementsText,
      plan.completedText,
      JSON.stringify(plan.requirements),
      JSON.stringify(plan.settings),
      MAX_SAVED_PLANS,
      MAX_DATABASE_BYTES,
    ],
  );
  const { too_many, full, written } = rows[0];
  if (written) return 'saved';
  if (too_many) return 'too-many';
  return full ? 'full' : 'conflict';
}

export function listPlans(userId: string): Promise<SavedPlanSummary[]> {
  return query<SavedPlanSummary>(
    `select id, major, minor, settings, created_at as "createdAt"
     from degree_plans where user_id = $1 order by created_at desc limit $2`,
    [userId, MAX_SAVED_PLANS],
  );
}

export async function getPlan(userId: string, id: string): Promise<SavedPlan | undefined> {
  const rows = await query<SavedPlan>(
    `select id, major, minor, requirements_text as "requirementsText", completed_text as "completedText", requirements, settings
     from degree_plans where id = $1 and user_id = $2`,
    [id, userId],
  );
  return rows[0];
}

export async function deletePlan(userId: string, id: string): Promise<void> {
  await query('delete from degree_plans where id = $1 and user_id = $2', [id, userId]);
}
