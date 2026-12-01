import type { ReactNode } from 'react';
import { CircleAlert, Clock, Info, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

type Tone = 'bad' | 'warn' | 'pri';

const tones: Record<Tone, { className: string; icon: LucideIcon }> = {
  bad: { className: 'bg-bad-soft text-bad-ink', icon: CircleAlert },
  warn: { className: 'bg-warn-soft text-warn-ink', icon: Clock },
  pri: { className: 'bg-pri-soft text-pri-ink', icon: Info },
};

export function Alert({
  tone = 'bad',
  icon,
  role,
  className,
  children,
}: {
  tone?: Tone;
  icon?: LucideIcon;
  role?: 'alert' | 'status';
  className?: string;
  children: ReactNode;
}) {
  const Icon = icon ?? tones[tone].icon;
  return (
    <div
      role={role}
      className={cn(
        'flex items-start gap-2.5 rounded-control px-3 py-2.5 text-[0.875rem] leading-[1.4] font-semibold',
        tones[tone].className,
        className,
      )}
    >
      <Icon size={18} aria-hidden="true" className="mt-px flex-none" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function FormAlert(props: Omit<Parameters<typeof Alert>[0], 'role'>) {
  return <Alert role="alert" {...props} />;
}
