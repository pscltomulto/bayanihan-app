import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { sentAt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { primaryButton } from '@/screens/auth/AuthScreen';
import type { PartyTask } from '@/screens/task/WorkView';
import { firstName } from '@/tasks/format';
import { Handle, sheetClass, type ReportTarget } from './Report';

const outline =
  'flex min-h-12 w-full items-center justify-center rounded-control border border-line bg-card text-[0.9375rem] font-bold text-fg';

// The worker can't hold the points; this sheet says so and routes him to chat or a report (U6 D12).
export function SomethingWrong({
  task,
  open,
  onOpenChange,
  onReport,
}: {
  task: PartyTask;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReport: (report: ReportTarget) => void;
}) {
  const { t } = useTranslation();
  const name = firstName(task.poster?.display_name);
  const pick = (report: ReportTarget) => {
    onOpenChange(false);
    onReport(report);
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" showCloseButton={false} className={sheetClass}>
        <Handle />
        <SheetTitle className="m-0 text-[1.125rem] font-bold">{t('wrong.title')}</SheetTitle>
        <SheetDescription className="m-0 mt-1 text-[0.9375rem] text-fg">
          {task.status === 'proof_submitted' && task.auto_release_at
            ? t('wrong.bodySent', { name, when: sentAt(task.auto_release_at) })
            : t('wrong.body', { name })}
        </SheetDescription>
        <Link to={`/tasks/${task.ulid}/chat`} className={cn(primaryButton, 'mt-4')}>
          {t('wrong.chat', { name })}
        </Link>
        {task.poster && (
          <button
            type="button"
            className={cn(outline, 'mt-2')}
            onClick={() =>
              pick({
                type: 'user',
                target: task.poster.ulid,
                title: t('report.person', { name }),
                notTold: name,
              })
            }
          >
            {t('report.person', { name })}
          </button>
        )}
        <p className="m-0 mt-3 text-[0.8125rem] text-muted">{t('wrong.unsafe')}</p>
        <button
          type="button"
          className={cn(outline, 'mt-1')}
          onClick={() =>
            pick({ type: 'task', target: task.ulid, title: t('report.task'), notTold: name })
          }
        >
          {t('report.task')}
        </button>
        <p className="m-0 mt-2 text-center text-[0.8125rem] text-muted">{t('wrong.payment')}</p>
      </SheetContent>
    </Sheet>
  );
}
