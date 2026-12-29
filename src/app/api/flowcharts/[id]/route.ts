import { z } from 'zod';
import { ExplanationsSchema, deleteChart, getChart, saveExplanations } from '@/lib/savedCharts';
import { forUser, idFrom } from '@/lib/savedWorkApi';

type Context = RouteContext<'/api/flowcharts/[id]'>;

const notFound = () => Response.json({ error: 'That flowchart was not found.' }, { status: 404 });

export async function GET(_req: Request, { params }: Context) {
  return forUser(async (userId) => {
    const id = await idFrom(params);
    const chart = id && (await getChart(userId, id));
    return chart ? Response.json(chart) : notFound();
  });
}

/** Adds the explanations, which are written after the chart is saved. */
export async function PATCH(req: Request, { params }: Context) {
  return forUser(async (userId) => {
    const id = await idFrom(params);
    const body = z.object({ explanations: ExplanationsSchema }).safeParse(await req.json().catch(() => null));
    if (!body.success) return Response.json({ error: 'These explanations could not be saved.' }, { status: 400 });
    const saved = id && (await saveExplanations(userId, id, body.data.explanations));
    return saved ? new Response(null, { status: 204 }) : notFound();
  });
}

export async function DELETE(_req: Request, { params }: Context) {
  return forUser(async (userId) => {
    const id = await idFrom(params);
    if (!id) return notFound();
    await deleteChart(userId, id);
    return new Response(null, { status: 204 });
  });
}
