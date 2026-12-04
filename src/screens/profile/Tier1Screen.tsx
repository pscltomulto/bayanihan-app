import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { returnTo } from '@/lib/returnTo';
import { api } from '@/api/client';
import type { Me } from '@/api/types';
import { meQuery, useMe } from '@/auth/session';
import { FormAlert } from '@/components/forms/FormAlert';
import { cn } from '@/lib/utils';
import { AuthScreen, PrimaryButton, secondaryButton, Spinner } from '@/screens/auth/AuthScreen';
import { categoriesQuery } from './lists';

const MAX = 5;

export default function Tier1Screen() {
  const { t } = useTranslation();
  const me = useMe();
  const client = useQueryClient();
  const navigate = useNavigate();
  const next = returnTo(useSearchParams()[0]) ?? '/';
  const categories = useQuery({ ...categoriesQuery(me?.language ?? 'en'), enabled: !!me });
  const [chosen, setChosen] = useState<string[]>(() => me?.skills.map((skill) => skill.key) ?? []);

  const save = useMutation({
    networkMode: 'always',
    mutationFn: async (keys: string[]) =>
      (
        await api<{ data: Me['skills'] }>('/me/skills', {
          method: 'PUT',
          body: { categories: keys },
        })
      ).data,
    onSuccess: (skills) => {
      client.setQueryData<Me | null>(meQuery.queryKey, (user) =>
        user ? { ...user, skills } : user,
      );
      void navigate(next, { replace: true });
    },
  });

  const full = chosen.length >= MAX;
  const leave = () => void navigate(next, { replace: true });

  return (
    <AuthScreen
      copy="tier1"
      centered
      title={t('tier1.title')}
      footer={
        <div className="flex flex-col lg:mt-2">
          {chosen.length > 0 ? (
            <>
              <PrimaryButton
                type="button"
                disabled={save.isPending}
                onClick={() => save.mutate(chosen)}
              >
                {save.isPending && <Spinner />}
                {t('tier1.saveAndBrowse')}
              </PrimaryButton>
              <button type="button" onClick={leave} className={secondaryButton}>
                {t('tier1.skip')}
              </button>
            </>
          ) : (
            <PrimaryButton type="button" onClick={leave}>
              {t('tier1.browse')}
            </PrimaryButton>
          )}
        </div>
      }
    >
      <span className="order-1 mx-auto grid size-10 place-items-center rounded-full bg-ok-soft text-ok-ink">
        <Check size={22} aria-hidden="true" />
      </span>
      <p className="order-3 m-0 mb-4 text-[0.875rem] text-muted">{t('tier1.intro')}</p>
      <div className="order-4 rounded-card border border-line bg-card p-3">
        <p className="m-0 text-[0.75rem] font-semibold text-muted">{t('tier1.optional')}</p>
        <p id="skills-question" className="mt-1 mb-2.5 text-[0.9375rem] font-bold">
          {t('tier1.question')}
        </p>
        {categories.isError ? (
          <p className="m-0 text-[0.875rem] text-muted">{t('tier1.loadFailed')}</p>
        ) : (
          <ul
            aria-labelledby="skills-question"
            className="m-0 flex list-none flex-wrap justify-center gap-2 p-0"
          >
            {(categories.data ?? []).map((category) => {
              const on = chosen.includes(category.key);
              return (
                <li key={category.key}>
                  <button
                    type="button"
                    aria-pressed={on}
                    disabled={!on && full}
                    onClick={() =>
                      setChosen((keys) =>
                        on ? keys.filter((key) => key !== category.key) : [...keys, category.key],
                      )
                    }
                    className={cn(
                      'inline-flex min-h-11 items-center gap-1 rounded-full border px-3.5 text-[0.875rem] font-semibold disabled:opacity-40',
                      on
                        ? 'border-pri bg-pri-soft text-pri-ink'
                        : 'border-line-strong bg-card text-fg',
                    )}
                  >
                    {on && <Check size={14} aria-hidden="true" />}
                    {category.label}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p aria-live="polite" className="m-0 empty:hidden">
          {full && (
            <span className="mt-2 block text-[0.8125rem] text-muted">{t('tier1.limit')}</span>
          )}
        </p>
      </div>
      {save.isError && (
        <FormAlert className="order-5 mt-3 text-left">{t('tier1.failed')}</FormAlert>
      )}
    </AuthScreen>
  );
}
