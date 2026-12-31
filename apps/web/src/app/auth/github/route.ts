import { NextResponse, type NextRequest } from 'next/server';
import { getAuthConfig } from '@/lib/auth/config';
import {
  OAUTH_RETURN_COOKIE,
  OAUTH_STATE_COOKIE,
  randomToken,
  safeReturnTo,
} from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

/** Starts "Sign in with GitHub": redirects to GitHub's consent screen. */
export function GET(request: NextRequest) {
  const config = getAuthConfig();
  const returnTo = safeReturnTo(request.nextUrl.searchParams.get('returnTo'));
  if (!config) {
    return NextResponse.redirect(new URL(returnTo, request.url));
  }

  const state = randomToken();
  const authorize = new URL('https://github.com/login/oauth/authorize');
  authorize.searchParams.set('client_id', config.clientId);
  authorize.searchParams.set(
    'redirect_uri',
    new URL('/auth/github/callback', request.url).toString(),
  );
  authorize.searchParams.set('state', state);
  // No scopes: we only need the public profile (id, login, name, avatar).
  authorize.searchParams.set('scope', '');
  authorize.searchParams.set('allow_signup', 'true');

  const response = NextResponse.redirect(authorize);
  const cookie = {
    httpOnly: true,
    secure: request.nextUrl.protocol === 'https:',
    sameSite: 'lax' as const,
    path: '/auth',
    maxAge: 60 * 10,
  };
  response.cookies.set(OAUTH_STATE_COOKIE, state, cookie);
  response.cookies.set(OAUTH_RETURN_COOKIE, returnTo, cookie);
  return response;
}
