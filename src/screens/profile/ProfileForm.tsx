import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, CircleAlert, Lock } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { z } from 'zod/mini';
import { api } from '@/api/client';
import { ApiError } from '@/api/errors';
import type { Me } from '@/api/types';
import { meQuery } from '@/auth/session';
import { applyApiErrors } from '@/components/forms/applyApiErrors';
import { FormAlert } from '@/components/forms/FormAlert';
import { RetryNotice } from '@/components/forms/RetryNotice';
import { deadlineIn, useCountdown, type Deadline } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { PrimaryButton, Spinner } from '@/screens/auth/AuthScreen';
import { PhotoField } from './PhotoField';

type Values = { display_name: string; bio: string };

const draftKey = 'bayanihan.profile-draft';

function readDraft(): Partial<Values> | null {
  try {
    const raw = sessionStorage.getItem(draftKey);
    return raw ? (JSON.parse(raw) as Partial<Values>) : null;
  } catch {
    return null;
  }
}

function writeDraft(values: Values | null) {
  try {
    if (values) sessionStorage.setItem(draftKey, JSON.stringify(values));
    else sessionStorage.removeItem(draftKey);
  } catch {
    // The typed entries still live in the form for this visit.
  }
}

const field =
  'block w-full rounded-control border bg-card px-3 text-base text-fg outline-none placeholder:text-muted focus:border-2 focus:border-pri focus:px-[11px]';

export function ProfileProgress({ me }: { me: Me }) {
  const { t } = useTranslation();
  const done = 5 - me.missing.length;
  return (
    <div className="mb-3">
      <p id="profile-progress" className="mt-0 mb-1.5 text-[0.8125rem] font-semibold text-muted">
        {t('profile.progress', { done })}
      </p>
      <div
        role="progressbar"
        aria-labelledby="profile-progress"
        aria-valuemin={0}
        aria-valuemax={5}
        aria-valuenow={done}
        className="h-1.5 overflow-hidden rounded-full bg-line"
      >
        <div className="h-full rounded-full bg-pri" style={{ width: `${(done / 5) * 100}%` }} />
      </div>
    </div>
  );
}

function Problem({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p
      id={id}
      className="mt-1.5 mb-0 flex items-start gap-1.5 text-[0.875rem] font-medium text-bad-ink"
    >
      <CircleAlert size={16} aria-hidden="true" className="mt-0.5 flex-none" />
      {children}
    </p>
  );
}

export function Suspended({ me }: { me: Me }) {
  const { t } = useTranslation();
  return (
    <>
      <span className="order-1 mx-auto grid size-16 place-items-center rounded-full bg-bad-soft text-bad-ink">
        <Lock size={28} aria-hidden="true" />
      </span>
      <p className="order-3 mx-auto mt-0 mb-2 max-w-[300px] text-[0.9375rem] text-muted">
        {t('profile.suspended')}
      </p>
      {me.suspended_reason && (
        <p className="order-4 mx-auto my-0 max-w-[320px] rounded-control bg-soft px-3 py-2 text-left text-[0.875rem]">
          <strong>{t('profile.suspendedReason')}</strong> {me.suspended_reason}
        </p>
      )}
    </>
  );
}

