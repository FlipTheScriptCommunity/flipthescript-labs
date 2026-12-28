import { Suspense } from 'react';
import { CodespaceLauncher } from '@/components/labs/codespace-launcher';
import { getCodespaceUrl, type LabCodespace } from '@/data/tracks';

const codespaceSteps = [
  'מתחברים עם GitHub. אם אין לכם חשבון, אפשר לפתוח אחד בחינם באותו מסך.',
  'לוחצים על "פתיחת המעבדה", ובחלון החדש על Create codespace.',
  'אחרי כמה דקות נפתחת סביבת עבודה בדפדפן. פס התקדמות בטרמינל מראה מתי AWS המדומה מוכן.',
  'כשהפס מגיע ל-100%, מקלידים lab show ומתחילים. lab check בודק כל אתגר.',
];

interface CodespaceLabProps {
  /** Lab page path, to come back to after GitHub sign-in. */
  returnTo: string;
  codespace: LabCodespace;
}

/** The body of a lab that runs in GitHub Codespaces: launcher, steps, challenges. */
export function CodespaceLab({ returnTo, codespace }: CodespaceLabProps) {
  return (
    <section className="mx-auto max-w-3xl space-y-8 px-6 pb-16">
      <div className="rounded-xl border border-primary/40 bg-card p-6 text-center sm:p-8">
        <Suspense
          fallback={
            <div className="mx-auto h-11 w-56 animate-pulse rounded-lg bg-muted" />
          }
        >
          <CodespaceLauncher
            returnTo={returnTo}
            codespaceUrl={getCodespaceUrl(codespace)}
          />
        </Suspense>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-lg font-bold">איך זה עובד</h2>
          <ol className="mt-4 list-decimal space-y-2 ps-5 text-sm text-muted-foreground">
            {codespaceSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>

        <div className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-lg font-bold">האתגרים</h2>
          <ol className="mt-4 list-decimal space-y-2 ps-5 text-sm text-muted-foreground">
            {codespace.challenges.map((challenge) => (
              <li key={challenge}>{challenge}</li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
