import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LogIn, LogOut, Menu, Moon, Sun, User, X } from 'lucide-react';
import { NAV_ITEMS } from '../constants';
import { auth, onAuthStateChanged, signOut } from '../services/firebase';
import { useTheme } from '../lib/theme';
import { cx } from '../lib/cx';
import { IconButton } from './ui';

/** Burette-and-flask mark, drawn in the current text colour. */
const LogoMark: React.FC = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M9 2.5h6M10 2.5v6.2L4.6 18.4A2 2 0 0 0 6.4 21.5h11.2a2 2 0 0 0 1.8-3.1L14 8.7V2.5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M7.2 15.5h9.6" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

// The landing page lives at "/".
const ITEMS = NAV_ITEMS.map((i) => (i.path === '/home' ? { ...i, path: '/' } : i));

const Navbar: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<any>(null);
  const { theme, toggle } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u)), []);
  useEffect(() => setOpen(false), [location.pathname]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      navigate('/login');
    } catch (error) {
      console.error('Logout Error:', error);
    }
  };

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    cx(
      'relative inline-flex min-h-11 items-center px-3 text-sm font-medium transition-colors duration-150',
      isActive
        ? "text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-primary after:content-['']"
        : 'text-muted hover:text-ink'
    );

  return (
    <header className="sticky top-0 z-40 h-14 border-b border-line bg-surface">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <div className="flex h-full items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" className="-ml-1 inline-flex min-h-11 items-center gap-2 rounded-md px-1 text-ink">
          <LogoMark />
          <span className="text-lg font-semibold tracking-tight">Vijnana Lab</span>
        </Link>

        <nav aria-label="Main" className="hidden flex-1 md:block">
          <ul className="flex items-center gap-1">
            {ITEMS.filter((i) => i.path !== '/').map((item) => (
              <li key={item.path}>
                <NavLink to={item.path} className={linkCls}>
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-1">
          <IconButton label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggle}>
            {theme === 'dark' ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
          </IconButton>

          <div className="hidden items-center gap-1 md:flex">
            {user ? (
              <>
                <Link to="/profile" className="inline-flex min-h-11 items-center gap-2 rounded-md px-2 text-sm text-ink hover:bg-sunken">
                  <span className="inline-flex size-7 items-center justify-center rounded-full border border-line-strong text-xs font-semibold">
                    {user.displayName ? user.displayName.charAt(0).toUpperCase() : <User size={14} aria-hidden="true" />}
                  </span>
                  <span className="hidden lg:inline">{user.displayName?.split(' ')[0] || 'Profile'}</span>
                </Link>
                <IconButton label="Log out" onClick={handleLogout}>
                  <LogOut size={20} aria-hidden="true" />
                </IconButton>
              </>
            ) : (
              <Link
                to="/login"
                className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line-strong px-3 text-sm font-medium text-ink hover:bg-sunken"
              >
                <LogIn size={16} aria-hidden="true" />
                Log in
              </Link>
            )}
          </div>

          <IconButton label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="mobile-nav" className="md:hidden" onClick={() => setOpen((o) => !o)}>
            {open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </IconButton>
        </div>
      </div>

      {open && (
        <nav id="mobile-nav" aria-label="Main" className="border-b border-line bg-surface px-4 pb-4 md:hidden">
          <ul className="flex flex-col">
            {ITEMS.map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  end={item.path === '/'}
                  className={({ isActive }) =>
                    cx('flex min-h-12 items-center border-b border-line text-base', isActive ? 'font-semibold text-ink' : 'text-muted')
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
            <li className="pt-3">
              {user ? (
                <div className="flex gap-2">
                  <Link to="/profile" className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-line-strong text-ink">
                    Profile
                  </Link>
                  <button type="button" onClick={handleLogout} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-line-strong text-ink">
                    Log out
                  </button>
                </div>
              ) : (
                <Link to="/login" className="inline-flex min-h-11 w-full items-center justify-center rounded-md border border-line-strong text-ink">
                  Log in
                </Link>
              )}
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
};

export default Navbar;
