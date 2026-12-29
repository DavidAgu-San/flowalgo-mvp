import { MAX_SAVED_CHARTS } from '@/lib/limits';
import { NewChartSchema, deleteAllCharts, listCharts, saveChart } from '@/lib/savedCharts';
import { forUser, refusal } from '@/lib/savedWorkApi';

export async function GET() {
  return forUser(async (userId) => Response.json(await listCharts(userId)));
}

export async function POST(req: Request) {
  return forUser(async (userId) => {
    const body = NewChartSchema.safeParse(await req.json().catch(() => null));
    if (!body.success) return Response.json({ error: 'This flowchart is too large to save.' }, { status: 400 });
    const result = await saveChart(userId, body.data);
    if (result === 'saved') return Response.json({ id: body.data.id }, { status: 201 });
    return refusal(result, 'flowcharts', MAX_SAVED_CHARTS);
  });
}

/** Deletes everything the student has saved. */
export async function DELETE() {
  return forUser(async (userId) => {
    await deleteAllCharts(userId);
    return new Response(null, { status: 204 });
  });
}
