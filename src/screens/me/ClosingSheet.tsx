import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useReturnFocus } from '@/components/ui/return-focus';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { Handle, sheetClass } from '@/screens/trust/Report';

const outline =
  'mt-2 flex min-h-12 w-full items-center justify-center rounded-control border border-line bg-card text-[0.9375rem] font-bold text-fg';

// The API can't close an account yet (gap L24), so this explains and points to Help.
export function ClosingSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const focus = useReturnFocus();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent {...focus} side="bottom" showCloseButton={false} className={sheetClass}>
        <Handle />
        <SheetTitle className="m-0 text-[1.125rem] font-bold">{t('closing.title')}</SheetTitle>
        <SheetDescription className="m-0 mt-1 text-[0.9375rem] text-fg">
          {t('closing.text')}
        </SheetDescription>
        <Link to="/me/help" className={cn(primaryButton, 'mt-4')}>
          {t('closing.help')}
        </Link>
        <button type="button" className={outline} onClick={() => onOpenChange(false)}>
          {t('closing.notNow')}
        </button>
      </SheetContent>
    </Sheet>
  );
}
