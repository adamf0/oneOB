import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../auth';
import { useTheme } from '../theme';
import { BrandMark, SunMoonIcon } from './Icons';

const NAV_ITEMS = [
  { to: '/problems', label: 'Problem Finder', mobileLabel: 'Problems' },
  { to: '/sessions', label: 'Sessions', mobileLabel: 'Sessions' },
  { to: '/projects', label: 'Projects', mobileLabel: 'Projects' },
  { to: '/docs', label: 'Docs', mobileLabel: 'Docs' },
  { to: '/team', label: 'Team', mobileLabel: 'Team' },
];

export function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-dvh flex flex-col">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header
        className="sticky top-0 z-30 border-b"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="mx-auto max-w-[1400px] px-4 sm:px-6 flex items-center justify-between gap-4 h-14">
          <div className="flex items-center gap-6 min-w-0">
            <NavLink
              to="/problems"
              className="inline-flex items-center gap-2 text-base font-bold tracking-tight whitespace-nowrap no-underline"
              style={{ color: 'var(--ink-primary)' }}
            >
              <BrandMark />
              <span>SessionReplay</span>
            </NavLink>

            <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className="px-3 py-1.5 text-sm font-medium rounded-md no-underline min-h-11 inline-flex items-center transition-colors"
                  style={({ isActive }) => ({
                    color: isActive ? 'var(--accent)' : 'var(--ink-muted)',
                    backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                    fontWeight: isActive ? 600 : 500,
                  })}
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {user && (
              <span
                className="hidden lg:inline-flex items-center gap-2 text-xs px-2.5 py-1 border rounded-full"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--ink-muted)',
                }}
              >
                <span style={{ color: 'var(--ink-primary)' }} className="font-medium">
                  {user.name}
                </span>
                <span className="font-mono-data uppercase text-[11px]">{user.role}</span>
              </span>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="min-h-11 px-3 py-1.5 text-xs font-medium border rounded-md cursor-pointer inline-flex items-center gap-1.5"
              style={{
                borderColor: 'var(--border-control)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--ink-primary)',
              }}
              aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            >
              <SunMoonIcon dark={theme === 'dark'} />
              <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
            </button>

            <button
              type="button"
              onClick={logout}
              className="min-h-11 px-3 py-1.5 text-xs font-medium border rounded-md cursor-pointer"
              style={{
                borderColor: 'var(--border-control)',
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--ink-primary)',
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="flex-1 mx-auto w-full max-w-[1400px] px-4 sm:px-6 py-5 md:py-6 pb-24 md:pb-8"
      >
        {children}
      </main>

      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t grid grid-cols-5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className="min-h-12 flex items-center justify-center text-[11px] sm:text-xs font-semibold no-underline border-t-2"
            style={({ isActive }) => ({
              color: isActive ? 'var(--accent)' : 'var(--ink-muted)',
              borderColor: isActive ? 'var(--accent)' : 'transparent',
            })}
          >
            {item.mobileLabel}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
