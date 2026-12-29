import { NextResponse, type NextRequest } from 'next/server';

// An /api request is assumed to spend Anthropic credit unless its path is listed
// here, so routes added later start with the strict limit.
const NO_CREDIT_PATHS = ['/api/auth', '/api/flowcharts', '/api/degree-plans'];

const WINDOW_MS = 10 * 60 * 1000;
// A chart takes two requests: the chart and its explanations.
const MAX_REQUESTS_PER_WINDOW = 20;
// Sign-in, History, and saving. These only use database time.
const MAX_NO_CREDIT_REQUESTS_PER_WINDOW = 200;

// Kept in memory, so each server instance counts separately and forgets on restart.
// This stops simple loops. The firm limits are a Vercel Firewall rate-limit rule
// and the spend limit in the Claude Console.
const requestsByVisitor = new Map<string, { count: number; resetAt: number }>();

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
function secondsToWait(visitor: string, max: number): number {
  const now = Date.now();
  const entry = requestsByVisitor.get(visitor);
  if (!entry || entry.resetAt <= now) {
    for (const [key, { resetAt }] of requestsByVisitor) if (resetAt <= now) requestsByVisitor.delete(key);
    requestsByVisitor.set(visitor, { count: 1, resetAt: now + WINDOW_MS });
    return 0;
  }
  entry.count += 1;
  return entry.count > max ? Math.ceil((entry.resetAt - now) / 1000) : 0;
}

export function proxy(request: NextRequest) {
  // The simulation calls the dev server from a script.
  if (process.env.NODE_ENV === 'development') return NextResponse.next();

  const { pathname } = request.nextUrl;
  const noCredit = NO_CREDIT_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  // Browsers leave Origin out of a same-site GET. The free paths' GETs change nothing, and
  // another website can't read their answers.
  const needsOrigin = !(noCredit && request.method === 'GET');
  if (needsOrigin && !isSameOrigin(request)) {
    return NextResponse.json({ error: 'Requests must come from the FlowAlgo website.' }, { status: 403 });
  }

  // Vercel sets this header itself, so a visitor can't choose the value.
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const wait = noCredit
    ? secondsToWait(`${ip} no-credit`, MAX_NO_CREDIT_REQUESTS_PER_WINDOW)
    : secondsToWait(ip, MAX_REQUESTS_PER_WINDOW);
  if (wait > 0) {
    return NextResponse.json(
      { error: `Too many requests. Try again in ${Math.ceil(wait / 60)} min.` },
      { status: 429, headers: { 'Retry-After': String(wait) } },
    );
  }
  return NextResponse.next();
}

export const config = { matcher: '/api/:path*' };
