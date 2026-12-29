import { MAX_SAVED_CHARTS } from '@/lib/limits';
import { NewChartSchema, deleteAllCharts, listCharts, saveChart } from '@/lib/savedCharts';
import { forUser } from '@/lib/savedChartsApi';

const REFUSALS = {
  'too-many': { status: 409, error: `You have ${MAX_SAVED_CHARTS} saved flowcharts, the most allowed. Delete one from History, then try again.` },
  full: { status: 507, error: "FlowAlgo's storage is full, so new flowcharts can't be saved. Your saved ones are safe." },
  conflict: { status: 409, error: 'This flowchart could not be saved.' },
};

export async function GET() {
  return forUser(async (userId) => Response.json(await listCharts(userId)));
}

export async function POST(req: Request) {
  return forUser(async (userId) => {
    const body = NewChartSchema.safeParse(await req.json().catch(() => null));
    if (!body.success) return Response.json({ error: 'This flowchart is too large to save.' }, { status: 400 });
    const result = await saveChart(userId, body.data);
    if (result === 'saved') return Response.json({ id: body.data.id }, { status: 201 });
    const { status, error } = REFUSALS[result];
    return Response.json({ error }, { status });
  });
}

/** Deletes everything the student has saved. */
export async function DELETE() {
  return forUser(async (userId) => {
    await deleteAllCharts(userId);
    return new Response(null, { status: 204 });
  });
}
