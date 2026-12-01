import { useRef } from 'react';
import { BrandMark } from '@/components/shell/BrandMark';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useInstall } from '@/pwa/useInstall';

const button =
  'mt-2 flex min-h-12 w-full items-center justify-center rounded-control px-4 text-[0.9375rem] font-bold';

export function InstallSheet() {
  const { state, iosBrowser, sheetOpen, close, install } = useInstall();
  const ios = state === 'ios-steps';
  const returnFocusTo = useRef<HTMLElement | null>(null);

  return (
    <Sheet
      open={sheetOpen && (state === 'prompt' || ios)}
      onOpenChange={(open) => !open && close()}
    >
      <SheetContent
        side="bottom"
        showCloseButton={false}
        onOpenAutoFocus={() => {
          returnFocusTo.current = document.activeElement as HTMLElement | null;
        }}
        onCloseAutoFocus={(event) => {
          // Radix returns focus only to a Sheet trigger; this sheet opens from the Me row or after a
          // success, and the row is gone once the app is installed.
          event.preventDefault();
          const target = returnFocusTo.current;
          if (target?.isConnected) target.focus();
          else document.querySelector<HTMLElement>('main h1')?.focus();
        }}
        className="mx-auto max-w-[600px] gap-0 rounded-t-sheet border-t-0 px-5 pt-2 pb-[calc(1.75rem+env(safe-area-inset-bottom))] pr-[calc(1.25rem+env(safe-area-inset-right))] pl-[calc(1.25rem+env(safe-area-inset-left))] text-center"
      >
        <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />
        <BrandMark
          aria-hidden="true"
          width="64"
          height="64"
          className="mx-auto mt-2 size-16 flex-none rounded-[1rem]"
        />
        <SheetTitle className="mt-3 mb-1 text-[1.25rem] leading-tight font-bold text-balance">
          Add Bayanihan to your home screen
        </SheetTitle>
        {ios && iosBrowser === 'in-app' ? (
          <>
            <SheetDescription className="mb-2 text-[0.9375rem]">
              Open this page in Safari to install.
            </SheetDescription>
            <button type="button" onClick={close} className={`${button} bg-pri text-pri-fg`}>
              Got it
            </button>
          </>
        ) : ios ? (
          <>
            <SheetDescription className="sr-only">
              Three steps to add Bayanihan to your Home Screen.
            </SheetDescription>
            <ol className="mx-auto mt-1 mb-2 grid max-w-[22rem] list-decimal gap-1 pl-6 text-left text-[0.9375rem]">
              <li>
                {iosBrowser === 'safari'
                  ? 'Tap Share (the square with an arrow) in Safari’s toolbar.'
                  : 'Tap Share (the square with an arrow).'}
              </li>
              <li>
                Choose <strong>Add to Home Screen</strong>.
              </li>
              <li>Open Bayanihan from your Home Screen.</li>
            </ol>
            <button type="button" onClick={close} className={`${button} bg-pri text-pri-fg`}>
              Got it
            </button>
          </>
        ) : (
          <>
            <SheetDescription className="mb-2 text-[0.9375rem]">
              Opens in one tap, loads faster on mobile data, and you will see replies sooner.
            </SheetDescription>
            <button
              type="button"
              onClick={() => void install()}
              className={`${button} bg-pri text-pri-fg`}
            >
              Install app
            </button>
            <button type="button" onClick={close} className={`${button} text-fg`}>
              Not now
            </button>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
