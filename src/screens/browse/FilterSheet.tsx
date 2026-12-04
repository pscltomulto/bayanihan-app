import { useQuery } from '@tanstack/react-query';
import { LoaderCircle, X } from 'lucide-react';
import { ToggleGroup } from 'radix-ui';
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { Language } from '@/api/types';
import { FormAlert } from '@/components/forms/FormAlert';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { BarangaySheet } from '@/screens/profile/BarangaySheet';
import { barangaysQuery, categoriesQuery } from '@/screens/profile/lists';
import {
  defaultFilters,
  LocateError,
  locate,
  lowestOffers,
  radii,
  usePosition,
  type Filters,
} from '@/tasks/feed';
import { points } from '@/tasks/format';

const pill =
  "relative inline-flex min-h-10 flex-none items-center rounded-full border border-line-strong bg-card px-4 text-[0.875rem] font-semibold text-fg before:absolute before:inset-x-0 before:-inset-y-0.5 before:content-[''] data-[state=on]:border-pri data-[state=on]:bg-pri-soft data-[state=on]:text-pri-ink disabled:opacity-45";

const tab =
  'grid h-10 flex-1 place-items-center rounded-[8px] text-[0.875rem] font-semibold text-muted data-[state=on]:bg-card data-[state=on]:text-fg data-[state=on]:shadow-[0_1px_2px_rgba(0,0,0,0.08)] disabled:opacity-45';

function Group({
  label,
  value,
  className,
  children,
}: {
  label: string;
  value: string;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <>
      <p id={id} className="mt-3 mb-1.5 text-[0.8125rem] font-bold text-muted">
        {label}
      </p>
      {/* Each item handles its own click: some choices ask the browser or open the barangay list first. */}
      <ToggleGroup.Root
        type="single"
        value={value}
        aria-labelledby={id}
        className={className ?? 'flex flex-wrap gap-2'}
      >
        {children}
      </ToggleGroup.Root>
    </>
  );
}

