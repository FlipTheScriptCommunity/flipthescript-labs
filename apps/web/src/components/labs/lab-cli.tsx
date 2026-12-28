'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, Terminal } from 'lucide-react';
import { ToolToggle } from '@/components/guides/floci-panel';
import { CodeBlock, RichText } from '@/components/labs/lab-tasks';
import {
  AWS_PROFILE_SETUP,
  awsCommand,
  readCliTool,
  saveCliTool,
  type CliTool,
} from '@/lib/floci';
import { cn } from '@/lib/utils';
import type { LabDefinition } from '@/labs/types';

// `{bucket}` → the student's bucket, once a check has found it; until then a
// visible YOUR_BUCKET placeholder (not <bucket>: pasted into bash, < and >
// would redirect).
const PLACEHOLDER = /YOUR_[A-Z_]+/;
const fill = (text: string, found: Record<string, string>) =>
  text.replace(
    /\{(\w+)\}/g,
    (_, name: string) =>
      found[name] || 'YOUR_' + name.replace(/([A-Z])/g, '_$1').toUpperCase(),
  );

/**
 * A lab's closing section: AWS CLI commands that show what the student built
 * in the consoles really exists, with their own resource names filled in.
 */
export function LabCli({
  cli,
  found,
  complete,
}: {
  cli: NonNullable<LabDefinition['cli']>;
  found: Record<string, string>;
  complete: boolean;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (complete) setOpen(true);
  }, [complete]);

  // The same CLI choice as the Floci panel (stored together).
  const [tool, setTool] = useState<CliTool>('docker');
  useEffect(() => setTool(readCliTool()), []);
  const chooseTool = (next: CliTool) => {
    setTool(next);
    saveCliTool(next);
  };

  const missing = cli.commands.some((c) =>
    PLACEHOLDER.test(fill('aws' in c ? c.aws : c.shell, found)),
  );

  return (
    <section
      className={cn(
        'rounded-xl border bg-card p-4',
        complete ? 'border-primary' : 'border-border',
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 text-start"
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-background text-primary">
          <Terminal className="size-4" />
        </span>
        <span className="min-w-0 flex-1 font-bold">
          <span className="me-2 text-xs font-medium text-primary">בונוס</span>
          רואים את זה גם מה-CLI
        </span>
        <ChevronDown
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div className="mt-3 space-y-2 text-sm text-muted-foreground">
          <p>
            <RichText text={cli.intro} />
          </p>
          <ToolToggle tool={tool} onChange={chooseTool} />
          {tool === 'aws' && (
            <CodeBlock
              snippet={{
                label:
                  'פעם ראשונה בלבד: פרופיל נפרד ל-Floci (מכניסים test, test, us-east-1):',
                code: AWS_PROFILE_SETUP,
              }}
            />
          )}
          {missing && (
            <p className="rounded-lg bg-background p-2 text-xs">
              לחצו על &quot;בדיקת התקדמות&quot; — והשמות של המשאבים שלכם (הבאקט,
              השרת…) ימולאו בפקודות במקום ה-<bdi>YOUR_…</bdi>.
            </p>
          )}
          {cli.commands.map((c) => (
            <CodeBlock
              key={c.label}
              snippet={{
                label: c.label,
                code:
                  'aws' in c
                    ? awsCommand(tool, fill(c.aws, found))
                    : fill(c.shell, found),
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
