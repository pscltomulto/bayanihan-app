import { NavLink } from 'react-router';
import { navItems } from './nav-items';

const post = navItems.find((item) => item.primary);
const sections = navItems.filter((item) => !item.primary);

export function NavRail() {
  return (
    <nav
      aria-label="Main"
      data-testid="nav-rail"
      className="sticky top-0 hidden h-dvh w-[calc(6rem+env(safe-area-inset-left))] flex-none flex-col items-center gap-3 border-r border-line bg-card pt-[calc(1rem+env(safe-area-inset-top))] pb-4 pl-[env(safe-area-inset-left)] lg:flex"
    >
      <svg
        viewBox="0 0 512 512"
        width="44"
        height="44"
        role="img"
        aria-label="Bayanihan"
        className="rounded-card"
      >
        <rect width="512" height="512" fill="#0F766E" />
        <g fill="#FFFFFF">
          <path d="M256 118 392 232h-46L256 157l-90 75h-46Z" />
          <rect x="150" y="244" width="212" height="22" rx="11" />
          <circle cx="196" cy="304" r="24" />
          <circle cx="316" cy="304" r="24" />
          <path d="M156 392c0-34 18-56 40-56s40 22 40 56Zm120 0c0-34 18-56 40-56s40 22 40 56Z" />
        </g>
      </svg>
      {post && (
        <NavLink
          to={post.to}
          aria-label={post.label}
          className="mt-2 mb-3 grid size-14 place-items-center rounded-[1rem] bg-pri text-pri-fg shadow-soft aria-[current=page]:ring-3 aria-[current=page]:ring-pri-soft aria-[current=page]:ring-offset-3 aria-[current=page]:ring-offset-card"
        >
          <post.icon size={26} aria-hidden="true" />
        </NavLink>
      )}
      <ul className="m-0 flex list-none flex-col items-center gap-3 p-0">
        {sections.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              className={({ isActive }) =>
                `grid min-w-14 justify-items-center gap-1 rounded-control text-label ${
                  isActive ? 'font-bold text-pri-ink' : 'font-medium text-muted'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`grid h-8 w-14 place-items-center rounded-full ${isActive ? 'bg-pri-soft' : ''}`}
                  >
                    <Icon size={24} aria-hidden="true" />
                  </span>
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
