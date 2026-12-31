import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, safeReturnTo } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

/** POST-only so a link on another site can't sign people out. */
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const returnTo = safeReturnTo(form?.get('returnTo')?.toString());
  const response = NextResponse.redirect(new URL(returnTo, request.url), 303);
  response.cookies.delete({ name: SESSION_COOKIE, path: '/' });
  return response;
}
