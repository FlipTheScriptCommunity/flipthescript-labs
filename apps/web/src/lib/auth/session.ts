/**
 * Stateless sessions: the signed-in GitHub user is kept in an HMAC-signed
 * cookie, so there is no session store. Uses Web Crypto only, which works the
 * same in `next dev` (Node) and on Cloudflare Workers.
 *
 * Cookie value: base64url(JSON payload) + "." + base64url(HMAC-SHA256).
 */

export const SESSION_COOKIE = 'fts_session';
/** Short-lived cookies for the OAuth round trip, scoped to /auth. */
export const OAUTH_STATE_COOKIE = 'fts_oauth_state';
export const OAUTH_RETURN_COOKIE = 'fts_oauth_return';

export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface SessionUser {
  /** GitHub numeric user id — stable even if the login is renamed. */
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string;
}

interface SessionPayload extends SessionUser {
  /** Expiry, seconds since epoch. */
  exp: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function importKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function signSession(
  user: SessionUser,
  secret: string,
  now: number = Date.now(),
): Promise<string> {
  const payload: SessionPayload = {
    ...user,
    exp: Math.floor(now / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importKey(secret);
  const signature = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, encoder.encode(body)),
  );
  return `${body}.${toBase64Url(signature)}`;
}

/** Returns the user if the cookie is authentic and unexpired, otherwise null. */
export async function verifySession(
  token: string | undefined,
  secret: string,
  now: number = Date.now(),
): Promise<SessionUser | null> {
  if (!token) return null;
  const [body, signature, ...rest] = token.split('.');
  if (!body || !signature || rest.length > 0) return null;

  try {
    const key = await importKey(secret);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      fromBase64Url(signature),
      encoder.encode(body),
    );
    if (!valid) return null;

    const payload = JSON.parse(
      decoder.decode(fromBase64Url(body)),
    ) as SessionPayload;
    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= now)
      return null;

    return {
      id: payload.id,
      login: payload.login,
      name: payload.name,
      avatarUrl: payload.avatarUrl,
    };
  } catch {
    return null;
  }
}

/** Random, URL-safe token for the OAuth `state` parameter. */
export function randomToken(bytes = 24): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/**
 * Only same-site relative paths are allowed as a post-login destination, so
 * the login flow can't be turned into an open redirect (`//evil.com`, `/\evil.com`).
 */
export function safeReturnTo(value: string | null | undefined): string {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.startsWith('/\\')
  ) {
    return '/';
  }
  return value;
}
