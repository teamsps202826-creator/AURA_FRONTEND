/*
 * Minimal hash router. A router library would add more bytes than this whole
 * module for features the prototype doesn't use.
 *
 * §9.3 requirements it implements: deep links restore the right context, and back
 * navigation restores feed scroll position.
 */

import { useCallback, useEffect, useSyncExternalStore } from 'react';

export interface Route {
  path: string;
  segments: string[];
  query: URLSearchParams;
}

const listeners = new Set<() => void>();
let current = parse();

function parse(): Route {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [pathname, qs = ''] = raw.split('?');
  const path = pathname || '/';
  return {
    path,
    segments: path.split('/').filter(Boolean),
    query: new URLSearchParams(qs),
  };
}

function emit() {
  current = parse();
  listeners.forEach((l) => l());
}

window.addEventListener('hashchange', emit);

/** Scroll offsets keyed by path, so returning to the feed lands where you left. */
const scrollMemory = new Map<string, number>();

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  scrollMemory.set(current.path, window.scrollY);
  const next = to.startsWith('#') ? to : `#${to}`;
  if (opts.replace) {
    window.history.replaceState(null, '', next);
    emit();
  } else {
    window.location.hash = next;
  }
}

export function back() {
  if (window.history.length > 1) window.history.back();
  else navigate('/home');
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => current,
    () => current,
  );
}

/** Restores a remembered offset for the current path, else scrolls to top. */
export function useScrollRestoration(path: string, ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const y = scrollMemory.get(path);
    window.scrollTo({ top: y ?? 0, behavior: 'auto' });
  }, [path, ready]);
}

export function useNavigate() {
  return useCallback(navigate, []);
}

/** Anchor that keeps middle-click / open-in-new-tab working. */
export function Link({
  to,
  children,
  className,
  onClick,
  ...rest
}: {
  to: string;
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
} & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'onClick'>) {
  return (
    <a
      href={`#${to}`}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        onClick?.();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
