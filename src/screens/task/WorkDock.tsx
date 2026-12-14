import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import type { ToastState } from '@/components/shell/Toast';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { ConfirmDock } from './Checking';
import { StartSheet } from './StartSheet';
import type { PartyTask } from './WorkView';

const dockClass =
  'sticky bottom-0 z-10 -mx-4 mt-4 border-t border-line bg-bg/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none';

// The one action the status asks of this side, docked above the tab bar.
export function WorkDock({ task, other }: { task: PartyTask; other: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const [starting, setStarting] = useState(false);
  const worker = task.my_role === 'worker';

  if (worker && task.status === 'assigned') {
    return (
      <div className={dockClass}>
        <button
          type="button"
          className={primaryButton}
          disabled={!online}
          onClick={() => setStarting(true)}
        >
          {t('start.open')}
        </button>
        <p className="m-0 mt-1.5 text-center text-[0.8125rem] text-muted">
          {online ? t('work.assignedWorker', { name: other }) : t('work.needsConnection')}
        </p>
        <StartSheet
          task={task}
          other={other}
          open={starting}
          onOpenChange={setStarting}
          onStarted={() => {
            setStarting(false);
            const toast: ToastState = { toast: t('start.started', { name: other }) };
            void navigate('.', { replace: true, state: toast });
          }}
        />
      </div>
    );
  }
  if (worker && task.status === 'in_progress') {
    return (
      <div className={dockClass}>
        <Link to={`/tasks/${task.ulid}/proof`} className={primaryButton}>
          {t('proof.open')}
        </Link>
        <p className="m-0 mt-1.5 text-center text-[0.8125rem] text-muted">
          {online ? t('proof.openNote', { name: other }) : t('work.needsConnection')}
        </p>
      </div>
    );
  }
  if (!worker && task.status === 'proof_submitted') {
    return (
      <div className={dockClass}>
        <ConfirmDock task={task} other={other} />
      </div>
    );
  }
  return null;
}
