import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { navItems } from './nav-items';

export function TabBar() {
  const { t } = useTranslation();
  return (
    <nav
      aria-label={t('shell.mainNav')}
      data-testid="tab-bar"
      className="flex min-h-[calc(72px+env(safe-area-inset-bottom))] border-t border-line bg-card pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] lg:hidden"
    >
      {/* At large text a tab grows to its longest word. The + and the gaps are in pixels and the labels stop at 5.8vw, or the four words would not fit a 320 px phone. */}
      <ul className="mx-auto grid w-full max-w-[600px] list-none grid-cols-[repeat(5,minmax(min-content,1fr))] p-0">
        {navItems.map(({ to, label, icon: Icon, primary }) => (
          <li key={to} className="flex items-center justify-center px-[2px] py-1.5">
            {primary ? (
              <NavLink
                to={to}
                aria-label={t(`shell.nav.${label}`)}
                className="-mt-[20px] grid size-[56px] flex-none place-items-center rounded-full bg-pri text-pri-fg shadow-soft"
              >
                <Icon size={26} aria-hidden="true" />
              </NavLink>
            ) : (
              <NavLink
                to={to}
                className={({ isActive }) =>
                  `flex min-h-11 min-w-[44px] flex-1 flex-col self-stretch items-center justify-center gap-1 rounded-control text-center text-label text-[length:min(0.75rem,5.8vw)] leading-[1.15] focus-visible:-outline-offset-3 ${
                    isActive ? 'font-bold text-pri-ink' : 'font-medium text-muted'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`grid h-[30px] w-full max-w-[56px] place-items-center rounded-full ${isActive ? 'bg-pri-soft' : ''}`}
                    >
                      <Icon size={24} aria-hidden="true" />
                    </span>
                    <span className="line-clamp-2">{t(`shell.nav.${label}`)}</span>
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
