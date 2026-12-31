'use client';

import { usePathname } from 'next/navigation';
import { LogOutIcon } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { GitHubIcon } from './github-icon';
import { loginHref, useSession } from './use-session';

/** Header control: "Sign in with GitHub", or the signed-in user's avatar + sign out. */
export function UserMenu() {
  const session = useSession();
  const pathname = usePathname() ?? '/';

  if (session.status === 'loading' || !session.configured) {
    return null;
  }

  if (!session.user) {
    return (
      <a
        href={loginHref(pathname)}
        className={buttonVariants({ variant: 'outline' })}
      >
        <GitHubIcon className="size-4" />
        <span className="hidden sm:inline">התחברות</span>
      </a>
    );
  }

  const { user } = session;
  return (
    <form
      action="/auth/logout"
      method="post"
      className="flex items-center gap-2"
    >
      <input type="hidden" name="returnTo" value={pathname} />
      <img
        src={`${user.avatarUrl}${user.avatarUrl.includes('?') ? '&' : '?'}s=64`}
        alt={user.login}
        title={`@${user.login}`}
        className="size-8 rounded-full border border-border"
      />
      <Button
        type="submit"
        variant="ghost"
        size="icon"
        aria-label="התנתקות"
        title="התנתקות"
      >
        <LogOutIcon />
      </Button>
    </form>
  );
}
