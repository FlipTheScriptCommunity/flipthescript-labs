import { NextResponse, type NextRequest } from 'next/server';
import { getAuthConfig } from '@/lib/auth/config';
import {
  OAUTH_RETURN_COOKIE,
  OAUTH_STATE_COOKIE,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  safeReturnTo,
  signSession,
} from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

interface GitHubUser {
  id: number;
  login: string;
  name: string | null;
  avatar_url: string;
}

/** GitHub redirects here after consent: exchange the code, then set the session cookie. */
export async function GET(request: NextRequest) {
  const config = getAuthConfig();
  const params = request.nextUrl.searchParams;
  const returnTo = safeReturnTo(
    request.cookies.get(OAUTH_RETURN_COOKIE)?.value,
  );
  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;

  const finish = (path: string) => {
    const response = NextResponse.redirect(new URL(path, request.url));
    response.cookies.delete({ name: OAUTH_STATE_COOKIE, path: '/auth' });
    response.cookies.delete({ name: OAUTH_RETURN_COOKIE, path: '/auth' });
    return response;
  };
  const failed = () => {
    const url = new URL(returnTo, request.url);
    url.searchParams.set('login', 'failed');
    return finish(url.pathname + url.search);
  };

  const code = params.get('code');
  const state = params.get('state');
  if (!config || !code || !state || !expectedState || state !== expectedState) {
    return failed();
  }

  try {
    const tokenResponse = await fetch(
      'https://github.com/login/oauth/access_token',
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          code,
          redirect_uri: new URL(
            '/auth/github/callback',
            request.url,
          ).toString(),
        }),
      },
    );
    const token = (await tokenResponse.json()) as { access_token?: string };
    if (!token.access_token) return failed();

    const userResponse = await fetch('https://api.github.com/user', {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token.access_token}`,
        'User-Agent': 'flipthescript-labs',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
    if (!userResponse.ok) return failed();
    const user = (await userResponse.json()) as GitHubUser;

    // The access token is not stored: the session only needs the profile.
    const session = await signSession(
      {
        id: user.id,
        login: user.login,
        name: user.name,
        avatarUrl: user.avatar_url,
      },
      config.secret,
    );
    const response = finish(returnTo);
    response.cookies.set(SESSION_COOKIE, session, {
      httpOnly: true,
      secure: request.nextUrl.protocol === 'https:',
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return response;
  } catch {
    return failed();
  }
}
