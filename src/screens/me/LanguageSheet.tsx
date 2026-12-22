import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RadioGroup } from 'radix-ui';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { api } from '@/api/client';
import { isApiError } from '@/api/errors';
import type { Language, Me } from '@/api/types';
import { meQuery } from '@/auth/session';
import { Alert } from '@/components/forms/FormAlert';
import {
  deadlineIn,
  formatCountdown,
  useCountdown,
  type Deadline,
} from '@/components/forms/useCountdown';
import { useReturnFocus } from '@/components/ui/return-focus';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { chooseOnThisPhone, currentLanguage, loadLanguage, savedToAccount } from '@/i18n';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { primaryButton, Spinner } from '@/screens/auth/AuthScreen';
import { Handle, sheetClass } from '@/screens/trust/Report';

const choices: Language[] = ['en', 'fil'];

export function LanguageSheet({
  me,
  open,
  onOpenChange,
}: {
  me: Me;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const focus = useReturnFocus();
  const client = useQueryClient();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const [choice, setChoice] = useState<Language>(currentLanguage);
  const [refusal, setRefusal] = useState<Deadline | null>(null);
  const wait = useCountdown(refusal);
  const [problem, setProblem] = useState<string | null>(null);

  const done = (toast: string) => {
    onOpenChange(false);
    void navigate('.', { replace: true, state: { toast } });
  };

  const save = useMutation({
    networkMode: 'always',
    mutationFn: async (language: Language) => {
      // A dictionary that cannot load is a failed change: nothing is sent and nothing switches.
      await loadLanguage(language);
      return (await api<{ data: Me }>('/me', { method: 'PATCH', body: { language } })).data;
    },
    onMutate: () => setProblem(null),
    onSuccess: async (user, language) => {
      await savedToAccount(language);
      client.setQueryData(meQuery.queryKey, user);
      done(i18n.getFixedT(language)(`languageSheet.saved_${language}`));
    },
    onError: async (error, language) => {
      if (isApiError(error, 'ACCOUNT_SUSPENDED')) {
        // D5: the API refuses account changes, so the choice holds on this phone only.
        await chooseOnThisPhone(language, me);
        done(i18n.getFixedT(language)('languageSheet.thisPhone'));
      } else if (isApiError(error) && error.status === 429) {
        setRefusal(deadlineIn(error.retryAfter ?? 60));
      } else {
        setProblem(t('languageSheet.failed'));
      }
    },
  });

  const blocked = !online || wait > 0 || save.isPending;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) setChoice(currentLanguage());
        setProblem(null);
        onOpenChange(next);
      }}
    >
      <SheetContent {...focus} side="bottom" showCloseButton={false} className={sheetClass}>
        <Handle />
        <SheetTitle className="m-0 text-[1.125rem] font-bold">
          {t('languageSheet.title')}
        </SheetTitle>
        <RadioGroup.Root
          value={choice}
          onValueChange={(value) => setChoice(value as Language)}
          aria-label={t('language.label')}
          className="mt-2 grid"
        >
          {choices.map((language) => (
            <label
              key={language}
              lang={language}
              className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-line last:border-b-0"
            >
              <RadioGroup.Item
                value={language}
                className="grid size-6 flex-none place-items-center rounded-full border-2 border-line-strong data-[state=checked]:border-pri"
              >
                <RadioGroup.Indicator className="block size-3 rounded-full bg-pri" />
              </RadioGroup.Item>
              <span className="text-[0.9375rem] font-semibold">{t(`language.${language}`)}</span>
            </label>
          ))}
        </RadioGroup.Root>
        <p className="mt-2 mb-0 text-[0.8125rem] text-muted">{t('languageSheet.note')}</p>
        {!online && (
          <Alert tone="warn" className="mt-3">
            {t('languageSheet.offline')}
          </Alert>
        )}
        {wait > 0 && (
          <Alert tone="warn" className="mt-3">
            <Trans
              i18nKey="languageSheet.tooMany"
              components={{ time: <span className="tabular-nums">{formatCountdown(wait)}</span> }}
            />
          </Alert>
        )}
        <div role="alert">{problem && <Alert className="mt-3">{problem}</Alert>}</div>
        <button
          type="button"
          disabled={blocked}
          aria-busy={save.isPending || undefined}
          className={primaryButton}
          onClick={() => {
            if (choice === me.language && choice === currentLanguage()) onOpenChange(false);
            else save.mutate(choice);
          }}
        >
          {save.isPending ? (
            <>
              <Spinner />
              {t('languageSheet.saving')}
            </>
          ) : (
            t('languageSheet.save')
          )}
        </button>
      </SheetContent>
    </Sheet>
  );
}
