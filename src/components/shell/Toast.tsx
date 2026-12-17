import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';

export type ToastAction = { label: string; to: string; state?: unknown };
export type ToastState = { toast?: string; toastAction?: ToastAction };

type Shown = { key: string; message: string; action?: ToastAction };

// A short note carried by a navigation, e.g. "Saved on this phone" after closing the post form.
export function Toast() {
  const location = useLocation();
  const state = location.state as ToastState | null;
  const message = state?.toast ?? null;
  const [shown, setShown] = useState<Shown | null>(null);
  if (message && shown?.key !== location.key) {
    setShown({ key: location.key, message, action: state?.toastAction });
  }

  useEffect(() => {
    if (!shown) return;
    // A toast with a way back stays long enough to reach for it.
    const timer = setTimeout(() => setShown(null), shown.action ? 10_000 : 5000);
    return () => clearTimeout(timer);
  }, [shown]);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 lg:bottom-6"
    >
      {shown && (
        <p className="m-0 flex max-w-[420px] items-center gap-3 rounded-card bg-fg px-4 py-3 text-[0.875rem] font-semibold text-bg shadow-soft">
          <span>{shown.message}</span>
          {shown.action && (
            <Link
              to={shown.action.to}
              state={shown.action.state}
              className="pointer-events-auto -my-2 inline-flex min-h-11 flex-none items-center font-bold text-bg underline"
            >
              {shown.action.label}
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
