'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  ChevronDown,
  Copy,
  FileLock2,
  FileUp,
  HardDrive,
  PackagePlus,
  Server,
  SquareFunction,
  TriangleAlert,
  UserCog,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  AWS_PROFILE_SETUP,
  FLOCI_ENDPOINT,
  awsCommand,
  flociStartCommand,
  readCliTool,
  saveCliTool,
  verifySteps,
  type CliTool,
  type FlociActivity,
  type FlociStatus,
} from '@/lib/floci';

const FLOCI_INTRO_HREF = '/tracks/aws-foundations/guides/floci-intro';

interface FlociPanelProps {
  status: FlociStatus;
  activities: FlociActivity[];
  onConnect: () => void;
  onDisconnect: () => void;
  /**
   * Status and Connect only, without the "check it yourself" commands — for
   * lab pages, where the lab's own task panel does that job.
   */
  compact?: boolean;
}

/**
 * The guide page's "real mode" control: connects the embedded guide to Floci
 * running on the student's machine, and shows what was really created there
 * with commands to check it. Lives outside the guide iframe so the AWS console
 * itself stays untouched. See lib/floci.ts.
 */
export function FlociPanel({
  status,
  activities,
  onConnect,
  onDisconnect,
  compact = false,
}: FlociPanelProps) {
  const [origin, setOrigin] = useState('');
  const [tool, setTool] = useState<CliTool>('docker');
  const [showSetup, setShowSetup] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    setTool(readCliTool());
  }, []);

  const chooseTool = (next: CliTool) => {
    setTool(next);
    saveCliTool(next);
  };

  const connected = status === 'connected';
  const checking = status === 'checking';
  const needsFix =
    status === 'off' || status === 'cors' || status === 'blocked';

  return (
    <div
      dir="rtl"
      className="mb-4 rounded-xl border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={cn(
            'grid size-10 shrink-0 place-items-center rounded-full text-white',
            connected ? 'bg-[#20B2AA]' : 'bg-[#2A8BF2]',
          )}
        >
          <HardDrive className="size-5" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="font-bold">
            AWS מקומי על המחשב שלכם{' '}
            <span className="font-normal text-muted-foreground">(Floci)</span>
          </p>
          <StatusLine status={status} />
        </div>

        {connected ? (
          <Button variant="outline" size="sm" onClick={onDisconnect}>
            ניתוק
          </Button>
        ) : (
          <Button size="sm" onClick={onConnect} disabled={checking}>
            {checking ? 'בודק…' : needsFix ? 'נסו שוב' : 'התחברות ל-Floci'}
          </Button>
        )}
      </div>

      {status === 'cors' && (
        <Notice>
          <p>
            Floci רץ, אבל לא מאשר את האתר הזה. עצרו אותו (<bdi>Ctrl+C</bdi>)
            והפעילו מחדש עם הפקודה הזו, שכבר כוללת את כתובת האתר:
          </p>
          <CommandLine text={flociStartCommand(origin)} />
        </Notice>
      )}

      {status === 'blocked' && (
        <Notice>
          <p>
            הדפדפן חוסם את הגישה ל-<bdi>localhost</bdi> — כנראה נלחץ
            &quot;חסום&quot; בהודעת ההרשאה. לחצו על סמל המנעול בשורת הכתובת,
            אפשרו גישה לרשת המקומית (<bdi>Local network access</bdi>) ורעננו את
            הדף.
          </p>
        </Notice>
      )}

      {!connected && status !== 'cors' && status !== 'blocked' && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowSetup((v) => !v)}
            className="inline-flex items-center gap-1 text-sm font-medium text-[#2A8BF2] hover:underline"
          >
            איך מפעילים?
            <ChevronDown
              className={cn(
                'size-4 transition-transform',
                (showSetup || status === 'off') && 'rotate-180',
              )}
            />
          </button>

          {(showSetup || status === 'off') && (
            <ol className="mt-3 list-decimal space-y-3 ps-5 text-sm text-muted-foreground">
              <li>
                ודאו ש-<bdi>Docker</bdi> רץ, והריצו בטרמינל (משאירים אותו פתוח):
                <CommandLine text={flociStartCommand(origin)} />
              </li>
              <li>
                לחצו &quot;התחברות ל-Floci&quot;. הדפדפן ישאל פעם אחת אם לאפשר
                לאתר גישה למכשירים ברשת המקומית — אשרו.
              </li>
              <li>
                עבדו בהדרכה כרגיל. כל מה שתיצרו ייווצר גם באמת ב-Floci — ומשותף
                לכל ההדרכות, כך שבאקט מההדרכה של S3 זמין בהדרכה של Lambda.
                פקודות לבדיקה יופיעו כאן.
              </li>
              <li>
                עוד לא מכירים את Floci?{' '}
                <Link
                  href={FLOCI_INTRO_HREF}
                  className="text-[#2A8BF2] hover:underline"
                >
                  להדרכת ההיכרות
                </Link>
              </li>
            </ol>
          )}
        </div>
      )}

      {connected && !compact && (
        <div className="mt-4 space-y-4">
          <div className="space-y-2 text-sm">
            <p className="text-muted-foreground">
              לכל דבר שתיצרו יופיעו כאן פקודות שמוכיחות שהוא באמת קיים. מריצים
              אותן בטרמינל — בחרו איך:
            </p>
            <ToolToggle tool={tool} onChange={chooseTool} />
          </div>

          {tool === 'docker' && (
            <p className="text-sm text-muted-foreground">
              אין צורך להתקין כלום: <bdi>Docker</bdi> כבר רץ אצלכם (בשביל
              Floci), אז הפקודות מריצות את <bdi>AWS CLI</bdi> הרשמי בתוך
              קונטיינר. קבצים שמורידים נשמרים בתיקייה שבה אתם נמצאים בטרמינל.
            </p>
          )}
          {tool === 'aws' && (
            <div className="text-sm text-muted-foreground">
              הפקודות משתמשות בפקודת <bdi>aws</bdi> המותקנת אצלכם. פעם ראשונה
              בלבד — צרו פרופיל נפרד ל-Floci (מכניסים <bdi>test</bdi>,{' '}
              <bdi>test</bdi>, <bdi>us-east-1</bdi>), בלי לגעת בהגדרות ה-
              <bdi>AWS</bdi> האמיתיות שלכם:
              <CommandLine text={AWS_PROFILE_SETUP} />
            </div>
          )}

          {activities.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              צרו משהו בהדרכה — הוא יופיע כאן, יחד עם פקודה שמוכיחה שהוא באמת
              קיים.
            </p>
          ) : (
            <ul className="space-y-3">
              {[...activities].reverse().map((activity, i) => (
                <ActivityItem
                  key={activities.length - i}
                  activity={activity}
                  tool={tool}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function StatusLine({ status }: { status: FlociStatus }) {
  const map: Record<FlociStatus, { dot: string; text: string }> = {
    idle: {
      dot: 'bg-muted-foreground',
      text: 'הפעילו את Floci במחשב, וכל מה שתיצרו בהדרכה ייווצר גם באמת.',
    },
    checking: {
      dot: 'bg-primary animate-pulse',
      text: `בודק את ${FLOCI_ENDPOINT}…`,
    },
    connected: {
      dot: 'bg-[#20B2AA]',
      text: `מחובר ל-${FLOCI_ENDPOINT} — מה שתיצרו בהדרכה נוצר באמת.`,
    },
    cors: { dot: 'bg-primary', text: 'Floci רץ, אבל צריך לאשר בו את האתר.' },
    blocked: { dot: 'bg-primary', text: 'הדפדפן חוסם את הגישה.' },
    off: {
      dot: 'bg-destructive',
      text: `אין תשובה מ-${FLOCI_ENDPOINT}. ההדרכה ממשיכה במצב סימולציה.`,
    },
  };
  const { dot, text } = map[status];
  return (
    <p className="mt-0.5 flex items-center gap-2 text-sm text-muted-foreground">
      <span className={cn('size-2 shrink-0 rounded-full', dot)} />
      <span>{text}</span>
    </p>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-4 flex gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-primary" />
      <div className="min-w-0 flex-1 space-y-2">{children}</div>
    </div>
  );
}

export function ToolToggle({
  tool,
  onChange,
}: {
  tool: CliTool;
  onChange: (tool: CliTool) => void;
}) {
  const options: { value: CliTool; label: string }[] = [
    { value: 'docker', label: 'דרך Docker (בלי התקנה)' },
    { value: 'aws', label: 'יש לי AWS CLI מותקן' },
  ];
  return (
    <div className="inline-flex rounded-lg border border-border p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
            tool === option.value
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const ACTIVITY_ICONS = {
  'bucket-created': PackagePlus,
  'object-uploaded': FileUp,
  'function-created': SquareFunction,
  'trigger-added': Zap,
  'role-created': UserCog,
  'inline-policy-saved': FileLock2,
  'instance-launched': Server,
} as const;

function ActivityTitle({ activity }: { activity: FlociActivity }) {
  const code = (text: string) => <bdi className="font-mono">{text}</bdi>;
  switch (activity.kind) {
    case 'bucket-created':
      return (
        <span>
          נוצר באקט {code(activity.bucket)} ב-<bdi>{activity.region}</bdi>
        </span>
      );
    case 'object-uploaded':
      return (
        <span>
          הועלה {code(activity.key)} אל {code(activity.bucket)}
        </span>
      );
    case 'function-created':
      return <span>נוצרה פונקציית Lambda {code(activity.name)}</span>;
    case 'trigger-added':
      return (
        <span>
          {code(activity.bucket)} מפעיל עכשיו את {code(activity.functionName)}
        </span>
      );
    case 'role-created':
      return <span>נוצר תפקיד IAM {code(activity.name)}</span>;
    case 'inline-policy-saved':
      return (
        <span>
          נשמרה מדיניות {code(activity.name)} בתפקיד {code(activity.role)}
        </span>
      );
    case 'instance-launched':
      return (
        <span>
          הושק שרת EC2 {code(activity.name || activity.instanceIds[0])}
        </span>
      );
  }
}

// What to tell the student before the commands, for activities where the
// commands alone don't explain what's going on.
function ActivityHint({ activity }: { activity: FlociActivity }) {
  if (activity.kind === 'function-created') {
    return (
      <p className="mt-1 text-xs text-muted-foreground">
        הפונקציה רצה בקונטיינר אמיתי. הבדיקה הראשונה (<bdi>Test</bdi>) יכולה
        לקחת עד דקה — Floci מוריד את סביבת ההרצה של <bdi>Node.js</bdi>.
      </p>
    );
  }
  if (activity.kind === 'instance-launched') {
    return (
      <p className="mt-1 text-xs text-muted-foreground">
        השרת הוא קונטיינר אמיתי ב-Docker שלכם. ההפעלה הראשונה יכולה לקחת דקה —
        Floci מוריד את האימג&apos; של מערכת ההפעלה.
      </p>
    );
  }
  if (activity.kind === 'trigger-added') {
    return (
      <p className="mt-1 text-xs text-muted-foreground">
        עכשיו העלו קובץ לבאקט — והפונקציה תרוץ לבד. צרו קובץ, העלו אותו, ואז ראו
        את האירוע בלוגים של הפונקציה (או בלשונית <bdi>Monitor</bdi> בהדרכה):
      </p>
    );
  }
  return null;
}

function ActivityItem({
  activity,
  tool,
}: {
  activity: FlociActivity;
  tool: CliTool;
}) {
  const Icon = ACTIVITY_ICONS[activity.kind];
  const warnings = activity.kind === 'bucket-created' ? activity.warnings : [];

  return (
    <li className="rounded-lg border border-border bg-background/40 p-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Icon className="size-4 shrink-0 text-[#20B2AA]" />
        <ActivityTitle activity={activity} />
      </p>
      <ActivityHint activity={activity} />
      <div className="mt-2 space-y-2">
        {verifySteps(activity).map((step) => {
          const text = 'aws' in step ? awsCommand(tool, step.aws) : step.shell;
          return <CommandLine key={text} text={text} />;
        })}
      </div>
      {warnings.length > 0 && (
        <details className="mt-2 text-xs text-muted-foreground">
          <summary className="cursor-pointer">
            חלק מההגדרות לא הוחלו ב-Floci
          </summary>
          <ul dir="ltr" className="mt-1 list-disc ps-5 font-mono">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function CommandLine({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked — the text is still selectable.
    }
  };

  return (
    <div
      dir="ltr"
      className="mt-2 flex items-start gap-2 rounded-lg border border-border bg-background px-3 py-2"
    >
      <code className="min-w-0 flex-1 font-mono text-xs break-all whitespace-pre-wrap text-foreground">
        {text}
      </code>
      <button
        type="button"
        onClick={copy}
        aria-label="Copy command"
        className="shrink-0 text-muted-foreground transition-colors hover:text-primary"
      >
        {copied ? (
          <Check className="size-4 text-[#20B2AA]" />
        ) : (
          <Copy className="size-4" />
        )}
      </button>
    </div>
  );
}
