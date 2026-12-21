import { useMutation, type QueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@/api/errors';
import { signOut } from '@/auth/signOut';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Alert } from '@/components/forms/FormAlert';
import {
  deadlineIn,
  formatCountdown,
  useCountdown,
  type Deadline,
} from '@/components/forms/useCountdown';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';

// One dialog for both: this phone (DELETE /auth/token) and every phone (POST /auth/tokens/revoke-all).
export function SignOutDialog({
  open,
  onOpenChange,
  client,
  everywhere = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client: QueryClient;
  everywhere?: boolean;
}) {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  const [refusal, setRefusal] = useState<Deadline | null>(null);
  const wait = useCountdown(refusal);
  const send = useMutation({
    networkMode: 'always',
    mutationFn: () => signOut(client, { everywhere }),
    onError: (error) => {
      if (isApiError(error) && error.status === 429) setRefusal(deadlineIn(error.retryAfter ?? 60));
    },
  });

  const problem = !online
    ? t('signOut.offline')
    : wait > 0
      ? t('signOut.tooMany', { time: formatCountdown(wait) })
      : send.isError && !(isApiError(send.error) && send.error.status === 429)
        ? t('signOut.failed')
        : null;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) send.reset();
        onOpenChange(next);
      }}
      title={everywhere ? t('devices.everywhereTitle') : t('signOut.title')}
      confirm={everywhere ? t('devices.everywhere') : t('signOut.confirm')}
      cancel={t('signOut.cancel')}
      busy={send.isPending}
      disabled={!online || wait > 0 || send.isPending}
      error={problem && <Alert className="mt-3">{problem}</Alert>}
      onConfirm={() => send.mutate()}
    >
      <p className="m-0">{everywhere ? t('devices.everywhereText') : t('signOut.text')}</p>
    </ConfirmDialog>
  );
}
