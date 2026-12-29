import { NextResponse, type NextRequest } from 'next/server';

// Every /api request spends Anthropic credit, so all of them, including routes
// added later, pass these two checks first.

const WINDOW_MS = 10 * 60 * 1000;
// A chart takes two requests: the chart and its explanations.
const MAX_REQUESTS_PER_WINDOW = 20;

// Kept in memory, so each server instance counts separately and forgets on restart.
// This stops simple loops. The firm limits are a Vercel Firewall rate-limit rule
// and the spend limit in the Claude Console.
const requestsByIp = new Map<string, { count: number; resetAt: number }>();

/** Browsers always send Origin on POST. This blocks other websites and plain scripts, but a script can fake it. */
function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  try {
    return origin !== null && new URL(origin).host === request.headers.get('host');
  } catch {
    return false;
  }
}

/** Counts the request. Returns how many seconds to wait if the visitor is over the limit, otherwise 0. */
function secondsToWait(ip: string): number {
  const now = Date.now();
  const entry = requestsByIp.get(ip);
  if (!entry || entry.resetAt <= now) {
    for (const [key, { resetAt }] of requestsByIp) if (resetAt <= now) requestsByIp.delete(key);
    requestsByIp.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return 0;
  }
  entry.count += 1;
  return entry.count > MAX_REQUESTS_PER_WINDOW ? Math.ceil((entry.resetAt - now) / 1000) : 0;
}

export function proxy(request: NextRequest) {
  // The simulation calls the dev server from a script.
  if (process.env.NODE_ENV === 'development') return NextResponse.next();

  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: 'Requests must come from the FlowAlgo website.' }, { status: 403 });
  }

  // Vercel sets this header itself, so a visitor can't choose the value.
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const wait = secondsToWait(ip);
  if (wait > 0) {
    return NextResponse.json(
      { error: `Too many requests. Try again in ${Math.ceil(wait / 60)} min.` },
      { status: 429, headers: { 'Retry-After': String(wait) } },
    );
  }
  return NextResponse.next();
}

export const config = { matcher: '/api/:path*' };
