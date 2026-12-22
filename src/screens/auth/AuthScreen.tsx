import { useEffect, type FormEvent, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { fallbackLang } from '@/i18n';
import { PwaRoot } from '@/pwa/PwaRoot';
import { cn } from '@/lib/utils';

export function AuthScreen({
  title,
  back,
  top,
  banner,
  footer,
  onSubmit,
  welcome = false,
  centered = false,
  copy,
  barTitle = false,
  backInHistory = false,
  children,
}: {
  title: ReactNode;
  back?: string;
  top?: ReactNode;
  banner?: ReactNode;
  footer?: ReactNode;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  welcome?: boolean;
  centered?: boolean;
  /** The screen's i18n namespace; a screen not yet in Filipino is marked English. */
  copy?: string;
  /** The title sits in the bar next to Back, as on the profile screens. */
  barTitle?: boolean;
  /** Back returns to the screen this one was opened from; `back` is only the fallback. */
  backInHistory?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const opened = useLocation().key !== 'default';
  const titleText = typeof title === 'string' ? title : null;
  useEffect(() => {
    if (titleText) document.title = `${titleText} · Bayanihan`;
  }, [titleText]);

  const frame =
    'flex w-full flex-1 flex-col md:mx-auto md:max-w-[480px] lg:my-auto lg:max-w-[400px] lg:flex-none lg:pb-16';

  const content = (
    <>
      {back && (
        <div
          className={cn(
            'flex min-h-14 items-center pt-[calc(0.5rem+env(safe-area-inset-top))] pr-2 pb-1 pl-2',
            !barTitle && 'lg:hidden',
          )}
        >
          <Link
            to={back}
            aria-label={t('common.back')}
            onClick={(event) => {
              if (backInHistory && opened) {
                event.preventDefault();
                void navigate(-1);
              }
            }}
            className="grid size-11 place-items-center rounded-full text-fg"
          >
            <ChevronLeft size={24} aria-hidden="true" />
          </Link>
          {barTitle && (
            <h1
              tabIndex={-1}
              className="m-0 ml-1 text-[1.25rem] leading-tight font-bold focus:outline-none"
            >
              {title}
            </h1>
          )}
        </div>
      )}
      {top}
      <div
        className={cn(
          'px-4 pb-(--update-prompt-space,0px) lg:px-0',
          welcome
            ? 'flex flex-1 flex-col justify-center px-6 pb-40 lg:flex-none lg:pb-0'
            : centered
              ? 'flex flex-1 flex-col justify-center pb-10 text-center lg:flex-none'
              : back || top
                ? 'flex-1 pt-1 lg:flex-none'
                : 'flex-1 pt-[calc(4rem+env(safe-area-inset-top))] lg:flex-none lg:pt-1',
        )}
      >
        {banner}
        {!(barTitle && back) && (
          <h1
            tabIndex={-1}
            className={cn(
              'focus:outline-none',
              welcome
                ? 'mt-2 mb-1.5 text-[1.75rem] leading-[34px] font-bold tracking-[-0.02em] lg:sr-only'
                : centered
                  ? 'order-2 mt-3 mb-1 text-section'
                  : 'mt-2 mb-1.5 text-title',
            )}
          >
            {title}
          </h1>
        )}
        {children}
      </div>
      <div
        className={cn(
          'sticky bottom-0 z-10 mt-auto lg:static lg:mt-0',
          footer &&
            'border-t border-line bg-card px-4 pt-1 pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:border-t-0 md:bg-bg lg:bg-transparent lg:p-0',
        )}
      >
        <div className="relative lg:fixed lg:bottom-0 lg:left-0 lg:w-[30rem]">
          <PwaRoot />
        </div>
        {footer && <div className="flex flex-col lg:flex-col-reverse">{footer}</div>}
      </div>
    </>
  );

  const lang = copy ? fallbackLang(`${copy}.title`) : undefined;
  return onSubmit ? (
    <form noValidate onSubmit={onSubmit} className={frame} lang={lang}>
      {content}
    </form>
  ) : (
    <div className={frame} lang={lang}>
      {content}
    </div>
  );
}

export function PrimaryButton({
  children,
  disabled,
  type = 'submit',
  onClick,
  form,
  ariaDisabled,
}: {
  children: ReactNode;
  disabled?: boolean;
  type?: 'submit' | 'button';
  onClick?: () => void;
  form?: string;
  ariaDisabled?: boolean;
}) {
  return (
    <button
      type={type}
      form={form}
      aria-disabled={ariaDisabled ? true : undefined}
      disabled={disabled}
      onClick={onClick}
      className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-pri px-4 text-[0.9375rem] font-bold text-pri-fg disabled:opacity-50 aria-disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
    />
  );
}

export const secondaryButton =
  'flex min-h-12 w-full items-center justify-center rounded-control px-4 text-[0.9375rem] font-bold text-fg';

export const primaryButton =
  'mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-pri px-4 text-[0.9375rem] font-bold text-pri-fg disabled:opacity-50';
