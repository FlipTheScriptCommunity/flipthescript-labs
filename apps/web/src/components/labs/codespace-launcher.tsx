'use client';

import { useSearchParams } from 'next/navigation';
import { ExternalLinkIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GitHubIcon } from '@/components/auth/github-icon';
import { loginHref, useSession } from '@/components/auth/use-session';

interface CodespaceLauncherProps {
  /** Lab page path, to come back to after GitHub sign-in. */
  returnTo: string;
  codespaceUrl: string;
}

/**
 * The lab's call to action. Signed out: "Sign in with GitHub". Signed in:
 * "Open lab", which creates (or, with quickstart=1, resumes) a Codespace on
 * the student's own GitHub account. If GitHub sign-in isn't configured on this
 * deployment (e.g. local dev without secrets), the lab still opens directly.
 */
export function CodespaceLauncher({
  returnTo,
  codespaceUrl,
}: CodespaceLauncherProps) {
  const session = useSession();
  const loginFailed = useSearchParams()?.get('login') === 'failed';

  if (session.status === 'loading') {
    return (
      <div className="mx-auto h-11 w-56 animate-pulse rounded-lg bg-muted" />
    );
  }

  const needsLogin = session.configured && !session.user;

  return (
    <div className="flex flex-col items-center gap-3">
      {needsLogin ? (
        <Button
          size="lg"
          className="h-11 px-6 text-base"
          render={<a href={loginHref(returnTo)} />}
        >
          <GitHubIcon className="size-5" />
          התחברות עם GitHub כדי להתחיל
        </Button>
      ) : (
        <Button
          size="lg"
          className="h-11 px-6 text-base"
          render={
            <a href={codespaceUrl} target="_blank" rel="noopener noreferrer" />
          }
        >
          <ExternalLinkIcon className="size-5" />
          פתיחת המעבדה
        </Button>
      )}

      {session.user && (
        <p className="text-sm text-muted-foreground">
          מחוברים בתור <span dir="ltr">@{session.user.login}</span>
        </p>
      )}
      {loginFailed && (
        <p className="text-sm text-destructive">
          ההתחברות ל-GitHub לא הצליחה. נסו שוב.
        </p>
      )}
      <p className="max-w-md text-sm text-muted-foreground text-balance">
        ⏳ ההפעלה הראשונה לוקחת כמה דקות, ובזמן הזה החלון של VS Code יכול
        להיראות ריק. זה תקין. בפעמים הבאות זה מהיר יותר.
      </p>
      <p className="max-w-md text-xs text-muted-foreground text-balance">
        המעבדה נפתחת ב-GitHub Codespaces בחשבון שלכם, ומשתמשת במכסה החינמית שלו:
        120 שעות ליבה בחודש. מעבדה שלמה לוקחת בערך 2 עד 4 מהן.
      </p>
    </div>
  );
}
