/*
 * Global navigation (Design Spec §9).
 *  - Mobile: bottom nav, Home / Explore / Create / Activity / Profile
 *  - Desktop: persistent left rail + centered content + optional right rail (§9.2)
 *  - Active destination has a strong state; Create is prominent but doesn't
 *    overpower the brand; unread Activity uses a subtle dot, not a red counter (§9.3)
 */

import type { ReactNode } from 'react';
import { Link, navigate, useRoute } from '../../app/router';
import { session } from '../../state/session';
import { cx } from '../../lib/format';
import { Icon, type IconName } from '../../design-system/Icon';

interface Destination {
  to: string;
  label: string;
  icon: IconName;
  activeIcon: IconName;
  match: (path: string) => boolean;
}

const DESTINATIONS: Destination[] = [
  { to: '/home', label: 'Home', icon: 'home', activeIcon: 'home-fill', match: (p) => p === '/home' || p.startsWith('/post') },
  { to: '/explore', label: 'Explore', icon: 'search', activeIcon: 'search', match: (p) => p.startsWith('/explore') },
  { to: '/create', label: 'Create', icon: 'plus', activeIcon: 'plus', match: (p) => p.startsWith('/create') },
  { to: '/activity', label: 'Activity', icon: 'bell', activeIcon: 'bell-fill', match: (p) => p.startsWith('/activity') },
  // No id in the link. Nav destinations are static, but the signed-in user's id is
  // not known until a session exists — so the id has to be resolved by the Profile
  // screen, not baked into a constant. (This carried a mock fixture id, `u_me`,
  // which the API correctly rejected as not a UUID.)
  { to: '/profile', label: 'Profile', icon: 'user', activeIcon: 'user-fill', match: (p) => p.startsWith('/profile') },
];

export function BottomNav() {
  const { path } = useRoute();
  const unread = session.useSelector((s) => s.unread);

  return (
    <nav className="bottom-nav" aria-label="Primary">
      <ul>
        {DESTINATIONS.map((d) => {
          const active = d.match(path);
          const isCreate = d.to === '/create';
          return (
            <li key={d.to}>
              <Link
                to={d.to}
                className={cx('nav-item', active && 'is-active', isCreate && 'is-create')}
                aria-current={active ? 'page' : undefined}
              >
                <span className="nav-icon">
                  <Icon name={active ? d.activeIcon : d.icon} size={isCreate ? 22 : 23} />
                  {d.to === '/activity' && unread > 0 && (
                    <span className="nav-dot" aria-hidden="true" />
                  )}
                </span>
                <span className="nav-label t-micro">{d.label}</span>
                {d.to === '/activity' && unread > 0 && (
                  <span className="sr-only">{unread} unread</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SideRail() {
  const { path } = useRoute();
  const { unread, theme } = session.useSelector((s) => ({ unread: s.unread, theme: s.theme }));

  return (
    <nav className="side-rail" aria-label="Primary">
      <Link to="/home" className="brand brand-rail" aria-label="Aura, home">
        <BrandMark size={34} />
        <span className="t-h3 brand-word">Aura</span>
      </Link>

      <ul className="rail-list">
        {DESTINATIONS.filter((d) => d.to !== '/create').map((d) => {
          const active = d.match(path);
          return (
            <li key={d.to}>
              <Link to={d.to} className={cx('rail-item', active && 'is-active')} aria-current={active ? 'page' : undefined}>
                <span className="nav-icon">
                  <Icon name={active ? d.activeIcon : d.icon} size={22} />
                  {d.to === '/activity' && unread > 0 && <span className="nav-dot" aria-hidden="true" />}
                </span>
                <span className="t-body-lg">{d.label}</span>
                {d.to === '/activity' && unread > 0 && <span className="sr-only">{unread} unread</span>}
              </Link>
            </li>
          );
        })}
        <li>
          <Link to="/settings" className={cx('rail-item', path === '/settings' && 'is-active')}>
            <span className="nav-icon">
              <Icon name="settings" size={22} />
            </span>
            <span className="t-body-lg">Settings</span>
          </Link>
        </li>
      </ul>

      <button type="button" className="rail-create" onClick={() => navigate('/create')}>
        <Icon name="plus" size={19} strokeWidth={2.2} />
        <span className="t-label">Create</span>
      </button>

      <p className="rail-foot t-micro dim">
        Aura prototype · {theme} theme
        <br />
        Design spec 06 · AURA-UI-001
      </p>
    </nav>
  );
}

export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size, borderRadius: size * 0.3 }} aria-hidden="true">
      <svg viewBox="0 0 32 32" width={size * 0.6} height={size * 0.6} fill="currentColor">
        <path d="M16 5.5l7.6 21h-4.7l-1.4-4.2h-7.7L8.4 26.5H3.7L11.3 5.5h4.7zm-.5 6.3l-2.6 7.5h5.2l-2.6-7.5z" />
      </svg>
    </span>
  );
}

/** Top app bar (§8.3). `sticky` keeps the primary action reachable while scrolling. */
export function TopAppBar({
  title,
  back = false,
  actions,
  children,
  transparent = false,
}: {
  title?: ReactNode;
  back?: boolean;
  actions?: ReactNode;
  children?: ReactNode;
  transparent?: boolean;
}) {
  return (
    <header className={cx('app-bar', transparent && 'is-transparent')}>
      <div className="app-bar-row">
        {back ? (
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            aria-label="Go back"
            onClick={() => {
              if (window.history.length > 1) window.history.back();
              else navigate('/home');
            }}
          >
            <Icon name="back" size={20} />
          </button>
        ) : null}
        <div className="app-bar-title">{title}</div>
        <div className="app-bar-actions">{actions}</div>
      </div>
      {children}
    </header>
  );
}
