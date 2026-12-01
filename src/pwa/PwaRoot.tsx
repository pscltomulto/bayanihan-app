import { useEffect, useRef } from 'react';
import { InstallSheet } from '@/components/install/InstallSheet';
import { UpdatePrompt } from '@/components/shell/UpdatePrompt';
import { usePwa } from './usePwa';

export function PwaRoot() {
  const { needRefresh, reload } = usePwa();
  const slot = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = slot.current;
    if (!needRefresh || !element || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty('--update-prompt-space', `${element.offsetHeight}px`);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--update-prompt-space');
    };
  }, [needRefresh]);

  return (
    <>
      <InstallSheet />
      <div
        ref={slot}
        role="status"
        className="pointer-events-none absolute inset-x-0 bottom-full pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] lg:pr-0 lg:pl-0"
      >
        {needRefresh && (
          <div className="mx-auto max-w-[600px] px-4 pb-4 lg:mx-0 lg:w-[30rem] lg:px-6 lg:pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <UpdatePrompt onReload={() => void reload()} />
          </div>
        )}
      </div>
    </>
  );
}
