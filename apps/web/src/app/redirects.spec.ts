import { describe, expect, it } from 'vitest';
// The matcher Next.js itself uses for `redirects()` sources and destinations.
import { compile, match } from 'next/dist/compiled/path-to-regexp';
import nextConfig from '../../next.config.js';

/** Where an old URL ends up: the first matching rule wins, as in Next.js. */
async function redirectOf(path: string): Promise<string | null> {
  for (const rule of (await nextConfig.redirects?.()) ?? []) {
    const hit = match(rule.source)(path);
    if (hit) return compile(rule.destination)(hit.params);
  }
  return null;
}

describe('redirects from old URLs', () => {
  it.each([
    ['/labs', '/tracks'],
    ['/guides', '/tracks'],
    ['/courses', '/tracks'],
    ['/labs/s3/index.html', '/guides/s3/index.html'],
    ['/courses/aws-foundations', '/tracks/aws-foundations'],
    ['/courses/aws-foundations/labs/ec2', '/tracks/aws-foundations/guides/ec2'],
    ['/courses/local-development', '/tracks/aws-foundations'],
    [
      '/courses/local-development/labs/floci-intro',
      '/tracks/aws-foundations/guides/floci-intro',
    ],
  ])('%s -> %s', async (from, to) => {
    expect(await redirectOf(from)).toBe(to);
  });

  it.each([
    '/',
    '/tracks',
    '/tracks/aws-foundations/labs/image-info',
    '/guides/s3/index.html',
  ])('%s is not redirected', async (path) => {
    expect(await redirectOf(path)).toBeNull();
  });
});
