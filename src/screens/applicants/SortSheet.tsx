import { useState, type RefObject } from 'react';
import { RadioGroup, Switch } from 'radix-ui';
import { useTranslation } from 'react-i18next';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { sorts, type ApplicantFilters, type Sort } from '@/tasks/applications';

const sheetClass =
  'mx-auto max-w-[600px] gap-0 rounded-t-sheet border-t-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]';

function Toggle({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 border-t border-line">
      <label htmlFor={id} className="text-[0.9375rem] font-semibold">
        {label}
      </label>
      <Switch.Root
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        className="relative h-8 w-13 flex-none rounded-full bg-line-strong transition-colors before:absolute before:-inset-1.5 before:content-[''] data-[state=checked]:bg-pri"
      >
        <Switch.Thumb className="block size-6 translate-x-1 rounded-full bg-card shadow transition-transform data-[state=checked]:translate-x-6" />
      </Switch.Root>
    </div>
  );
}

function Body({
  filters,
  category,
  onApply,
}: {
  filters: ApplicantFilters;
  category: string;
  onApply: (next: Pick<ApplicantFilters, 'sort' | 'verified' | 'fourUp'>) => void;
}) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<Sort>(filters.sort);
  const [verified, setVerified] = useState(filters.verified);
  const [fourUp, setFourUp] = useState(filters.fourUp);
  const hints: Partial<Record<Sort, string>> = {
    best_match: t('applicants.sortHint.best_match'),
    experience: t('applicants.sortHint.experience', { category }),
    nearest: t('applicants.sortHint.nearest'),
  };
  return (
    <>
      <RadioGroup.Root
        value={sort}
        onValueChange={(value) => setSort(value as Sort)}
        aria-label={t('applicants.sortAndFilter')}
        className="mt-2 grid"
      >
        {sorts.map((value) => (
          <label
            key={value}
            className="flex min-h-12 cursor-pointer items-center gap-3 border-t border-line py-1.5 first:border-t-0"
          >
            <RadioGroup.Item
              value={value}
              className="grid size-6 flex-none place-items-center rounded-full border-2 border-line-strong data-[state=checked]:border-pri"
            >
              <RadioGroup.Indicator className="block size-3 rounded-full bg-pri" />
            </RadioGroup.Item>
            <span className="grid">
              <span className="text-[0.9375rem] font-semibold">
                {t(`applicants.sort.${value}`)}
              </span>
              {hints[value] && <span className="text-[0.8125rem] text-muted">{hints[value]}</span>}
            </span>
          </label>
        ))}
      </RadioGroup.Root>
      <div className="mt-2">
        <Toggle
          id="filter-verified"
          label={t('applicants.verifiedOnly')}
          checked={verified}
          onChange={setVerified}
        />
        <Toggle
          id="filter-four"
          label={t('applicants.fourUp')}
          checked={fourUp}
          onChange={setFourUp}
        />
      </div>
      <button
        type="button"
        className={primaryButton}
        onClick={() => onApply({ sort, verified, fourUp })}
      >
        {t('applicants.show')}
      </button>
    </>
  );
}

export function SortSheet({
  open,
  onOpenChange,
  filters,
  category,
  returnFocusTo,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: ApplicantFilters;
  category: string;
  returnFocusTo: RefObject<HTMLElement | null>;
  onApply: (next: Pick<ApplicantFilters, 'sort' | 'verified' | 'fourUp'>) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo.current?.focus();
        }}
        className={sheetClass}
      >
        <span aria-hidden="true" className="mx-auto mb-2 block h-1 w-9 rounded-full bg-line" />
        <SheetTitle className="m-0 text-[1.125rem] font-bold">
          {t('applicants.sortAndFilter')}
        </SheetTitle>
        {open && <Body filters={filters} category={category} onApply={onApply} />}
      </SheetContent>
    </Sheet>
  );
}
