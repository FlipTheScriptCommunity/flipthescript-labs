'use client';

import { useEffect, useState } from 'react';

export interface SessionUser {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string;
}

export type SessionState =
  | { status: 'loading' }
  | { status: 'ready'; configured: boolean; user: SessionUser | null };

/** Reads the signed-in GitHub user from /auth/me (pages themselves stay static). */
export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    fetch('/auth/me', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then(
        (data: { configured: boolean; user: SessionUser | null } | null) => {
          if (cancelled) return;
          setState({
            status: 'ready',
            configured: data?.configured ?? false,
            user: data?.user ?? null,
          });
        },
      )
      .catch(() => {
        if (!cancelled)
          setState({ status: 'ready', configured: false, user: null });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

export function loginHref(returnTo: string): string {
  return `/auth/github?returnTo=${encodeURIComponent(returnTo)}`;
}
