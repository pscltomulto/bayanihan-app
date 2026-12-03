import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const tones = {
  neutral: 'bg-soft text-fg',
  pri: 'bg-pri-soft text-pri-ink',
  ok: 'bg-ok-soft text-ok-ink',
  warn: 'bg-warn-soft text-warn-ink',
  bad: 'bg-bad-soft text-bad-ink',
};

// The centred icon, title and text used by empty, blocked and result states (u0 "bstate").
export function StateBlock({
  icon,
  tone,
  title,
  children,
  className,
}: {
  icon: ReactNode;
  tone: keyof typeof tones;
  title: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('grid justify-items-center gap-1 px-2 py-6 text-center', className)}>
      <span className={cn('grid size-16 place-items-center rounded-full', tones[tone])}>
        {icon}
      </span>
      <h2 className="mt-3 mb-0 text-section">{title}</h2>
      {children}
    </div>
  );
}

export const stateText = 'm-0 mb-2 max-w-[300px] text-[0.9375rem] text-muted';

export const stateButton =
  'mt-2 flex min-h-12 w-full max-w-80 items-center justify-center rounded-control bg-pri px-4 text-[0.9375rem] font-bold text-pri-fg';

export const stateOutline =
  'mt-2 flex min-h-12 w-full max-w-80 items-center justify-center rounded-control border border-line bg-card px-4 text-[0.9375rem] font-bold text-fg';

export const stateGhost =
  'flex min-h-12 w-full max-w-80 items-center justify-center rounded-control px-4 text-[0.9375rem] font-bold text-fg';
