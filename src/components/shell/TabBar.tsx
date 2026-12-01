import { NavLink } from 'react-router';
import { navItems } from './nav-items';

export function TabBar() {
  return (
    <nav
      aria-label="Main"
      data-testid="tab-bar"
      className="sticky bottom-0 z-10 flex min-h-[calc(72px+env(safe-area-inset-bottom))] border-t border-line bg-card pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] lg:hidden"
    >
      <ul className="mx-auto grid w-full max-w-[600px] list-none grid-cols-5 p-0">
        {navItems.map(({ to, label, icon: Icon, primary }) => (
          <li key={to} className="flex min-w-0 items-center justify-center p-1.5">
            {primary ? (
              <NavLink
                to={to}
                aria-label={label}
                className="-mt-5 grid size-14 flex-none place-items-center rounded-full bg-pri text-pri-fg shadow-soft"
              >
                <Icon size={26} aria-hidden="true" />
              </NavLink>
            ) : (
              <NavLink
                to={to}
                className={({ isActive }) =>
                  `flex min-h-11 min-w-0 flex-1 flex-col self-stretch items-center justify-center gap-1 rounded-control px-0.5 text-center text-label leading-[1.15] ${
                    isActive ? 'font-bold text-pri-ink' : 'font-medium text-muted'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`grid h-[30px] w-14 place-items-center rounded-full ${isActive ? 'bg-pri-soft' : ''}`}
                    >
                      <Icon size={24} aria-hidden="true" />
                    </span>
                    <span className="line-clamp-2">{label}</span>
                  </>
                )}
              </NavLink>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
