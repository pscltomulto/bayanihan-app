import { useMutation } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useMemo, useState, type RefObject } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { RadioGroup } from 'radix-ui';
import { api } from '@/api/client';
import { isApiError, type ApiError } from '@/api/errors';
import { deadlineIn, formatCountdown, useCountdown } from '@/components/forms/useCountdown';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { dayMonth } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { rememberReport } from '@/trust/reported';
import type { Report, ReportReason, ReportType } from '@/trust/types';

export const sheetClass =
  'mx-auto max-w-[600px] gap-0 rounded-t-sheet border-t-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]';

const mainReasons: ReportReason[] = ['scam', 'harassment', 'prohibited', 'fake', 'spam'];
const moreReasons: ReportReason[] = ['unsafe', 'other'];
const secondary =
  'flex min-h-12 w-full items-center justify-center rounded-control border border-line bg-card text-[0.9375rem] font-bold text-fg';

export type ReportTarget = { type: ReportType; target: string; title: string; notTold: string };
export type Reported = { at: string; again: boolean };

export function Handle() {
  return <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />;
}

export type MenuItem = { label: string; onSelect: () => void; danger?: boolean };

export function MoreMenu({
  open,
  onOpenChange,
  title,
  items,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  items: MenuItem[];
  returnFocusTo?: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          if (!returnFocusTo?.current) return;
          event.preventDefault();
          returnFocusTo.current.focus();
        }}
        className={sheetClass}
      >
        <Handle />
        <SheetTitle className="m-0 text-[0.8125rem] font-bold text-muted wrap-anywhere">
          {title}
        </SheetTitle>
        <ul className="m-0 mt-1 mb-2 list-none p-0">
          {items.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                onClick={item.onSelect}
                className={cn(
                  'flex min-h-12 w-full items-center border-b border-line text-left text-[1rem] font-semibold',
                  item.danger ? 'text-bad-ink' : 'text-fg',
                )}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => onOpenChange(false)} className={secondary}>
          {t('report.cancel')}
        </button>
      </SheetContent>
    </Sheet>
  );
}

