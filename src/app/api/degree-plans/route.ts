import { listPlans } from '@/lib/savedPlans';
import { forUser } from '@/lib/savedWorkApi';

export async function GET() {
  return forUser(async (userId) => Response.json(await listPlans(userId)));
}
