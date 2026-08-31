/*
 * Session, theme, feature flags and the Aura budget.
 *
 * Feature flags exist because §11 and §27 require Leaderboard / Aura Battle to be
 * off unless a product decision turns them on, and §1 requires the daily Aura
 * budget (UI-004) to stay configurable rather than hardcoded at 50.
 */

import { getSession } from '../api/tokens';
import { createStore } from './store';

export type Theme = 'dark' | 'light';

export interface Flags {
  /** UI-007 — conditional surface, off by default. */
  leaderboard: boolean;
  /** UI-008 — Phase 3, off by default. */
  auraBattle: boolean;
  /** UI-006 — discovery timing decision. */
  rising: boolean;
  topComments: boolean;
  /** UI-004 — when false, no budget UI is shown at all. */
  auraBudget: boolean;
  /** §10.7 — confirmation step before submitting Aura, where configured. */
  auraConfirmation: boolean;
  /** §10.5 — composer tools beyond text/image/video stay flagged. */
  composerPolls: boolean;
  saveAndShare: boolean;
}

export interface SessionState {
  /*
   * Derived from whether a token pair exists, never persisted on its own. A
   * separately stored "authed: true" would survive a revoked session and drop the
   * user into an app shell that 401s on every request.
   */
  authed: boolean;
  /** A stored session is being validated against the API. */
  booting: boolean;
  theme: Theme;
  flags: Flags;
  /** Configurable, not a fixed MVP requirement (§1). */
  auraBudgetTotal: number;
  auraBudgetLeft: number;
  reducedMotionOverride: boolean;
  offline: boolean;
  unread: number;
}

const STORAGE_KEY = 'aura.session.v1';

function load(): Partial<SessionState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<SessionState>) : {};
  } catch {
    return {};
  }
}

const defaults: SessionState = {
  authed: false,
  booting: getSession() !== null,
  theme: 'dark',
  flags: {
    leaderboard: false,
    auraBattle: false,
    rising: true,
    topComments: true,
    auraBudget: true,
    auraConfirmation: false,
    composerPolls: false,
    saveAndShare: true,
  },
  auraBudgetTotal: 50,
  auraBudgetLeft: 50,
  reducedMotionOverride: false,
  offline: false,
  unread: 0,
};

const persisted = load();
export const session = createStore<SessionState>({
  ...defaults,
  ...persisted,
  // Preferences are restored; auth state is not — it belongs to the token store.
  authed: defaults.authed,
  booting: defaults.booting,
  flags: { ...defaults.flags, ...(persisted.flags ?? {}) },
});

session.subscribe(() => {
  const s = session.get();
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        theme: s.theme,
        flags: s.flags,
        auraBudgetTotal: s.auraBudgetTotal,
        auraBudgetLeft: s.auraBudgetLeft,
        reducedMotionOverride: s.reducedMotionOverride,
      }),
    );
  } catch {
    /* private mode — the prototype still works, it just forgets. */
  }
  document.documentElement.dataset.theme = s.theme;
  document.documentElement.dataset.reducedMotion = s.reducedMotionOverride ? 'true' : 'false';
});

export const applyTheme = () => {
  document.documentElement.dataset.theme = session.get().theme;
};

export const toggleTheme = () =>
  session.set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' }));

export const setFlag = <K extends keyof Flags>(key: K, value: Flags[K]) =>
  session.set((s) => ({ flags: { ...s.flags, [key]: value } }));

export const spendBudget = (amount: number) =>
  session.set((s) => ({ auraBudgetLeft: Math.max(0, s.auraBudgetLeft - amount) }));

export const canAfford = (amount: number) => {
  const s = session.get();
  return !s.flags.auraBudget || s.auraBudgetLeft >= amount;
};