export function ReportSheet({
  report,
  onOpenChange,
  onSent,
  returnFocusTo,
}: {
  report: ReportTarget | null;
  onOpenChange: (open: boolean) => void;
  onSent: (reported: Reported) => void;
  returnFocusTo?: RefObject<HTMLElement | null>;
}) {
  return (
    <Sheet open={!!report} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          if (!returnFocusTo?.current) return;
          event.preventDefault();
          returnFocusTo.current.focus();
        }}
        className={cn(sheetClass, 'max-h-[92dvh] overflow-y-auto')}
      >
        {report && (
          <ReportForm
            key={`${report.type}:${report.target}`}
            report={report}
            onClose={() => onOpenChange(false)}
            onSent={onSent}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function ReportForm({
  report,
  onClose,
  onSent,
}: {
  report: ReportTarget;
  onClose: () => void;
  onSent: (reported: Reported) => void;
}) {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [more, setMore] = useState(false);
  const [details, setDetails] = useState('');
  const [missing, setMissing] = useState(false);
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const [failed, setFailed] = useState(false);
  const throttled = isApiError(refusal, 'TOO_MANY_REQUESTS') ? refusal : null;
  const until = useMemo(
    () => (throttled ? deadlineIn(throttled.retryAfter ?? 60) : null),
    [throttled],
  );
  const wait = useCountdown(until);

  const send = useMutation({
    mutationFn: async () => {
      let status = 0;
      const answer = await api<{ data: Report }>('/reports', {
        method: 'POST',
        body: {
          type: report.type,
          target: report.target,
          reason,
          ...(details.trim() ? { details: details.trim() } : {}),
        },
        onStatus: (code) => (status = code),
      });
      return { report: answer.data, again: status === 200 };
    },
    onSuccess: ({ report: sent, again }) => {
      rememberReport(report.type, report.target, sent.created_at);
      onSent({ at: sent.created_at, again });
      onClose();
    },
    onError: (error) => {
      if (isApiError(error) && error.kind === 'http') setRefusal(error);
      else setFailed(true);
    },
  });

  const gone = isApiError(refusal, 'VALIDATION_FAILED') && !!refusal.errors?.target;
  const suspended = isApiError(refusal, 'ACCOUNT_SUSPENDED');
  const reasons = more ? [...mainReasons, ...moreReasons] : mainReasons;

  const header = (
    <>
      <Handle />
      <SheetTitle className="m-0 text-[1.125rem] font-bold wrap-anywhere">
        {report.title}
      </SheetTitle>
      <SheetDescription className="m-0 mt-0.5 text-[0.875rem] text-muted">
        {t('report.private', { who: report.notTold })}
      </SheetDescription>
    </>
  );

  if (gone || suspended) {
    return (
      <>
        {header}
        <p role="alert" className="m-0 mt-3 rounded-card bg-soft px-3 py-2.5 text-[0.9375rem]">
          {gone ? t('report.gone') : t('report.suspended')}
        </p>
        <button type="button" onClick={onClose} className={cn(secondary, 'mt-3')}>
          {t('report.close')}
        </button>
      </>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!online || send.isPending || wait > 0) return;
        if (!reason) {
          setMissing(true);
          return;
        }
        setFailed(false);
        setRefusal(null);
        send.mutate();
      }}
    >
      {header}
      <fieldset
        className="m-0 mt-3 border-0 p-0"
        aria-describedby={missing ? 'report-reason-error' : undefined}
      >
        <legend className="mb-1.5 p-0 text-[0.875rem] font-semibold">{t('report.why')}</legend>
        <RadioGroup.Root
          value={reason ?? ''}
          onValueChange={(value) => (setReason(value as ReportReason), setMissing(false))}
          aria-label={t('report.why')}
          className="flex flex-wrap gap-2"
        >
          {reasons.map((value) => (
            <RadioGroup.Item
              key={value}
              value={value}
              className={cn(
                'min-h-11 rounded-full border px-3.5 text-[0.875rem] font-semibold',
                reason === value
                  ? 'border-pri bg-pri-soft text-pri-ink'
                  : 'border-line-strong bg-card text-fg',
              )}
            >
              {t(`report.reason.${value}`)}
            </RadioGroup.Item>
          ))}
          {!more && (
            <button
              type="button"
              onClick={() => setMore(true)}
              className="min-h-11 rounded-full px-3 text-[0.875rem] font-semibold text-pri-ink underline"
            >
              {t('report.more')}
            </button>
          )}
        </RadioGroup.Root>
        {missing && (
          <p
            id="report-reason-error"
            className="m-0 mt-1.5 text-[0.875rem] font-semibold text-bad-ink"
          >
            {t('report.pickReason')}
          </p>
        )}
      </fieldset>
      <label htmlFor="report-details" className="mt-3 block text-[0.875rem] font-semibold">
        {t('report.details')}
      </label>
      <textarea
        id="report-details"
        rows={3}
        maxLength={500}
        value={details}
        placeholder={t('report.detailsHint')}
        aria-describedby="report-details-note"
        onChange={(event) => setDetails(event.target.value)}
        className="mt-1 w-full rounded-control border border-line-strong bg-card px-3 py-2 text-[1rem]"
      />
      <p
        id="report-details-note"
        className="m-0 flex justify-between gap-3 text-[0.8125rem] text-muted"
      >
        <span className="tabular-nums">{t('report.counter', { n: details.length })}</span>
        <span>{t('report.onlyTeam')}</span>
      </p>
      {wait > 0 && (
        <p
          role="alert"
          className="m-0 mt-2 rounded-card bg-warn-soft px-3 py-2.5 text-[0.875rem] text-warn-ink"
        >
          <Trans
            i18nKey="report.tooMany"
            components={{
              time: <span className="font-semibold tabular-nums">{formatCountdown(wait)}</span>,
            }}
          />
        </p>
      )}
      {failed && (
        <p role="alert" className="m-0 mt-2 text-[0.875rem] font-semibold text-bad-ink">
          {t('report.failed')}
        </p>
      )}
      {refusal && !throttled && (
        <p role="alert" className="m-0 mt-2 text-[0.875rem] font-semibold text-bad-ink">
          {t('report.refused')}
        </p>
      )}
      {!online && <p className="m-0 mt-2 text-[0.875rem] text-muted">{t('report.offline')}</p>}
      <button
        type="submit"
        aria-disabled={!online || wait > 0 || undefined}
        disabled={send.isPending}
        className={cn(primaryButton, 'aria-disabled:opacity-50')}
      >
        {send.isPending ? t('report.sending') : t('report.send')}
      </button>
    </form>
  );
}

export function ReportedChip({ at }: { at: string }) {
  const { t } = useTranslation();
  return (
    <p className="m-0 mb-2 inline-flex rounded-full bg-soft px-3 py-1 text-[0.8125rem] font-semibold text-muted">
      {t('report.chip', { when: dayMonth(at) })}
    </p>
  );
}

export function reportToast(t: TFunction, sent: Reported) {
  return sent.again ? t('report.again', { when: dayMonth(sent.at) }) : t('report.thanks');
}
