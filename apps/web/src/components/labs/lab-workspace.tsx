'use client';

import { createRef, useEffect, useMemo, useState } from 'react';
import { Maximize2, Minimize2, PartyPopper, PlugZap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FlociPanel } from '@/components/guides/floci-panel';
import { LabTasks } from '@/components/labs/lab-tasks';
import { LabCli } from '@/components/labs/lab-cli';
import { cn } from '@/lib/utils';
import { useFlociConnection } from '@/lib/use-floci-connection';
import type { CheckResult, LabDefinition } from '@/labs/types';
import type { LabConsole } from '@/data/tracks';

const RESULTS_KEY = 'fts-labs:lab-results:';
const ANSWERS_KEY = 'fts-labs:lab-answers:';
const FOUND_KEY = 'fts-labs:lab-found:';

function loadResults(labId: string): Record<string, CheckResult> {
  try {
    const raw = window.localStorage.getItem(RESULTS_KEY + labId);
    return raw ? (JSON.parse(raw) as Record<string, CheckResult>) : {};
  } catch {
    return {};
  }
}

function saveResults(labId: string, results: Record<string, CheckResult>) {
  try {
    window.localStorage.setItem(RESULTS_KEY + labId, JSON.stringify(results));
  } catch {
    // Storage unavailable — progress just won't survive a refresh.
  }
}

// What the last checks found (bucket name, instance id, ...), for the CLI
// section's commands.
function loadFound(labId: string): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(FOUND_KEY + labId);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveFound(labId: string, found: Record<string, string>) {
  try {
    window.localStorage.setItem(FOUND_KEY + labId, JSON.stringify(found));
  } catch {
    // Storage unavailable — the commands just keep their placeholders.
  }
}

function loadAnswers(labId: string): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(ANSWERS_KEY + labId);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveAnswers(labId: string, answers: Record<string, string>) {
  try {
    window.localStorage.setItem(ANSWERS_KEY + labId, JSON.stringify(answers));
  } catch {
    // Storage unavailable — answers just won't survive a refresh.
  }
}

// A failure with no HTTP response at all: Floci isn't reachable.
const isNetworkError = (e: unknown) =>
  !(e as { $metadata?: { httpStatusCode?: number } })?.$metadata
    ?.httpStatusCode;

interface LabWorkspaceProps {
  labId: string;
  title: string;
  consoles: LabConsole[];
}

/**
 * A lab (מעבדה): the AWS consoles the student works in — the track's guides,
 * embedded in real mode and sharing one Floci — next to the lab's tasks and
 * a "check my progress" button that inspects the real resources.
 */
