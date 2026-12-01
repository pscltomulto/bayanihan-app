import { Link } from 'react-router';
import { Bell } from 'lucide-react';

export function AppBar() {
  return (
    <header className="absolute top-0 right-0 z-10 pt-[calc(0.5rem+env(safe-area-inset-top))] pr-[calc(0.5rem+env(safe-area-inset-right))] lg:pt-[calc(0.75rem+env(safe-area-inset-top))] lg:pr-[calc(1.5rem+env(safe-area-inset-right))]">
      <Link
        to="/notifications"
        aria-label="Notifications"
        className="grid size-11 place-items-center rounded-full text-fg"
      >
        <Bell size={24} aria-hidden="true" />
      </Link>
    </header>
  );
}