// The same page serves profile setup and, in U8, Edit profile: what happens after a save is the caller's.
export function ProfileForm({
  me,
  onSaved,
  onOpenBarangay,
  focusField,
  children,
}: {
  me: Me;
  focusField?: 'display_name' | 'bio';
  onSaved?: (user: Me) => void;
  onOpenBarangay?: () => void;
  children: (parts: { fields: ReactNode; save: ReactNode }) => ReactNode;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const online = useOnlineStatus();
  const [refusal, setRefusal] = useState<Deadline | null>(null);
  const wait = useCountdown(refusal);
  const [alert, setAlert] = useState<string | null>(null);

  const schema = z.object({
    display_name: z.string().check(
      z.refine((value) => value.trim().length >= 2, t('profile.nameShort')),
      z.refine((value) => value.trim().length <= 40, t('profile.nameLong')),
    ),
    bio: z.string().check(z.maxLength(300)),
  });
  const draft = readDraft();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      display_name: draft?.display_name ?? me.display_name ?? '',
      bio: draft?.bio ?? me.bio ?? '',
    },
  });
  const values = useWatch({ control: form.control });
  useEffect(() => {
    if (focusField) form.setFocus(focusField);
  }, [focusField, form]);
  useEffect(() => {
    if (!online) writeDraft({ display_name: values.display_name ?? '', bio: values.bio ?? '' });
  }, [online, values]);

  const save = useMutation({
    networkMode: 'always',
    mutationFn: async (body: Values) =>
      (await api<{ data: Me }>('/me', { method: 'PATCH', body })).data,
    onMutate: () => setAlert(null),
    onSuccess: (user) => {
      writeDraft(null);
      client.setQueryData(meQuery.queryKey, user);
      onSaved?.(user);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'ACCOUNT_SUSPENDED') {
        void client.invalidateQueries({ queryKey: meQuery.queryKey });
      } else if (error instanceof ApiError && error.status === 429) {
        setRefusal(deadlineIn(error.retryAfter ?? 60));
      } else if (error instanceof ApiError && error.status === 422) {
        setAlert(applyApiErrors(form, error, ['display_name', 'bio']));
      } else {
        setAlert(t('profile.failed'));
      }
    },
  });

  const errors = form.formState.errors;
  const blocked = !online || save.isPending || wait > 0;

  const fields = (
    <form
      id="profile-form"
      noValidate
      onSubmit={(event) =>
        void form.handleSubmit((body) => {
          if (!blocked)
            save.mutate({ display_name: body.display_name.trim(), bio: body.bio.trim() });
        })(event)
      }
      className="contents"
    >
      <OfflineBanner lead={t('offline.lead')} message={t('profile.offline')} className="mx-0" />
      <RetryNotice seconds={wait} deadline={refusal} className="mb-3">
        {(time) => (
          <>
            <strong>{t('profile.tooManyLead')}</strong>{' '}
            <Trans i18nKey="profile.tooManyRetry" components={{ time: <>{time}</> }} />
          </>
        )}
      </RetryNotice>
      <ProfileProgress me={me} />
      <PhotoField me={me} disabled={!online} />
      <div className="mb-3">
        <label htmlFor="display_name" className="mb-1.5 block text-[0.875rem] font-semibold">
          {t('profile.name')}
        </label>
        <input
          id="display_name"
          autoComplete="name"
          placeholder={t('profile.namePlaceholder')}
          aria-invalid={errors.display_name ? true : undefined}
          aria-describedby={errors.display_name ? 'display_name-error' : 'display_name-hint'}
          className={cn(
            field,
            'min-h-12',
            errors.display_name ? 'border-2 border-bad px-[11px]' : 'border-line-strong',
          )}
          {...form.register('display_name')}
        />
        {errors.display_name ? (
          <Problem id="display_name-error">{errors.display_name.message}</Problem>
        ) : (
          <p id="display_name-hint" className="mt-1.5 mb-0 text-[0.875rem] text-muted">
            {t('profile.nameHint')}
          </p>
        )}
      </div>
      <div className="mb-3">
        <span id="barangay-label" className="mb-1.5 block text-[0.875rem] font-semibold">
          {t('profile.barangay')}
        </span>
        <button
          type="button"
          aria-labelledby="barangay-label barangay-value"
          disabled={!onOpenBarangay || !online}
          onClick={onOpenBarangay}
          className="flex min-h-12 w-full items-center justify-between rounded-control border border-line-strong bg-card px-3 text-left text-base disabled:opacity-60"
        >
          <span id="barangay-value" className={me.barangay ? 'text-fg' : 'text-muted'}>
            {me.barangay?.name ?? t('profile.chooseBarangay')}
          </span>
          <ChevronDown size={18} aria-hidden="true" className="text-muted" />
        </button>
      </div>
      <div className="mb-3">
        <label htmlFor="bio" className="mb-1.5 block text-[0.875rem] font-semibold">
          {t('profile.bio')}
        </label>
        <textarea
          id="bio"
          rows={3}
          maxLength={300}
          placeholder={t('profile.bioPlaceholder')}
          aria-invalid={errors.bio ? true : undefined}
          aria-describedby={errors.bio ? 'bio-error' : 'bio-hint'}
          className={cn(
            field,
            'min-h-22 resize-none py-3 focus:py-[11px]',
            errors.bio ? 'border-2 border-bad px-[11px]' : 'border-line-strong',
          )}
          {...form.register('bio')}
        />
        {errors.bio ? (
          <Problem id="bio-error">{errors.bio.message}</Problem>
        ) : (
          <p id="bio-hint" className="mt-1.5 mb-0 text-[0.875rem] text-muted">
            {t('profile.bioHint')}
          </p>
        )}
      </div>
      {alert && <FormAlert className="mb-3">{alert}</FormAlert>}
    </form>
  );
  const button = (
    <PrimaryButton form="profile-form" disabled={blocked}>
      {save.isPending ? (
        <>
          <Spinner />
          {t('profile.saving')}
        </>
      ) : (
        t('profile.save')
      )}
    </PrimaryButton>
  );
  return children({ fields, save: button });
}
