import { AlertDialog } from 'radix-ui';
import { useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { clock } from '@/lib/format';
import { primaryButton } from '@/screens/auth/AuthScreen';
import type { Draft } from '@/post/draft';
import { points } from '@/tasks/format';

const outline =
  'mt-2 flex min-h-12 w-full items-center justify-center rounded-control border border-line bg-card px-4 text-[0.9375rem] font-bold text-fg';

function savedWhen(at: number) {
  const today = new Date().toDateString() === new Date(at).toDateString();
  return today
    ? `today ${clock(at)}`
    : new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function ResumeSheet({
  draft,
  category,
  onContinue,
  onDiscard,
  returnFocusTo,
}: {
  draft: Draft;
  category: string | null;
  onContinue: () => void;
  onDiscard: () => void;
  // The sheet opens by itself, so there is no trigger to hand focus back to.
  returnFocusTo: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const leaving = useRef(false);
  const toStep = (event: Event) => {
    event.preventDefault();
    if (leaving.current) returnFocusTo.current?.focus();
  };
  const leave = (then: () => void) => () => {
    leaving.current = true;
    then();
  };
  const step = draft.step === 'review' ? 3 : draft.step;
  const summary = [
    category,
    draft.points ? `${points(draft.points)} pts` : null,
    t('post.resume.saved', { when: savedWhen(draft.savedAt) }),
    t('post.resume.step', { step }),
  ]
    .filter(Boolean)
    .join(' · ');
  const title = draft.title.trim() || t('post.resume.untitled');
  // Discarding would drop the key that keeps a retry from posting twice, so only Continue is offered.
  const maybePosted = draft.attempt === 'sending' || draft.attempt === 'unconfirmed';

  return (
    <>
      <Sheet open={!confirming} onOpenChange={() => undefined}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
          onCloseAutoFocus={toStep}
          className="mx-auto max-w-[600px] gap-0 rounded-t-sheet border-t-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]"
        >
          <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />
          <SheetTitle className="m-0 text-[1.125rem] font-bold">
            {t('post.resume.title')}
          </SheetTitle>
          <p className="m-0 mt-2 text-[1rem] font-semibold wrap-anywhere">{title}</p>
          <p className="m-0 mt-1 text-[0.875rem] text-muted">{summary}</p>
          {maybePosted && (
            <p className="m-0 mt-3 rounded-control bg-soft px-3 py-2 text-[0.875rem]">
              {t('post.resume.maybePosted')}
            </p>
          )}
          <button type="button" onClick={leave(onContinue)} className={primaryButton}>
            {t('post.resume.continue')}
          </button>
          {!maybePosted && (
            <button type="button" onClick={() => setConfirming(true)} className={outline}>
              {t('post.resume.new')}
            </button>
          )}
        </SheetContent>
      </Sheet>
      <AlertDialog.Root open={confirming} onOpenChange={setConfirming}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-scrim" />
          <AlertDialog.Content
            onCloseAutoFocus={toStep}
            className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-[400px] -translate-x-1/2 -translate-y-1/2 rounded-sheet bg-card p-5 text-fg shadow-soft"
          >
            <AlertDialog.Title className="m-0 text-[1.125rem] font-bold">
              {t('post.resume.discardTitle')}
            </AlertDialog.Title>
            <AlertDialog.Description className="mt-2 mb-0 text-[0.9375rem]">
              {t('post.resume.discardBody', { title })}
            </AlertDialog.Description>
            <div className="mt-4 grid gap-2">
              <AlertDialog.Action
                onClick={leave(onDiscard)}
                className="flex min-h-12 items-center justify-center rounded-control bg-bad px-4 text-[0.9375rem] font-bold text-bad-fg"
              >
                {t('post.resume.discard')}
              </AlertDialog.Action>
              <AlertDialog.Cancel className="flex min-h-12 items-center justify-center rounded-control border border-line bg-card px-4 text-[0.9375rem] font-bold text-fg">
                {t('post.resume.keep')}
              </AlertDialog.Cancel>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}
