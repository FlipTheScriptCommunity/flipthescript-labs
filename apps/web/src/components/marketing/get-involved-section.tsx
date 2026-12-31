import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { JoinFormDialog } from '@/components/marketing/join-form-dialog';

export function GetInvolvedSection() {
  return (
    <section id="get-involved" className="px-6 py-20">
      <div className="mx-auto max-w-3xl rounded-2xl border border-border bg-card px-8 py-12 text-center">
        <h2 className="text-3xl font-black sm:text-4xl">רוצים להצטרף?</h2>
        <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
          אפשר לבוא ללמוד, ואפשר גם לבנות איתנו ולשתף ממה שאתם יודעים.
        </p>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href="/tracks"
            className={cn(
              buttonVariants({ size: 'lg' }),
              'px-6 text-base font-extrabold',
            )}
          >
            להתחיל ללמוד
          </Link>
          {/* The join form, not GitHub: contributors talk to us before coding. */}
          <JoinFormDialog />
        </div>
      </div>
    </section>
  );
}
