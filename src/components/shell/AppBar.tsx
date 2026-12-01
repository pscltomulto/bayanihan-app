import type { Ref } from 'react';
import { Link } from 'react-router';
import { Bell } from 'lucide-react';

type AppBarProps = {
  title: string;
  headingRef: Ref<HTMLHeadingElement>;
};

export function AppBar({ title, headingRef }: AppBarProps) {
  return (
    <header className="flex min-h-14 items-center gap-1 pt-[calc(0.5rem+env(safe-area-inset-top))] pr-2 pb-1 pl-4 lg:pt-[calc(0.75rem+env(safe-area-inset-top))] lg:pr-6 lg:pb-0 lg:pl-6">
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="m-0 min-w-0 flex-1 text-title focus:outline-none"
      >
        {title}
      </h1>
      <Link
        to="/notifications"
        aria-label="Notifications"
        className="grid size-11 flex-none place-items-center rounded-full text-fg"
      >
        <Bell size={24} aria-hidden="true" />
      </Link>
    </header>
  );
}