export function LabWorkspace({ labId, title, consoles }: LabWorkspaceProps) {
  // The lab's tasks and checks use the AWS SDK, which only belongs in the
  // browser (the checks talk to the student's Floci from there). Loading them
  // here keeps the SDK out of the server render on Cloudflare Workers.
  const [definition, setDefinition] = useState<LabDefinition | null>(null);
  useEffect(() => {
    let cancelled = false;
    void import('@/labs/registry').then(({ getLabDefinition }) => {
      if (!cancelled) setDefinition(getLabDefinition(labId) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [labId]);
  const [active, setActive] = useState(consoles[0]?.id);
  const frames = useMemo(
    () => consoles.map(() => createRef<HTMLIFrameElement>()),
    [consoles],
  );
  const floci = useFlociConnection({
    enabled: true,
    activityKey: `lab:${labId}`,
    frames,
  });
  const connected = floci.status === 'connected';

  // Full screen: tasks and consoles take the whole window; Escape exits.
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsFullscreen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isFullscreen]);

  const [results, setResults] = useState<Record<string, CheckResult>>({});
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);

  useEffect(() => setResults(loadResults(labId)), [labId]);

  const [found, setFound] = useState<Record<string, string>>({});
  useEffect(() => setFound(loadFound(labId)), [labId]);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  useEffect(() => setAnswers(loadAnswers(labId)), [labId]);
  const answer = (questionId: string, optionId: string) =>
    setAnswers((prev) => {
      const next = { ...prev, [questionId]: optionId };
      saveAnswers(labId, next);
      return next;
    });

  const tasks = definition?.tasks ?? [];
  const required = tasks.filter((t) => !t.bonus);
  const doneCount = required.filter((t) => results[t.id]?.ok).length;
  const complete = required.length > 0 && doneCount === required.length;

  const runChecks = async () => {
    if (!definition) return;
    setChecking(true);
    setCheckError(null);
    const { createCheckContext } = await import('@/labs/floci-clients');
    const ctx = createCheckContext(answers);
    const next: Record<string, CheckResult> = {};
    try {
      // In order: later checks use what earlier ones found (the bucket, ...).
      for (const task of definition.tasks) {
        try {
          next[task.id] = await task.check(ctx);
        } catch (e) {
          if (isNetworkError(e)) throw e;
          const err = e as Error;
          next[task.id] = {
            ok: false,
            message: `הבדיקה נכשלה: \`${err.name}: ${err.message}\``,
          };
        }
      }
      setResults(next);
      saveResults(labId, next);
      setFound(ctx.found);
      saveFound(labId, ctx.found);
    } catch {
      setCheckError('אין תשובה מ-Floci — ודאו שהוא רץ, ונסו שוב.');
      void floci.connect();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className={cn(
        'space-y-4',
        isFullscreen && 'fixed inset-0 z-50 overflow-auto bg-background p-4',
      )}
    >
      {!isFullscreen && (
        <FlociPanel
          compact
          status={floci.status}
          activities={floci.activities}
          onConnect={floci.connect}
          onDisconnect={floci.disconnect}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* Tasks — first in the DOM, so on the right in this RTL page. */}
        <aside
          className={cn(
            'space-y-3 lg:sticky lg:self-start lg:overflow-y-auto lg:pe-1',
            isFullscreen
              ? 'lg:top-0 lg:max-h-[calc(100vh-2rem)]'
              : 'lg:top-20 lg:max-h-[calc(100vh-6rem)]',
          )}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">משימות</h2>
            <span className="text-sm text-muted-foreground">
              {doneCount}/{required.length}
            </span>
          </div>

          {complete && (
            <div className="flex items-start gap-3 rounded-xl border border-[#20B2AA] bg-[#20B2AA]/10 p-4 text-sm">
              <PartyPopper className="mt-0.5 size-5 shrink-0 text-[#20B2AA]" />
              <p>
                <span className="font-bold">סיימתם את המעבדה!</span>{' '}
                {definition?.completeMessage}
              </p>
            </div>
          )}

          {definition ? (
            <LabTasks
              tasks={definition.tasks}
              results={results}
              answers={answers}
              onAnswer={answer}
            />
          ) : (
            <p className="text-sm text-muted-foreground">טוען משימות…</p>
          )}

          {definition?.cli && (
            <LabCli cli={definition.cli} found={found} complete={complete} />
          )}

          <div className="sticky bottom-0 space-y-2 bg-gradient-to-t from-background via-background to-transparent pt-4 pb-1">
            {checkError && (
              <p className="text-sm text-destructive">{checkError}</p>
            )}
            <Button
              className="h-10 w-full text-base font-bold"
              onClick={runChecks}
              disabled={!connected || checking || !definition}
            >
              {checking ? 'בודק…' : 'בדיקת התקדמות'}
            </Button>
            {!connected && (
              <p className="text-center text-xs text-muted-foreground">
                הבדיקה רצה מול Floci — התחברו למעלה.
              </p>
            )}
          </div>
        </aside>

        <div dir="ltr" className="min-w-0">
          <div className="mb-2 flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-border p-0.5">
              {consoles.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActive(c.id)}
                  className={cn(
                    'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
                    active === c.id
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            {/* The full-screen toggle, as on the guide pages (GuideEmbed):
              bottom-right, clear of the console's own top nav, and sticky so
              it stays in view while the page scrolls past a tall console.
              Sticky is inert under an overflow-hidden ancestor, so this
              overlay is a sibling of the clipped card, not inside it. */}
            <div className="pointer-events-none absolute inset-0 z-20 flex items-end justify-end">
              <button
                type="button"
                onClick={() => setIsFullscreen((value) => !value)}
                className="pointer-events-auto sticky bottom-4 mr-4 inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/90 px-3 py-1.5 text-xs font-medium text-foreground shadow-lg backdrop-blur transition-colors hover:border-primary hover:text-primary"
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="size-3.5" />
                    <span dir="rtl">יציאה ממסך מלא</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="size-3.5" />
                    <span dir="rtl">מסך מלא</span>
                  </>
                )}
              </button>
            </div>
            <div
              className={cn(
                'relative overflow-hidden rounded-xl border border-border bg-card shadow-2xl',
                isFullscreen
                  ? 'h-[calc(100vh-5rem)]'
                  : 'h-[85vh] min-h-[720px]',
              )}
            >
              {/* Every console stays loaded; switching only hides the others, so
                nothing resets mid-lab. */}
              {consoles.map((c, i) => (
                <iframe
                  key={c.id}
                  ref={frames[i]}
                  src={c.embedPath}
                  title={`${title} — ${c.label}`}
                  sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-downloads"
                  allow="local-network-access; loopback-network"
                  className={cn(
                    'absolute inset-0 h-full w-full border-0',
                    active !== c.id && 'pointer-events-none invisible',
                  )}
                />
              ))}

              {!connected && (
                <div
                  dir="rtl"
                  className="absolute inset-0 grid place-items-center bg-background/85 p-6 text-center backdrop-blur-sm"
                >
                  <div className="max-w-sm space-y-2">
                    <PlugZap className="mx-auto size-8 text-primary" />
                    <p className="font-bold">המעבדה רצה על Floci שבמחשב שלכם</p>
                    <p className="text-sm text-muted-foreground">
                      התחברו ל-Floci למעלה. כל מה שתיצרו כאן ייווצר באמת במחשב
                      שלכם, ו&quot;בדיקת התקדמות&quot; תבדוק את המשאבים עצמם.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
