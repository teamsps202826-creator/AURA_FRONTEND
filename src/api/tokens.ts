/*
 * Session tokens.
 *
 * The backend issues a short-lived JWT access token (15 min) plus an opaque refresh
 * token that rotates on every use and revokes its whole family if a consumed token
 * is ever replayed. That rotation is what makes persisting the pair here tolerable:
 * a stolen refresh token is single-use, and using it locks the thief and the real
 * user out together, which is loud rather than silent.
 *
 * localStorage is still readable by any script on the origin. The right production
 * answer is an httpOnly cookie for the refresh token; that requires a cookie-based
 * session on the API, so it is called out here rather than pretended away.
 */

const STORAGE_KEY = 'aura.auth.v1';

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  /** Epoch ms at which the access token stops being accepted. */
  expiresAt: number;
  userId: string;
}

let current: StoredSession | null = load();
const listeners = new Set<(session: StoredSession | null) => void>();

function load(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    // A partially written or hand-edited record is treated as no session at all —
    // half a session produces confusing 401s instead of a clean login screen.
    if (!parsed.accessToken || !parsed.refreshToken || !parsed.userId) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken,
      expiresAt: Number(parsed.expiresAt ?? 0),
      userId: parsed.userId,
    };
  } catch {
    return null;
  }
}

function persist(): void {
  try {
    if (current) localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* Private mode: the session still works, it just does not survive a reload. */
  }
}

export const getSession = (): StoredSession | null => current;

export const getAccessToken = (): string | null => current?.accessToken ?? null;

export const getRefreshToken = (): string | null => current?.refreshToken ?? null;

/** True when the access token is expired or close enough that a refresh is due. */
export function isAccessTokenStale(skewMs = 30_000): boolean {
  if (!current) return false;
  return Date.now() + skewMs >= current.expiresAt;
}

export function setSession(next: StoredSession | null): void {
  current = next;
  persist();
  listeners.forEach((listener) => listener(current));
}

export function clearSession(): void {
  setSession(null);
}

/** Notified on login, logout, and every token rotation. */
export function onSessionChange(listener: (session: StoredSession | null) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
