import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert, Search, X } from 'lucide-react';
import { useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import type { Me } from '@/api/types';
import { meQuery } from '@/auth/session';
import { FormAlert } from '@/components/forms/FormAlert';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { primaryButton } from '@/screens/auth/AuthScreen';
import { barangaysQuery } from './lists';

function fold(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function matches(name: string, query: string) {
  return fold(name).includes(fold(query.trim()));
}

function Highlight({ name, query }: { name: string; query: string }) {
  const at = fold(name).indexOf(fold(query.trim()));
  if (!query.trim() || at < 0) return <>{name}</>;
  const end = at + query.trim().length;
  return (
    <>
      {name.slice(0, at)}
      <strong className="font-extrabold">{name.slice(at, end)}</strong>
      {name.slice(end)}
    </>
  );
}

// With onPick the choice is only handed back (Browse filters by it); without, it is saved to the profile.
export function BarangaySheet({
  current,
  title,
  onPick,
  open,
  onOpenChange,
  returnFocusTo,
}: {
  current: string | null;
  title?: string;
  onPick?: (key: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusTo: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [query, setQuery] = useState('');
  const list = useQuery({ ...barangaysQuery, enabled: open });

  const choose = useMutation({
    networkMode: 'always',
    mutationFn: async (key: string) =>
      (await api<{ data: Me }>('/me', { method: 'PATCH', body: { barangay: key } })).data,
    onSuccess: (user) => {
      client.setQueryData(meQuery.queryKey, user);
      onOpenChange(false);
    },
  });

  const shown = (list.data ?? []).filter((barangay) => matches(barangay.name, query));
  const searching = query.trim().length > 0;

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery('');
        onOpenChange(next);
      }}
    >
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        // Radix returns focus only to its own Trigger; without one, focus is lost and Safari's Tab order restarts.
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo.current?.focus();
        }}
        className="mx-auto h-dvh max-w-[600px] gap-0 border-t-0 px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-[env(safe-area-inset-bottom)] lg:h-[min(720px,90dvh)] lg:rounded-t-sheet"
      >
        <div className="flex min-h-14 items-center gap-1">
          <button
            type="button"
            aria-label={t('barangay.close')}
            onClick={() => onOpenChange(false)}
            className="-ml-2 grid size-11 place-items-center rounded-full text-fg"
          >
            <X size={22} aria-hidden="true" />
          </button>
          <SheetTitle className="m-0 text-[1.25rem] font-bold">
            {title ?? t('barangay.title')}
          </SheetTitle>
        </div>
        <label className="flex min-h-11 items-center gap-2 rounded-control border border-line-strong bg-card px-3 focus-within:border-2 focus-within:border-pri focus-within:px-[11px]">
          <Search size={16} aria-hidden="true" className="flex-none text-muted" />
          <span className="sr-only">{t('barangay.searchLabel')}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('barangay.search', { count: list.data?.length ?? 30 })}
            className="min-w-0 flex-1 appearance-none bg-transparent text-base text-fg outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:appearance-none"
          />
        </label>
        {choose.isError && <FormAlert className="mt-3">{t('barangay.saveFailed')}</FormAlert>}
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
          {list.isPending ? (
            <div data-testid="barangay-skeleton" aria-hidden="true">
              {[40, 52, 30, 46, 38, 48, 32, 42].map((width, index) => (
                <div key={index} className="flex min-h-12 items-center border-b border-line">
                  <span className="h-3 rounded-full bg-soft" style={{ width: `${width}%` }} />
                </div>
              ))}
            </div>
          ) : list.isError ? (
            <div className="grid justify-items-center gap-1 px-2 pt-10 text-center">
              <span className="grid size-16 place-items-center rounded-full bg-bad-soft text-bad-ink">
                <CircleAlert size={28} aria-hidden="true" />
              </span>
              <p className="mt-3 mb-0 text-section">{t('barangay.errorTitle')}</p>
              <p className="m-0 mb-2 text-[0.9375rem] text-muted">{t('barangay.error')}</p>
              <button
                type="button"
                onClick={() => void list.refetch()}
                className={cn(primaryButton, 'max-w-80')}
              >
                {t('common.tryAgain')}
              </button>
            </div>
          ) : shown.length === 0 ? (
            <div className="grid justify-items-center gap-1 px-2 pt-10 text-center" role="status">
              <span className="grid size-16 place-items-center rounded-full bg-soft text-fg">
                <Search size={26} aria-hidden="true" />
              </span>
              <p className="mt-3 mb-0 text-section">
                {t('barangay.noMatchTitle', { query: query.trim() })}
              </p>
              <p className="m-0 mb-2 max-w-[300px] text-[0.9375rem] text-muted">
                {t('barangay.noMatch')}
              </p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="min-h-11 rounded-control border border-line bg-card px-4 text-[0.875rem] font-bold text-fg"
              >
                {t('barangay.clear')}
              </button>
            </div>
          ) : (
            <>
              <p
                id="barangay-list-label"
                className="mt-1 mb-0 text-[0.75rem] font-semibold text-muted"
                aria-live="polite"
              >
                {searching ? t('barangay.matches', { count: shown.length }) : t('barangay.all')}
              </p>
              <ul aria-labelledby="barangay-list-label" className="m-0 list-none p-0">
                {shown.map((barangay) => {
                  const chosen = current === barangay.key;
                  return (
                    <li key={barangay.key} className="border-b border-line">
                      <button
                        type="button"
                        aria-current={chosen ? 'true' : undefined}
                        aria-label={chosen ? `${barangay.name}${t('barangay.chosen')}` : undefined}
                        disabled={choose.isPending}
                        onClick={() => {
                          if (onPick) {
                            onPick(barangay.key);
                            onOpenChange(false);
                          } else if (chosen) onOpenChange(false);
                          else choose.mutate(barangay.key);
                        }}
                        className={cn(
                          'flex min-h-12 w-full items-center justify-between px-1 text-left text-base',
                          chosen ? 'font-bold text-pri-ink' : 'text-fg',
                        )}
                      >
                        <span>
                          <Highlight name={barangay.name} query={query} />
                        </span>
                        {chosen && <Check size={18} aria-hidden="true" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