function Body({
  filters,
  language,
  onApply,
  onClose,
}: {
  filters: Filters;
  language: Language;
  onApply: (next: Filters) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const position = usePosition();
  const [draft, setDraft] = useState(filters);
  const [locating, setLocating] = useState(false);
  const [failure, setFailure] = useState<LocateError['reason'] | null>(null);
  const [picking, setPicking] = useState(false);
  const pickButton = useRef<HTMLButtonElement | null>(null);
  const categories = useQuery(categoriesQuery(language));
  const barangays = useQuery({ ...barangaysQuery, enabled: draft.area === 'barangay' });
  const place = barangays.data?.find((item) => item.key === draft.barangay)?.name;

  const near = () =>
    setDraft((current) => ({ ...current, area: 'near', barangay: null, sort: 'nearest' }));
  const chooseNear = () => {
    setFailure(null);
    if (position) {
      near();
      return;
    }
    setLocating(true);
    locate().then(
      () => {
        setLocating(false);
        near();
      },
      (error: unknown) => {
        setLocating(false);
        setFailure(error instanceof LocateError ? error.reason : 'off');
      },
    );
  };

  return (
    <>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={t('browse.sheet.close')}
          onClick={onClose}
          className="-ml-2 grid size-11 place-items-center rounded-full text-fg"
        >
          <X size={22} aria-hidden="true" />
        </button>
        <SheetTitle className="m-0 flex-1 text-[1.125rem] font-bold">
          {t('browse.sheet.title')}
        </SheetTitle>
        <button
          type="button"
          onClick={() => {
            setFailure(null);
            setDraft(defaultFilters);
          }}
          className="min-h-11 px-1 text-[0.875rem] font-bold text-pri-ink"
        >
          {t('browse.sheet.clearAll')}
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        <Group label={t('browse.sheet.area')} value={draft.area}>
          <ToggleGroup.Item
            value="all"
            className={pill}
            onClick={() => setDraft({ ...draft, area: 'all', barangay: null, sort: 'newest' })}
          >
            {t('browse.allDumaguete')}
          </ToggleGroup.Item>
          <ToggleGroup.Item
            value="near"
            className={cn(pill, 'gap-1.5')}
            aria-busy={locating || undefined}
            onClick={() => {
              if (!locating) chooseNear();
            }}
          >
            {locating && <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />}
            {t('browse.sheet.nearMe')}
          </ToggleGroup.Item>
          <ToggleGroup.Item
            ref={pickButton}
            value="barangay"
            className={pill}
            onClick={() => setPicking(true)}
          >
            {draft.area === 'barangay' && place ? place : t('browse.sheet.pickBarangay')}
          </ToggleGroup.Item>
        </Group>
        {failure ? (
          <FormAlert tone="warn" className="mt-2">
            {failure === 'blocked' ? t('browse.blocked') : t('browse.locationOff')}
          </FormAlert>
        ) : null}

        {draft.area === 'near' ? (
          <Group label={t('browse.sheet.distance')} value={String(draft.radius)}>
            {radii.map((km) => (
              <ToggleGroup.Item
                key={km}
                value={String(km)}
                className={pill}
                onClick={() => setDraft({ ...draft, radius: km })}
              >
                {t('browse.sheet.km', { km })}
              </ToggleGroup.Item>
            ))}
          </Group>
        ) : (
          !failure && (
            <p className="mt-3 mb-0 text-[0.875rem] text-muted">{t('browse.sheet.turnOnNear')}</p>
          )
        )}

        <Group
          label={t('browse.sheet.sort')}
          value={draft.sort}
          className="flex gap-1 rounded-[10px] bg-soft p-1"
        >
          <ToggleGroup.Item
            value="nearest"
            className={tab}
            disabled={draft.area !== 'near'}
            onClick={() => setDraft({ ...draft, sort: 'nearest' })}
          >
            {t('browse.sheet.nearest')}
          </ToggleGroup.Item>
          <ToggleGroup.Item
            value="newest"
            className={tab}
            onClick={() => setDraft({ ...draft, sort: 'newest' })}
          >
            {t('browse.sheet.newest')}
          </ToggleGroup.Item>
        </Group>

        <Group label={t('browse.sheet.category')} value={draft.category ?? '*'}>
          <ToggleGroup.Item
            value="*"
            className={pill}
            onClick={() => setDraft({ ...draft, category: null })}
          >
            {t('browse.sheet.allCategories')}
          </ToggleGroup.Item>
          {categories.data?.map((category) => (
            <ToggleGroup.Item
              key={category.key}
              value={category.key}
              className={pill}
              onClick={() => setDraft({ ...draft, category: category.key })}
            >
              {category.label}
            </ToggleGroup.Item>
          ))}
        </Group>

        <Group label={t('browse.sheet.lowest')} value={String(draft.min ?? '*')}>
          <ToggleGroup.Item
            value="*"
            className={pill}
            onClick={() => setDraft({ ...draft, min: null })}
          >
            {t('browse.sheet.any')}
          </ToggleGroup.Item>
          {lowestOffers.map((min) => (
            <ToggleGroup.Item
              key={min}
              value={String(min)}
              className={pill}
              onClick={() => setDraft({ ...draft, min })}
            >
              {t('browse.sheet.min', { min: points(min) })}
            </ToggleGroup.Item>
          ))}
        </Group>
      </div>

      <button type="button" onClick={() => onApply(draft)} className={cn(primaryButton, 'mt-0')}>
        {t('browse.sheet.show')}
      </button>

      <BarangaySheet
        current={draft.area === 'barangay' ? draft.barangay : null}
        title={t('browse.sheet.pickBarangay')}
        onPick={(key) => {
          setFailure(null);
          setDraft({ ...draft, area: 'barangay', barangay: key, sort: 'newest' });
        }}
        open={picking}
        onOpenChange={setPicking}
        returnFocusTo={pickButton}
      />
    </>
  );
}

export function FilterSheet({
  open,
  onOpenChange,
  filters,
  language,
  onApply,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: Filters;
  language: Language;
  onApply: (next: Filters) => void;
  returnFocusTo: RefObject<HTMLElement | null>;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        // Radix returns focus only to its own Trigger; the sheet has two openers, so focus goes back by hand.
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo.current?.focus();
        }}
        className="mx-auto max-h-[90dvh] max-w-[600px] gap-0 rounded-t-sheet border-t-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <span aria-hidden="true" className="mx-auto mb-1 block h-1 w-9 rounded-full bg-line" />
        {/* Mounted only while open, so every opening starts from the filters in use. */}
        <Body
          filters={filters}
          language={language}
          onApply={(next) => {
            onApply(next);
            onOpenChange(false);
          }}
          onClose={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
}
