import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import { isApiError } from '@/api/errors';
import { RetryNotice } from '@/components/forms/RetryNotice';
import { deadlineIn, useCountdown } from '@/components/forms/useCountdown';
import { clock } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useOnlineStatus } from '@/pwa/useOnlineStatus';
import { field, FieldError } from '@/screens/post/StepWhat';
import { questionsQuery } from '@/tasks/applications';
import type { Question, QuestionCounts } from '@/tasks/types';

const bodyMax = 300;
export const pollEveryMs = 15_000;

// Before the pick each side may ask up to max_questions short questions (decision 0006 #8).
export function Questions({
  application,
  side,
  other,
  open,
}: {
  application: string;
  side: 'worker' | 'poster';
  other: string;
  open: boolean;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const online = useOnlineStatus();
  const thread = useQuery({
    ...questionsQuery(application),
    refetchInterval: open ? pollEveryMs : false,
  });
  const [body, setBody] = useState('');
  const [problem, setProblem] = useState<'blocked' | 'limit' | 'closed' | 'error' | null>(null);
  const [tooMany, setTooMany] = useState<number | null>(null);
  const until = useMemo(() => (tooMany === null ? null : deadlineIn(tooMany)), [tooMany]);
  const wait = useCountdown(until);

  const ask = useMutation({
    mutationFn: (text: string) =>
      api<{ data: Question; meta: QuestionCounts }>(
        `/applications/${encodeURIComponent(application)}/messages`,
        { method: 'POST', body: { body: text } },
      ),
    onSuccess: (answer) => {
      setBody('');
      client.setQueryData(questionsQuery(application).queryKey, (current) =>
        current ? { data: [...current.data, answer.data], meta: answer.meta } : current,
      );
    },
    onError: (error) => {
      if (!isApiError(error)) return setProblem('error');
      if (error.code === 'TOO_MANY_REQUESTS') return setTooMany(error.retryAfter ?? 60);
      if (error.code === 'CONTENT_BLOCKED') return setProblem('blocked');
      if (error.code === 'LIMIT_REACHED') {
        void thread.refetch();
        return setProblem('limit');
      }
      if (error.code === 'INVALID_TRANSITION') {
        void client.invalidateQueries({ queryKey: ['application', application] });
        return setProblem('closed');
      }
      setProblem('error');
    },
  });

  const items = thread.data?.data ?? [];
  const meta = thread.data?.meta;
  const mine = meta ? (side === 'worker' ? meta.worker_questions : meta.poster_questions) : 0;
  const theirs = meta ? (side === 'worker' ? meta.poster_questions : meta.worker_questions) : 0;
  const max = meta?.max_questions ?? 3;
  const full = mine >= max;
  const canAsk = open && problem !== 'closed';

  const send = (event: FormEvent) => {
    event.preventDefault();
    const text = body.trim();
    if (!text || ask.isPending || !online || wait > 0 || full) return;
    setProblem(null);
    ask.mutate(text);
  };

  return (
    <section aria-labelledby="questions-title" className="mt-5">
      <h2 id="questions-title" className="m-0 text-section">
        {t('application.questions')}
      </h2>
      {items.length === 0 ? (
        <p className="m-0 mt-2 text-[0.9375rem] text-muted">
          {t('application.noQuestions', { max })}
        </p>
      ) : (
        <ol className="m-0 mt-2 grid list-none gap-2 p-0">
          {items.map((item, index) => {
            const own = item.from === side;
            return (
              <li
                key={`${item.created_at}-${index}`}
                className={cn(
                  'max-w-[85%] rounded-card px-3 py-2 text-[0.9375rem]',
                  own ? 'ml-auto bg-pri-soft text-fg' : 'bg-soft text-fg',
                )}
              >
                <p className="m-0 break-words">{item.body}</p>
                <p className={cn('m-0 mt-0.5 text-[0.75rem]', own ? 'text-pri-ink' : 'text-muted')}>
                  {own ? t('application.you') : other} · {clock(item.created_at)}
                </p>
              </li>
            );
          })}
        </ol>
      )}
      {!open || problem === 'closed' ? (
        <p className="m-0 mt-3 text-[0.875rem] text-muted">{t('application.questionsClosed')}</p>
      ) : (
        canAsk && (
          <form noValidate onSubmit={send} className="mt-3">
            {full ? (
              <p className="m-0 rounded-control bg-soft px-3 py-2.5 text-[0.875rem] font-semibold">
                {t('application.limit', { max })}
              </p>
            ) : (
              <div className="flex items-end gap-2">
                <label htmlFor="question" className="sr-only">
                  {t('application.askLabel')}
                </label>
                <textarea
                  id="question"
                  rows={1}
                  value={body}
                  maxLength={bodyMax}
                  placeholder={t('application.ask', { name: other })}
                  aria-invalid={problem === 'blocked' || undefined}
                  aria-describedby={cn(problem === 'blocked' && 'question-error', 'question-left')}
                  onChange={(event) => {
                    setBody(event.target.value);
                    if (problem === 'blocked') setProblem(null);
                  }}
                  className={cn(field, 'mt-0 min-h-12 resize-none')}
                />
                <button
                  type="submit"
                  aria-label={t('application.sendQuestion')}
                  disabled={!body.trim() || !online || wait > 0}
                  aria-busy={ask.isPending || undefined}
                  className="grid size-12 flex-none place-items-center rounded-control bg-pri text-pri-fg disabled:opacity-50"
                >
                  <Send size={20} aria-hidden="true" />
                </button>
              </div>
            )}
            {problem === 'blocked' && (
              <FieldError id="question-error">{t('application.blocked')}</FieldError>
            )}
            {problem === 'error' && (
              <p role="alert" className="m-0 mt-1 text-[0.8125rem] font-semibold text-bad-ink">
                {t('application.error')}
              </p>
            )}
            <RetryNotice seconds={wait} deadline={until} className="mt-2">
              {(left) => <Trans i18nKey="application.tooMany" components={{ time: <>{left}</> }} />}
            </RetryNotice>
            <p id="question-left" className="m-0 mt-1 text-[0.8125rem] text-muted">
              {t('application.left', {
                mine: Math.max(0, max - mine),
                max,
                name: other,
                theirs: Math.max(0, max - theirs),
              })}
            </p>
          </form>
        )
      )}
    </section>
  );
}
