import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteHeader } from '@/components/marketing/site-header';
import { SiteFooter } from '@/components/marketing/site-footer';
import { getTrackById, type Guide, type Lab } from '@/data/tracks';

interface TrackPageProps {
  params: Promise<{ trackId: string }>;
}

const cardClassName =
  'rounded-xl border border-border bg-card p-6 transition-colors hover:border-primary';

function GuideGrid({ trackId, guides }: { trackId: string; guides: Guide[] }) {
  return (
    <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {guides.map((guide) => (
        <Link
          key={guide.id}
          href={`/tracks/${trackId}/guides/${guide.id}`}
          className={cardClassName}
        >
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-lg font-bold">{guide.title}</h3>
            {/* Same condition as the guide page's "coming soon" placeholder. */}
            {!guide.embedPath && (
              <span className="shrink-0 rounded-full border border-primary px-2.5 py-0.5 text-xs font-bold text-primary">
                בקרוב
              </span>
            )}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{guide.summary}</p>
        </Link>
      ))}
    </div>
  );
}

function LabGrid({ trackId, labs }: { trackId: string; labs: Lab[] }) {
  return (
    <div className="mt-6 grid gap-6 sm:grid-cols-2">
      {labs.map((lab) => (
        <Link
          key={lab.id}
          href={`/tracks/${trackId}/labs/${lab.id}`}
          className={cardClassName}
        >
          <p className="text-xs font-bold text-primary">
            {(lab.codespace?.services ?? lab.consoles.map((c) => c.label)).join(
              ' + ',
            )}
          </p>
          <h3 className="mt-1 text-lg font-bold">{lab.title}</h3>
          <p className="mt-2 text-sm text-muted-foreground">{lab.summary}</p>
        </Link>
      ))}
    </div>
  );
}

export default async function TrackPage({ params }: TrackPageProps) {
  const { trackId } = await params;
  const track = getTrackById(trackId);

  if (!track) {
    notFound();
  }

  return (
    <>
      <SiteHeader />
      <main>
        <section className="mx-auto max-w-4xl px-6 pt-20 pb-8 text-center">
          <h1 className="text-4xl font-black text-balance sm:text-5xl">
            {track.title}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-muted-foreground text-balance">
            {track.description}
          </p>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-8">
          <h2 className="text-xl font-bold">הדרכות</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            לומדים כל נושא צעד אחר צעד, בהדרכות אינטראקטיביות.
          </p>
          <GuideGrid trackId={track.id} guides={track.guides} />
        </section>

        {track.setup.length > 0 && (
          <section className="mx-auto max-w-6xl px-6 py-8">
            <h2 className="text-xl font-bold">הכנת סביבה</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              מקימים סביבת AWS מקומית על המחשב, לקראת המעבדות.
            </p>
            <GuideGrid trackId={track.id} guides={track.setup} />
          </section>
        )}

        <section className="mx-auto max-w-6xl px-6 pt-8 pb-16">
          <h2 className="text-xl font-bold">מעבדות</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            אתגרים שמחברים כמה נושאים יחד, בסביבה מקומית, עם בדיקה אוטומטית של
            הפתרון.
          </p>
          {track.labs.length > 0 ? (
            <LabGrid trackId={track.id} labs={track.labs} />
          ) : (
            <div className="mt-6 rounded-xl border border-dashed border-border p-6 text-center">
              <p className="text-lg font-bold text-primary">בקרוב</p>
            </div>
          )}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
