import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function HeroSection() {
  return (
    <section className="mx-auto max-w-4xl px-6 pt-20 pb-16 text-center">
      <p className="text-sm font-bold tracking-wide text-secondary uppercase">
        קהילת FlipTheScript
      </p>

      <h1 className="mt-4 text-4xl font-black text-balance sm:text-5xl md:text-6xl">
        לומדים <span className="text-primary">DevOps</span> וגם{' '}
        <span className="text-secondary">AWS</span> דרך עשייה
      </h1>

      <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground text-balance">
        הדרכות ומעבדות בחינם, שאנשים מהקהילה כותבים בשביל מי שרוצה להיכנס לעולם
        הענן. מתרגלים בסביבת AWS מדומה, טועים בלי לשבור כלום ולומדים תוך כדי.
      </p>

      <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <a
          href="#offerings"
          className={cn(
            buttonVariants({ size: 'lg' }),
            'px-6 text-base font-extrabold',
          )}
        >
          יוצאים לדרך!
        </a>
        <a
          href="#mission"
          className={cn(
            buttonVariants({ size: 'lg', variant: 'outline' }),
            'px-6 text-base',
          )}
        >
          למי זה מתאים?
        </a>
      </div>

      <div className="gradient-divider mt-16" />
    </section>
  );
}
