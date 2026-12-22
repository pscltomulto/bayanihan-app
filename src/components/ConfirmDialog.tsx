import type { ReactNode } from 'react';
import { AlertDialog } from 'radix-ui';
import { LoaderCircle } from 'lucide-react';
import { useReturnFocus } from '@/components/ui/return-focus';
import { cn } from '@/lib/utils';

const tones = {
  bad: 'bg-bad text-bad-fg',
  pri: 'bg-pri text-pri-fg',
};

// The answer to a confirm stays in the dialog until it is done, so a slow answer or a refusal
// is read where the tap was made; the dialog closes only on success or Cancel.
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  children,
  confirm,
  cancel,
  tone = 'bad',
  busy = false,
  disabled = false,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  confirm: string;
  cancel?: string;
  tone?: keyof typeof tones;
  busy?: boolean;
  disabled?: boolean;
  error?: ReactNode;
  onConfirm: () => void;
}) {
  const focus = useReturnFocus();
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-scrim" />
        <AlertDialog.Content
          {...focus}
          className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[400px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-sheet bg-card p-5 text-fg shadow-soft"
        >
          <AlertDialog.Title className="m-0 text-[1.125rem] font-bold">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="mt-2 text-[0.9375rem]">{children}</div>
          </AlertDialog.Description>
          <div role="alert">{error}</div>
          <div className="mt-4 grid gap-2">
            <button
              type="button"
              onClick={onConfirm}
              disabled={disabled}
              aria-busy={busy || undefined}
              className={cn(
                'flex min-h-12 items-center justify-center gap-2 rounded-control px-4 text-[0.9375rem] font-bold disabled:opacity-50',
                tones[tone],
              )}
            >
              {busy && <LoaderCircle size={18} aria-hidden="true" className="animate-spin" />}
              {confirm}
            </button>
            {cancel && (
              <AlertDialog.Cancel
                disabled={busy}
                className="flex min-h-12 items-center justify-center rounded-control border border-line bg-card px-4 text-[0.9375rem] font-bold text-fg disabled:opacity-50"
              >
                {cancel}
              </AlertDialog.Cancel>
            )}
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
