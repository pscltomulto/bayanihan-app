import { ChevronRight, Download } from 'lucide-react';
import { useInstall } from '@/pwa/useInstall';
import { Placeholder } from './Placeholder';

export default function MeScreen() {
  const { state, open } = useInstall();
  const canInstall = state === 'prompt' || state === 'ios-steps';

  return (
    <>
      <Placeholder />
      {canInstall && (
        <ul className="mx-4 mt-4 mb-3 list-none overflow-hidden rounded-card border border-line bg-card p-0 lg:mx-6">
          <li>
            <button
              type="button"
              onClick={open}
              className="flex min-h-14 w-full items-center gap-3 px-3 text-left text-fg"
            >
              <Download size={20} aria-hidden="true" className="flex-none text-muted" />
              <span className="flex-1 font-medium">Install app</span>
              <ChevronRight size={18} aria-hidden="true" className="flex-none text-muted" />
            </button>
          </li>
        </ul>
      )}
    </>
  );
}
