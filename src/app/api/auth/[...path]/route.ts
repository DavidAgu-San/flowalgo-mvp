import type { NextRequest } from 'next/server';
import { auth } from '@/lib/auth';

// Only what Google sign-in needs. Neon's sign-in service has more, such as password
// sign-up, and passing everything on would open that to scripts.
const ALLOWED = new Set(['GET get-session', 'POST sign-in/social', 'POST sign-out']);

async function handle(request: NextRequest, context: RouteContext<'/api/auth/[...path]'>) {
  const path = (await context.params).path.join('/');
  if (!auth || !ALLOWED.has(`${request.method} ${path}`)) {
    return Response.json({ error: 'Not found.' }, { status: 404 });
  }

  // Answered here so that visitors who aren't signed in never wake the database.
  // The parameter is set when Google sends a student back, before there is a cookie.
  if (
    path === 'get-session' &&
    !request.headers.get('cookie')?.includes('neon-auth.session_token') &&
    !request.nextUrl.searchParams.has('neon_auth_session_verifier')
  ) {
    return Response.json(null);
  }

  const handler = auth.handler();
  return request.method === 'GET' ? handler.GET(request, context) : handler.POST(request, context);
}

export { handle as GET, handle as POST };
