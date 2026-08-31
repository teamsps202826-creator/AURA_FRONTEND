/*
 * Where the API lives.
 *
 * The default is the relative path `/api/v1`, which the Vite dev server proxies to
 * the backend (see vite.config.ts). Same-origin by default is deliberate: it means
 * no CORS preflight on every request in development, and in production the app can
 * be served from behind the same reverse proxy as the API with no rebuild.
 *
 * Point VITE_API_URL at an absolute origin to talk to a deployed backend instead.
 */

export const API_BASE = (import.meta.env.VITE_API_URL ?? '/api/v1').replace(/\/+$/, '');

/**
 * Client-side ceiling on a single request. Slightly above the server's own
 * REQUEST_TIMEOUT_MS (15s) so a server-side timeout — which carries a useful error
 * code — wins the race against the client giving up with a generic network error.
 */
export const REQUEST_TIMEOUT_MS = Number(import.meta.env.VITE_API_TIMEOUT_MS ?? 20_000);

/** Uploads move real bytes and get their own, longer budget. */
export const UPLOAD_TIMEOUT_MS = 120_000;

/** Retry policy for requests that are safe to repeat. */
export const RETRY = {
  attempts: 3,
  baseDelayMs: 250,
  maxDelayMs: 4_000,
} as const;
