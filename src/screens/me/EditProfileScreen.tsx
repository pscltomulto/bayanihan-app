import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, CircleAlert, Lock } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useBlocker, useLocation, useNavigate } from 'react-router';
import { api } from '@/api/client';
import { isApiError } from '@/api/errors';
import type { Me } from '@/api/types';
import { meQuery, useMe } from '@/auth/session';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Alert } from '@/components/forms/FormAlert';
import { RetryNotice } from '@/components/forms/RetryNotice';
import { deadlineIn, useCountdown, type Deadline } from '@/components/forms/useCountdown';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SubBar } from '@/components/shell/SubBar';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { PrimaryButton, Spinner } from '@/screens/auth/AuthScreen';
import { BarangaySheet } from '@/screens/profile/BarangaySheet';
import { barangaysQuery, categoriesQuery } from '@/screens/profile/lists';
import { PhotoField } from '@/screens/profile/PhotoField';

const MAX_SKILLS = 5;
const MAX_BIO = 300;

const input =
  'block w-full rounded-control border bg-card px-3 text-base text-fg outline-none placeholder:text-muted focus:border-2 focus:border-pri focus:px-[11px]';
const label = 'mb-1.5 block text-[0.875rem] font-semibold';
const hint = 'mt-1.5 mb-0 text-[0.875rem] text-muted';

type Fields = { display_name: string; bio: string; barangay: string | null };
type Problems = Partial<Record<'display_name' | 'bio', string>>;
type Outcome = 'saved' | 'partial' | 'partialOffline' | 'suspended' | 'failed' | 'barangay' | null;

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

