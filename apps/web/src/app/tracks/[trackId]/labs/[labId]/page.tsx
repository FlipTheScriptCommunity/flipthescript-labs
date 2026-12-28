import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteHeader } from '@/components/marketing/site-header';
import { SiteFooter } from '@/components/marketing/site-footer';
import { CodespaceLab } from '@/components/labs/codespace-lab';
import { LabWorkspace } from '@/components/labs/lab-workspace';
import { getLabById, getTrackById } from '@/data/tracks';

interface LabPageProps {
  params: Promise<{ trackId: string; labId: string }>;
}

export default async function LabPage({ params }: LabPageProps) {
  const { trackId, labId } = await params;
  const track = getTrackById(trackId);
  const lab = getLabById(trackId, labId);

  if (!track || !lab) {
    notFound();
  }

  const flociIntro = track.setup.find((guide) => guide.id === 'floci-intro');

  return (
    <>
      <SiteHeader />
      <main>
        <section className="mx-auto max-w-4xl px-6 pt-14 pb-8 text-center">
          <Link
            href={`/tracks/${track.id}`}
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            ← {track.title}
          </Link>

          <p className="mt-4 text-sm font-bold text-primary">מעבדה</p>
          <h1 className="mt-1 text-4xl font-black text-balance sm:text-5xl">
            {lab.title}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-muted-foreground text-balance">
            {lab.summary}
          </p>
        </section>

        {lab.about && lab.about.length > 0 && (
          <section className="mx-auto max-w-3xl px-6 pb-10">
            <div className="rounded-xl border border-border bg-card p-6 sm:p-8">
              <h2 className="text-xl font-bold">על המעבדה</h2>
              <div className="mt-4 space-y-4">
                {lab.about.map((paragraph) => (
                  <p key={paragraph} className="text-muted-foreground">
                    {paragraph}
                  </p>
                ))}
                {flociIntro && !lab.codespace && (
                  <p className="text-sm text-muted-foreground">
                    צריך את Floci רץ במחשב.{' '}
                    <Link
                      href={`/tracks/${track.id}/guides/${flociIntro.id}`}
                      className="text-[#2A8BF2] hover:underline"
                    >
                      עוד לא הקמתם? להדרכת ההכנה
                    </Link>
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {lab.codespace ? (
          <CodespaceLab
            returnTo={`/tracks/${track.id}/labs/${lab.id}`}
            codespace={lab.codespace}
          />
        ) : (
          <section className="mx-auto max-w-[1600px] px-6 pb-16">
            <LabWorkspace
              labId={lab.id}
              title={lab.title}
              consoles={lab.consoles}
            />
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
