'use client';

import { Dialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';

const FORM_ID = 'WJPj4v';

/**
 * "Build with us" button: opens the Tally join form in a dialog on the page.
 * A plain iframe, so no third-party script runs on the site, and nothing is
 * requested from Tally until the dialog opens.
 */
export function JoinFormDialog() {
  return (
    // A click outside must not close it: that would lose a half-filled form.
    <Dialog.Root disablePointerDismissal>
      <Dialog.Trigger
        render={
          <Button size="lg" variant="secondary" className="px-6 text-base" />
        }
      >
        לבנות איתנו
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/70" />
        <Dialog.Popup className="fixed inset-3 z-50 m-auto flex max-h-[720px] max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-card outline-none">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
            <Dialog.Title className="text-lg font-bold">
              לבנות איתנו
            </Dialog.Title>
            <Dialog.Close
              render={
                <Button variant="ghost" size="icon" aria-label="סגירת הטופס" />
              }
            >
              <X />
            </Dialog.Close>
          </div>
          <iframe
            src={`https://tally.so/embed/${FORM_ID}`}
            title="טופס הצטרפות לבניית FlipTheScript Labs"
            className="min-h-0 w-full flex-1 bg-white"
          />
          <p className="border-t border-border px-5 py-2 text-center text-xs text-muted-foreground">
            הטופס לא נטען?{' '}
            <a
              href={`https://tally.so/r/${FORM_ID}`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-foreground"
            >
              פתחו אותו בכרטיסייה חדשה
            </a>
          </p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
