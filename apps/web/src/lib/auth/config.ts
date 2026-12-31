/**
 * GitHub OAuth settings. These are Worker *runtime* secrets (not NEXT_PUBLIC_*):
 * set them with `wrangler secret put` / the Cloudflare dashboard in production,
 * and in apps/web/.env.local for `next dev`. See .env.example.
 */
export interface AuthConfig {
  clientId: string;
  clientSecret: string;
  secret: string;
}

export function getAuthConfig(): AuthConfig | null {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  const secret = process.env.AUTH_SECRET;
  if (!clientId || !clientSecret || !secret) return null;
  return { clientId, clientSecret, secret };
}
