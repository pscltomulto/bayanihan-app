import { InstallSheet } from '@/components/install/InstallSheet';
import { UpdatePrompt } from '@/components/shell/UpdatePrompt';
import { usePwa } from './usePwa';

export function PwaRoot() {
  const { needRefresh, reload } = usePwa();

  return (
    <>
      <InstallSheet />
      <div
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-20 pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] lg:right-auto lg:bottom-6 lg:left-[calc(6rem+env(safe-area-inset-left))] lg:pr-0 lg:pl-0"
      >
        {needRefresh && (
          <div className="mx-auto max-w-[600px] px-4 lg:w-[30rem] lg:px-6">
            <UpdatePrompt onReload={() => void reload()} />
          </div>
        )}
      </div>
    </>
  );
}
