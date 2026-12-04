import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';

export type ToastState = { toast?: string };

// A short note carried by a navigation, e.g. "Saved on this phone" after closing the post form.
export function Toast() {
  const location = useLocation();
  const message = (location.state as ToastState | null)?.toast ?? null;
  const [shown, setShown] = useState<{ key: string; message: string } | null>(null);
  if (message && shown?.key !== location.key) setShown({ key: location.key, message });

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(null), 5000);
    return () => clearTimeout(timer);
  }, [shown]);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 lg:bottom-6"
    >
      {shown && (
        <p className="m-0 max-w-[420px] rounded-card bg-fg px-4 py-3 text-[0.875rem] font-semibold text-bg shadow-soft">
          {shown.message}
        </p>
      )}
    </div>
  );
}
