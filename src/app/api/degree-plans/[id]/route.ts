import { MAX_SAVED_PLANS } from '@/lib/limits';
import { PlanSchema, deletePlan, getPlan, savePlan } from '@/lib/savedPlans';
import { forUser, idFrom, refusal } from '@/lib/savedWorkApi';

type Context = RouteContext<'/api/degree-plans/[id]'>;

const notFound = () => Response.json({ error: 'That plan was not found.' }, { status: 404 });

export async function GET(_req: Request, { params }: Context) {
  return forUser(async (userId) => {
    const id = await idFrom(params);
    const plan = id && (await getPlan(userId, id));
    return plan ? Response.json(plan) : notFound();
  });
}

/** Creates the plan, or updates the settings of one that exists. */
export async function PUT(req: Request, { params }: Context) {
  return forUser(async (userId) => {
    const id = await idFrom(params);
    if (!id) return notFound();
    const body = PlanSchema.safeParse(await req.json().catch(() => null));
    if (!body.success) return Response.json({ error: 'This plan could not be saved.' }, { status: 400 });
    const result = await savePlan(userId, id, body.data);
    return result === 'saved' ? new Response(null, { status: 204 }) : refusal(result, 'degree plans', MAX_SAVED_PLANS);
  });
}

export async function DELETE(_req: Request, { params }: Context) {
  return forUser(async (userId) => {
    const id = await idFrom(params);
    if (!id) return notFound();
    await deletePlan(userId, id);
    return new Response(null, { status: 204 });
  });
}