function sameKeys(a: string[], b: string[]) {
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

function Form({ me }: { me: Me }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const skillsId = useId();
  const [base, setBase] = useState<Fields>(() => ({
    display_name: me.display_name ?? '',
    bio: me.bio ?? '',
    barangay: me.barangay?.key ?? null,
  }));
  const [values, setValues] = useState<Fields>(base);
  const [baseSkills, setBaseSkills] = useState(() => me.skills.map((skill) => skill.key));
  const [skills, setSkills] = useState(baseSkills);
  const [full, setFull] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [refusal, setRefusal] = useState<Deadline | null>(null);
  const wait = useCountdown(refusal);
  const [picking, setPicking] = useState(false);
  const barangayButton = useRef<HTMLButtonElement | null>(null);
  const barangays = useQuery(barangaysQuery);
  const categories = useQuery(categoriesQuery(me.language));
  const { hash } = useLocation();
  const skillsShown = categories.isSuccess;
  useEffect(() => {
    if (hash === '#skills' && skillsShown) document.getElementById('skills')?.scrollIntoView();
  }, [hash, skillsShown]);

  const changed = (Object.keys(values) as (keyof Fields)[]).filter(
    (key) => values[key] !== base[key],
  );
  const skillsChanged = !sameKeys(skills, baseSkills);
  const dirty = changed.length > 0 || skillsChanged;

  const putSkills = async (keys: string[]) => {
    const saved = (
      await api<{ data: Me['skills'] }>('/me/skills', {
        method: 'PUT',
        body: { categories: keys },
      })
    ).data;
    client.setQueryData<Me | null>(meQuery.queryKey, (user) =>
      user ? { ...user, skills: saved } : user,
    );
    setBaseSkills(keys);
  };

  const saved = () => {
    setOutcome(null);
    void navigate('.', { replace: true, state: { toast: t('editProfile.saved') } });
  };

  const refused = (error: unknown) => {
    if (isApiError(error, 'ACCOUNT_SUSPENDED')) {
      setOutcome('suspended');
      void client.invalidateQueries({ queryKey: meQuery.queryKey });
    } else if (isApiError(error) && error.status === 429) {
      setRefusal(deadlineIn(error.retryAfter ?? 60));
    } else if (isApiError(error) && error.status === 422) {
      const fields = error.errors;
      if ('barangay' in fields) setOutcome('barangay');
      setProblems({
        display_name:
          'display_name' in fields
            ? values.display_name.trim()
              ? t('editProfile.nameLength')
              : t('editProfile.nameEmpty')
            : undefined,
        bio:
          'bio' in fields
            ? t('editProfile.bioLong', { count: Math.max(values.bio.length - MAX_BIO, 1) })
            : undefined,
      });
    } else {
      setOutcome('failed');
    }
  };

  const save = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      if (changed.length > 0) {
        const body = Object.fromEntries(
          changed.map((key) => [
            key,
            typeof values[key] === 'string' ? values[key].trim() : values[key],
          ]),
        );
        const user = (await api<{ data: Me }>('/me', { method: 'PATCH', body })).data;
        client.setQueryData(meQuery.queryKey, user);
        setBase(values);
      }
      if (skillsChanged) {
        try {
          await putSkills(skills);
        } catch (error) {
          if (changed.length > 0) {
            if (!isApiError(error) || error.status === 0) return 'partialOffline';
            if (error.status >= 500) return 'partial';
          }
          throw error;
        }
      }
      return 'saved';
    },
    onMutate: () => {
      setOutcome(null);
      setProblems({});
    },
    onSuccess: (result) => (result === 'saved' ? saved() : setOutcome(result)),
    onError: refused,
  });

  const retrySkills = useMutation({
    networkMode: 'always',
    mutationFn: () => putSkills(skills),
    onMutate: () => setOutcome(null),
    onSuccess: saved,
    onError: (error) =>
      setOutcome(!isApiError(error) || error.status === 0 ? 'partialOffline' : 'partial'),
  });

  // A save's own toast stays on this path, so only leaving the page asks.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !save.isPending && currentLocation.pathname !== nextLocation.pathname,
  );

  const check = () => {
    const name = values.display_name.trim();
    const next: Problems = {};
    if (!name && base.display_name) next.display_name = t('editProfile.nameEmpty');
    else if (name && (name.length < 2 || name.length > 40))
      next.display_name = t('editProfile.nameLength');
    if (values.bio.length > MAX_BIO)
      next.bio = t('editProfile.bioLong', { count: values.bio.length - MAX_BIO });
    setProblems(next);
    return Object.keys(next).length === 0;
  };

  const toggle = (key: string) => {
    if (skills.includes(key)) {
      setFull(false);
      setSkills(skills.filter((item) => item !== key));
    } else if (skills.length >= MAX_SKILLS) {
      setFull(true);
    } else {
      setSkills([...skills, key]);
    }
  };

  const barangayName =
    barangays.data?.find((item) => item.key === values.barangay)?.name ??
    (values.barangay === me.barangay?.key ? me.barangay?.name : null);
  const busy = save.isPending || retrySkills.isPending;
  const blocked = !online || busy || wait > 0;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked && dirty && check()) save.mutate();
      }}
      className="grid gap-4 px-4 pb-6 lg:px-6"
    >
      <OfflineBanner lead={t('offline.lead')} message={t('editProfile.offline')} className="mx-0" />
      <Link
        to={`/users/${me.ulid}`}
        className="-mt-1 justify-self-start text-[0.875rem] font-bold text-pri-ink underline"
      >
        {t('editProfile.seeAsNeighbors')}
      </Link>
      <div>
        <PhotoField me={me} disabled={!online} />
        <p className={cn(hint, '-mt-1')}>{t('editProfile.photoHint')}</p>
      </div>
      <div>
        <label htmlFor="display_name" className={label}>
          {t('editProfile.name')}
        </label>
        <input
          id="display_name"
          autoComplete="name"
          value={values.display_name}
          onChange={(event) => setValues({ ...values, display_name: event.target.value })}
          aria-invalid={problems.display_name ? true : undefined}
          aria-describedby={problems.display_name ? 'display_name-error' : 'display_name-hint'}
          className={cn(
            input,
            'min-h-12',
            problems.display_name ? 'border-2 border-bad px-[11px]' : 'border-line-strong',
          )}
        />
        {problems.display_name ? (
          <Problem id="display_name-error">{problems.display_name}</Problem>
        ) : (
          <p id="display_name-hint" className={hint}>
            {t('editProfile.nameHint')}
          </p>
        )}
      </div>
      <div>
        <span id="barangay-label" className={label}>
          {t('profile.barangay')}
        </span>
        <button
          type="button"
          ref={barangayButton}
          aria-labelledby="barangay-label barangay-value"
          disabled={!online}
          onClick={() => setPicking(true)}
          className="flex min-h-12 w-full items-center justify-between rounded-control border border-line-strong bg-card px-3 text-left text-base disabled:opacity-60"
        >
          <span id="barangay-value" className={barangayName ? 'text-fg' : 'text-muted'}>
            {barangayName ?? t('profile.chooseBarangay')}
          </span>
          <ChevronDown size={18} aria-hidden="true" className="text-muted" />
        </button>
        {outcome === 'barangay' && (
          <Problem id="barangay-error">{t('editProfile.barangayRefused')}</Problem>
        )}
      </div>
      <div>
        <label htmlFor="bio" className={label}>
          {t('editProfile.bio')}
        </label>
        <textarea
          id="bio"
          rows={3}
          value={values.bio}
          onChange={(event) => setValues({ ...values, bio: event.target.value })}
          aria-invalid={problems.bio ? true : undefined}
          aria-describedby={problems.bio ? 'bio-error' : 'bio-hint'}
          className={cn(
            input,
            'min-h-22 resize-none py-3 focus:py-[11px]',
            problems.bio ? 'border-2 border-bad px-[11px]' : 'border-line-strong',
          )}
        />
        <div className="flex items-start justify-between gap-3">
          {problems.bio ? (
            <Problem id="bio-error">{problems.bio}</Problem>
          ) : (
            <p id="bio-hint" className={hint}>
              {t('editProfile.bioHint')}
            </p>
          )}
          <p
            className={cn(
              hint,
              'flex-none tabular-nums',
              values.bio.length > MAX_BIO && 'font-semibold text-bad-ink',
            )}
          >
            {t('editProfile.bioCount', { count: values.bio.length })}
          </p>
        </div>
      </div>
      <div id="skills" role="group" aria-labelledby={skillsId} className="scroll-mt-4">
        <p id={skillsId} className="m-0 mb-2 text-[0.9375rem] font-bold">
          {t('editProfile.skills')}{' '}
          <span className="font-semibold text-muted">
            <span aria-hidden="true">· </span>
            {t('editProfile.skillsCount', { count: skills.length })}
          </span>
        </p>
        {categories.isError ? (
          <p className={hint}>{t('editProfile.skillsFailed')}</p>
        ) : categories.isPending ? (
          <p className={hint}>{t('editProfile.skillsLoading')}</p>
        ) : (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {categories.data.map((category) => {
              const on = skills.includes(category.key);
              return (
                <li key={category.key}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(category.key)}
                    className={cn(
                      'inline-flex min-h-11 items-center gap-1 rounded-full border px-3.5 text-[0.875rem] font-semibold',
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
        <p aria-live="polite" className={cn(hint, full && 'font-semibold text-fg')}>
          {full ? t('editProfile.skillsFull') : t('editProfile.skillsHint')}
        </p>
      </div>
      <RetryNotice seconds={wait} deadline={refusal}>
        {(time) => <Trans i18nKey="editProfile.tooMany" components={{ time: <>{time}</> }} />}
      </RetryNotice>
      {(outcome === 'partial' || outcome === 'partialOffline') && (
        <Alert role="alert">
          <p className="m-0">
            {t(outcome === 'partial' ? 'editProfile.partial' : 'editProfile.partialOffline')}
          </p>
          <button
            type="button"
            disabled={blocked}
            onClick={() => retrySkills.mutate()}
            className="mt-1.5 min-h-11 font-bold underline disabled:opacity-50"
          >
            {t('editProfile.trySkills')}
          </button>
        </Alert>
      )}
      {outcome === 'failed' && <Alert role="alert">{t('editProfile.failed')}</Alert>}
      <PrimaryButton disabled={!dirty || blocked}>
        {save.isPending ? (
          <>
            <Spinner />
            {t('editProfile.saving')}
          </>
        ) : online ? (
          t('editProfile.save')
        ) : (
          t('editProfile.offlineSave')
        )}
      </PrimaryButton>
      <BarangaySheet
        current={values.barangay}
        open={picking}
        onOpenChange={setPicking}
        onPick={(key) => setValues({ ...values, barangay: key })}
        returnFocusTo={barangayButton}
      />
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker.state === 'blocked') blocker.reset();
        }}
        title={t('editProfile.leaveTitle')}
        confirm={t('editProfile.leave')}
        cancel={t('editProfile.keep')}
        onConfirm={() => {
          if (blocker.state === 'blocked') blocker.proceed();
        }}
      >
        {t('editProfile.leaveText')}
      </ConfirmDialog>
    </form>
  );
}

export default function EditProfileScreen() {
  const { t } = useTranslation();
  const me = useMe();
  return (
    <div className="mx-auto w-full max-w-[600px] lg:max-w-[720px] lg:px-2">
      <SubBar title={t('editProfile.title')} fallback="/me" />
      {me?.status === 'suspended' ? (
        <div className="mx-4 grid justify-items-center gap-3 pt-6 text-center lg:mx-6">
          <span className="grid size-16 place-items-center rounded-full bg-bad-soft text-bad-ink">
            <Lock size={28} aria-hidden="true" />
          </span>
          <p className="m-0 max-w-[320px] text-[0.9375rem] text-muted">
            {t('editProfile.suspended')}
          </p>
        </div>
      ) : (
        me && <Form key={me.ulid} me={me} />
      )}
    </div>
  );
}
