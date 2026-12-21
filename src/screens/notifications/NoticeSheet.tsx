import { Megaphone } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { Notice } from '@/notifications/types';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { Handle, sheetClass } from '@/screens/trust/Report';
import { clock } from '@/lib/format';
import { weekdayDate } from '@/tasks/format';
import { useNoticeText } from './useNoticeText';

const outline =
  'mt-2 flex min-h-12 w-full items-center justify-center rounded-control border border-line bg-card text-[0.9375rem] font-bold text-fg';

// new_sign_in and account_warning have nothing to open, so their full text shows here with one action.
export function NoticeSheet({
  notice,
  onClose,
  onSignOutEverywhere,
}: {
  notice: Notice | null;
  onClose: () => void;
  onSignOutEverywhere: () => void;
}) {
  const { t } = useTranslation();
  const text = useNoticeText();
  const shown = notice && text(notice);
  // The API puts the device's name at the end of the body; the rest is what the sheet already says.
  const device =
    notice?.kind === 'new_sign_in' ? (/Device: .+$/.exec(notice.body ?? '')?.[0] ?? null) : null;
  return (
    <Sheet open={notice !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" showCloseButton={false} className={sheetClass}>
        <Handle />
        {notice && shown && (
          <>
            <SheetTitle className="m-0 text-[1.125rem] font-bold">{shown.heading}</SheetTitle>
            <p className="m-0 mt-1 text-[0.8125rem] text-muted">
              {weekdayDate(notice.created_at)}, {clock(notice.created_at)}
              {device && (
                <>
                  {' · '}
                  <span lang={shown.bodyLang}>{device}</span>
                </>
              )}
            </p>
            {notice.kind === 'account_warning' ? (
              <>
                <SheetDescription asChild>
                  <div className="m-0 mt-3 rounded-card bg-soft p-3 text-[0.9375rem] text-fg">
                    <p className="m-0 mb-1 flex items-center gap-1.5 text-[0.8125rem] font-bold text-muted">
                      <Megaphone size={14} aria-hidden="true" />
                      {t('notices.from')}
                    </p>
                    <p className="m-0" lang={shown.bodyLang}>
                      {notice.body}
                    </p>
                  </div>
                </SheetDescription>
                <p className="m-0 mt-3 text-[0.875rem] text-muted">
                  <Trans
                    i18nKey="notices.questions"
                    components={{
                      help: <Link to="/me/help" className="font-bold text-pri-ink underline" />,
                    }}
                  />
                </p>
                <button type="button" className={cn(primaryButton, 'mt-4')} onClick={onClose}>
                  {t('notices.ok')}
                </button>
              </>
            ) : (
              <>
                <SheetDescription asChild>
                  <div className="mt-3 text-[0.9375rem] text-fg">
                    {!device && notice.body && (
                      <p className="m-0 mb-2" lang={shown.bodyLang}>
                        {notice.body}
                      </p>
                    )}
                    <p className="m-0">{t('notices.signInText')}</p>
                  </div>
                </SheetDescription>
                <button
                  type="button"
                  className={cn(primaryButton, 'mt-4 bg-bad text-bad-fg')}
                  onClick={onSignOutEverywhere}
                >
                  {t('notices.signOutEverywhere')}
                </button>
                <button type="button" className={outline} onClick={onClose}>
                  {t('notices.itWasMe')}
                </button>
              </>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
