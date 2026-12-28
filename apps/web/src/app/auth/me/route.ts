import { NextResponse, type NextRequest } from 'next/server';
import { getAuthConfig } from '@/lib/auth/config';
import { SESSION_COOKIE, verifySession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

/**
 * The signed-in user, for client components (header, lab launcher). Pages stay
 * static; only this endpoint reads the session cookie.
 */
export async function GET(request: NextRequest) {
  const config = getAuthConfig();
  const user = config
    ? await verifySession(
        request.cookies.get(SESSION_COOKIE)?.value,
        config.secret,
      )
    : null;
  return NextResponse.json(
    { configured: config !== null, user },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
