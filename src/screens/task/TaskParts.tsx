import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { points } from '@/tasks/format';
import type { TaskPhoto } from '@/tasks/types';

function Photo({
  url,
  className,
  onBroken,
}: {
  url: string;
  className?: string;
  onBroken?: () => void;
}) {
  const { t } = useTranslation();
  const [broken, setBroken] = useState(false);
  if (broken) {
    return (
      <span
        className={cn(
          'grid place-items-center gap-1 bg-soft p-2 text-center text-[0.75rem] text-muted',
          className,
        )}
      >
        <ImageOff size={20} aria-hidden="true" />
        {t('detail.photoBroken')}
      </span>
    );
  }
  return (
    <img
      src={url}
      alt=""
      onError={() => {
        setBroken(true);
        onBroken?.();
      }}
      className={cn('object-cover', className)}
    />
  );
}

export function Photos({
  photos,
  label = 'detail.photo',
  onBroken,
}: {
  photos: TaskPhoto[];
  label?: 'detail.photo' | 'applicant.photo';
  onBroken?: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const count = photos.length;
  const current = open === null ? null : photos[open];

  return (
    <>
      <ul className="m-0 mb-3 flex list-none gap-2 overflow-x-auto p-0">
        {photos.map((photo, index) => (
          <li key={photo.url} className="flex-none">
            <button
              type="button"
              aria-label={t(label, { n: index + 1, count })}
              onClick={(event) => {
                opener.current = event.currentTarget;
                setOpen(index);
              }}
              className="block size-24 overflow-hidden rounded-control"
            >
              <Photo url={photo.url} className="size-24" onBroken={onBroken} />
            </button>
          </li>
        ))}
      </ul>
      <Dialog.Root open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[#000000]/90" />
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              opener.current?.focus();
            }}
            className="fixed inset-0 z-50 flex flex-col text-[#FFFFFF]"
          >
            <div className="flex min-h-14 items-center gap-1 px-2 pt-[env(safe-area-inset-top)]">
              <Dialog.Close
                aria-label={t('detail.closePhoto')}
                className="grid size-11 place-items-center rounded-full"
              >
                <X size={24} aria-hidden="true" />
              </Dialog.Close>
              <Dialog.Title className="m-0 text-[1rem] font-semibold">
                {open !== null && t(label, { n: open + 1, count })}
              </Dialog.Title>
            </div>
            <div className="relative grid min-h-0 flex-1 place-items-center px-2">
              {current && (
                <Photo
                  key={current.url}
                  url={current.url}
                  onBroken={onBroken}
                  className="max-h-full max-w-full rounded-control object-contain"
                />
              )}
              {count > 1 && open !== null && (
                <>
                  <button
                    type="button"
                    aria-label={t('detail.previous')}
                    disabled={open === 0}
                    onClick={() => setOpen(open - 1)}
                    className="absolute left-2 grid size-11 place-items-center rounded-full bg-[#000000]/60 disabled:opacity-30"
                  >
                    <ChevronLeft size={24} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={t('detail.next')}
                    disabled={open === count - 1}
                    onClick={() => setOpen(open + 1)}
                    className="absolute right-2 grid size-11 place-items-center rounded-full bg-[#000000]/60 disabled:opacity-30"
                  >
                    <ChevronRight size={24} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
            <p className="m-0 px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-center text-[0.875rem]">
              {t('detail.photoNote')}
            </p>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

const sheetClass =
  'mx-auto max-w-[600px] gap-0 rounded-t-sheet border-t-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]';

function Handle() {
  return <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />;
}

export function FeeSheet({
  open,
  onOpenChange,
  offer,
  fee,
  receive,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  offer: number;
  fee: number;
  receive: number;
  returnFocusTo: React.RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const row = 'flex items-center justify-between gap-3 py-2 text-[0.9375rem]';
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo.current?.focus();
        }}
        className={sheetClass}
      >
        <Handle />
        <SheetTitle className="m-0 text-[1.125rem] font-bold">{t('detail.feeTitle')}</SheetTitle>
        <p className="mt-2 mb-2 text-[0.9375rem] text-fg">{t('detail.feeBody')}</p>
        <dl className="m-0 border-y border-line tabular-nums">
          <div className={row}>
            <dt>{t('detail.feeOffer')}</dt>
            <dd className="m-0 font-semibold">{points(offer)} pts</dd>
          </div>
          <div className={row}>
            <dt>{t('detail.feeFee')}</dt>
            <dd className="m-0 font-semibold">−{points(fee)} pts</dd>
          </div>
          <div className={cn(row, 'border-t border-line font-bold')}>
            <dt>{t('detail.feeReceive')}</dt>
            <dd className="m-0 text-pri-ink">
              {points(receive)} pts · ₱{points(receive)}
            </dd>
          </div>
        </dl>
        <p className="mt-2 mb-1 text-[0.8125rem] text-muted">{t('detail.feeNote')}</p>
        <button type="button" onClick={() => onOpenChange(false)} className={primaryButton}>
          {t('detail.gotIt')}
        </button>
      </SheetContent>
    </Sheet>
  );
}

export function ReportSheet({
  open,
  onOpenChange,
  returnFocusTo,
  title,
  label,
  note,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusTo: React.RefObject<HTMLElement | null>;
  title: string;
  label: string;
  note: string;
}) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo.current?.focus();
        }}
        className={sheetClass}
      >
        <Handle />
        <SheetTitle className="m-0 text-[0.8125rem] font-bold text-muted">{title}</SheetTitle>
        <p className="mt-2 mb-0 text-[1rem] font-semibold text-fg">{label}</p>
        <p className="mt-1 mb-2 text-[0.875rem] text-muted">{note}</p>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="flex min-h-12 w-full items-center justify-center rounded-control border border-line bg-card text-[0.9375rem] font-bold text-fg"
        >
          {t('detail.cancel')}
        </button>
      </SheetContent>
    </Sheet>
  );
}
