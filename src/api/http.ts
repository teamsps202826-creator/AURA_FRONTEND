/*
 * HTTP transport for the Aura API.
 *
 * This is the only module that knows about fetch, envelopes, tokens or retries.
 * Everything above it (client.ts) reads as plain domain calls.
 *
 * The four behaviours that matter, and why:
 *
 *   Envelope unwrapping — the API answers `{data, meta}` or `{error}` (§5, §6). The
 *   error branch is the *only* place a failure is turned into an exception, so no
 *   screen ever has to guess whether a 200 body is a result or a problem.
 *
 *   Token refresh, single-flight — a screen that fires four requests at once will
 *   get four 401s the moment an access token expires. Refreshing per-response would
 *   send four refresh calls, and the backend revokes the whole session family when a
 *   rotated refresh token is replayed (§7.3). So exactly one refresh is ever in
 *   flight; the others await it.
 *
 *   Retry only where it is safe — GETs and explicitly idempotent writes. A POST
 *   without an Idempotency-Key is never retried, because "the response was lost" and
 *   "the write did not happen" are indistinguishable from here.
 *
 *   Copy that means something — the API's messages are accurate but neutral. The UI
 *   needs sentences a person can act on, so codes are mapped to product copy and the
 *   raw code is kept on the error for the code that wants to branch on it.
 */

import { API_BASE, REQUEST_TIMEOUT_MS, RETRY } from './config';
import { DUMMY_API, dummyFetch } from './dummy';
import {
  clearSession,
  getAccessToken,
  getRefreshToken,
  isAccessTokenStale,
  setSession,
} from './tokens';

/* ---- error ---------------------------------------------------------------- */

export interface FieldError {
  field: string;
  code: string;
  message: string;
}

/**
 * `code` keeps the coarse union the UI already switches on; `apiCode` carries the
 * exact backend vocabulary for callers that need to be precise (`NOT_ELIGIBLE` vs
 * `RATE_LIMITED` read very differently to a user).
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: 'network' | 'rejected' | 'not_found' | 'auth' = 'network',
    readonly apiCode: string = 'NETWORK_ERROR',
    readonly status = 0,
    readonly retryable = false,
    readonly details: FieldError[] = [],
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Failure injection for the Settings dev drawer — unchanged from the prototype. */
export const failure = {
  rate: 0,
  offline: false,
};

/**
 * User-facing copy per error code. Anything unmapped falls back to the server's own
 * message, which is always safe to show — the API never leaks internals into it.
 */
const COPY: Record<string, string> = {
  AUTH_REQUIRED: 'Log in to do that.',
  AUTH_INVALID: 'Your session expired. Log in again.',
  FORBIDDEN: "You don't have access to that.",
  RESOURCE_NOT_FOUND: 'That content is no longer available.',
  NOT_ELIGIBLE: "That isn't available for this one.",
  CONTENT_RESTRICTED: 'This content is restricted.',
  CONFLICT: 'Something changed while you were working. Try again.',
  IDEMPOTENCY_IN_PROGRESS: 'Still processing your last try. Give it a second.',
  RATE_LIMITED: "You're going a bit fast. Try again in a moment.",
  PAYLOAD_TOO_LARGE: 'That file is too big.',
  UNSUPPORTED_MEDIA_TYPE: "That file type isn't supported.",
  FEATURE_DISABLED: "That isn't switched on right now.",
  DEPENDENCY_UNAVAILABLE: "We're having trouble reaching part of the service. Try again.",
  SERVICE_OVERLOADED: 'Things are busy right now. Try again shortly.',
  SERVICE_SHUTTING_DOWN: 'The service is restarting. Try again in a moment.',
  TIMEOUT: 'That took too long. Try again.',
  INTERNAL_ERROR: "That didn't go through. Try again.",
  VALIDATION_ERROR: 'Check the highlighted fields.',
};

/** 401/403 map to `auth`, 404 to `not_found`, other 4xx to `rejected`. */
function coarseCode(status: number): ApiError['code'] {
  if (status === 401) return 'auth';
  if (status === 404) return 'not_found';
  if (status >= 400 && status < 500) return 'rejected';
  return 'network';
}

const OFFLINE = new ApiError("You're offline. We'll retry when you're back.", 'network', 'OFFLINE');

/*
 * Where requests actually go.
 *
 * The dummy backend answers with a real `Response`, so it drops in at exactly this
 * point and nothing below it changes: envelopes, error codes, retries, refresh and
 * idempotency all run against it as written. That is the reason the seam is here and
 * not in `client.ts` — a mock at the client level would have skipped every one of
 * them, and those are the parts most worth being able to see working.
 */
const transport: typeof fetch = DUMMY_API ? dummyFetch : (input, init) => globalThis.fetch(input, init);

/* ---- request -------------------------------------------------------------- */

export interface RequestOptions {
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  /** Sent as `Idempotency-Key`; also marks the write as safe to retry. */
  idempotencyKey?: string;
  /** Skip the Authorization header (registration, login, refresh). */
  anonymous?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface Envelope<T> {
  data: T;
  meta: {
    request_id: string;
    timestamp: string;
    pagination?: { next_cursor: string | null; has_more: boolean };
    degraded?: boolean;
    [key: string]: unknown;
  };
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/** RFC 4122 v4, via crypto — used for Idempotency-Key. */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

/** Full jitter: the whole backoff window is randomised, so retries never align. */
function backoff(attempt: number): number {
  const ceiling = Math.min(RETRY.maxDelayMs, RETRY.baseDelayMs * 2 ** attempt);
  return Math.random() * ceiling;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function simulateFailure(): Promise<void> {
  if (failure.offline) throw OFFLINE;
  if (failure.rate > 0 && Math.random() < failure.rate) {
    throw new ApiError("That didn't go through. Try again.", 'network', 'SIMULATED', 0, true);
  }
}

export async function request<T>(method: Method, path: string, options: RequestOptions = {}): Promise<Envelope<T>> {
  await simulateFailure();

  // Refresh proactively when the token is known to be expiring. Waiting for the 401
  // costs an extra round trip on every single request after the 15-minute mark.
  if (!options.anonymous && isAccessTokenStale() && getRefreshToken()) {
    await refreshSession().catch(() => undefined);
  }

  const retryable = method === 'GET' || options.idempotencyKey !== undefined;
  let refreshed = false;
  let lastError: ApiError = OFFLINE;

  for (let attempt = 0; attempt < (retryable ? RETRY.attempts : 1); attempt += 1) {
    try {
      return await send<T>(method, path, options);
    } catch (error) {
      const apiError = error instanceof ApiError ? error : new ApiError((error as Error).message);

      // One refresh-and-replay per request, and only if we actually hold a refresh
      // token. Looping on 401 would spin against a revoked session.
      if (apiError.status === 401 && !options.anonymous && !refreshed && getRefreshToken()) {
        refreshed = true;
        try {
          await refreshSession();
          attempt -= 1; // The replay is not one of the retry budget's attempts.
          continue;
        } catch {
          clearSession();
          throw apiError;
        }
      }

      lastError = apiError;
      if (!apiError.retryable || attempt === (retryable ? RETRY.attempts : 1) - 1) throw apiError;
      await sleep(apiError.status === 429 ? retryAfterMs(apiError) : backoff(attempt));
    }
  }

  throw lastError;
}

/** Server-provided Retry-After wins over our backoff — it knows when the bucket refills. */
const retryAfterHint = new WeakMap<ApiError, number>();
const retryAfterMs = (error: ApiError) => retryAfterHint.get(error) ?? backoff(1);

async function send<T>(method: Method, path: string, options: RequestOptions): Promise<Envelope<T>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  // A caller-supplied signal (component unmount) must also cancel the request.
  const unlink = options.signal
    ? (() => {
        const forward = () => controller.abort();
        options.signal!.addEventListener('abort', forward);
        return () => options.signal!.removeEventListener('abort', forward);
      })()
    : undefined;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  if (!options.anonymous) {
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await transport(buildUrl(path, options.query), {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
      credentials: 'omit',
    });
  } catch (error) {
    // Abort, DNS failure, connection refused and CORS rejection all land here with
    // no status. They are indistinguishable to fetch, and all worth retrying.
    const aborted = (error as Error)?.name === 'AbortError';
    throw new ApiError(
      aborted ? 'That took too long. Try again.' : "We couldn't reach Aura. Check your connection.",
      'network',
      aborted ? 'TIMEOUT' : 'NETWORK_ERROR',
      0,
      true,
    );
  } finally {
    clearTimeout(timeout);
    unlink?.();
  }

  if (response.status === 204) return { data: null as T, meta: emptyMeta(response) };

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      // A non-JSON body from a proxy or load balancer (an HTML 502 page, say).
      throw new ApiError(
        'Aura sent something we could not read. Try again.',
        coarseCode(response.status),
        'INVALID_RESPONSE',
        response.status,
        response.status >= 500,
      );
    }
  }

  if (!response.ok || (payload as { error?: unknown })?.error) {
    throw toApiError(response, payload);
  }

  const envelope = payload as Envelope<T>;
  // Handlers that return nothing still produce a valid envelope; guard anyway so a
  // proxy that rewrites the body cannot crash a screen with an undefined read.
  return { data: (envelope?.data ?? null) as T, meta: envelope?.meta ?? emptyMeta(response) };
}

function emptyMeta(response: Response): Envelope<never>['meta'] {
  return {
    request_id: response.headers.get('X-Request-ID') ?? '',
    timestamp: new Date().toISOString(),
  };
}

function toApiError(response: Response, payload: unknown): ApiError {
  const body = (payload as { error?: { code?: string; message?: string; retryable?: boolean; request_id?: string; details?: FieldError[] } })?.error;
  const apiCode = body?.code ?? `HTTP_${response.status}`;
  const message = COPY[apiCode] ?? body?.message ?? "That didn't go through. Try again.";

  const error = new ApiError(
    message,
    coarseCode(response.status),
    apiCode,
    response.status,
    body?.retryable ?? response.status >= 500,
    body?.details ?? [],
    body?.request_id,
  );

  const retryAfter = response.headers.get('Retry-After');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) retryAfterHint.set(error, Math.min(seconds, 30) * 1000);
  }
  return error;
}

/* ---- session refresh ------------------------------------------------------ */

interface SessionPayload {
  user: { id: string };
  session: { access_token: string; refresh_token: string; expires_in: number; session_id: string };
}

let inFlightRefresh: Promise<void> | null = null;

/**
 * Rotate the session. Single-flight: concurrent callers share one request, because
 * presenting the same refresh token twice is what the backend treats as a replay.
 */
export function refreshSession(): Promise<void> {
  if (inFlightRefresh) return inFlightRefresh;

  const token = getRefreshToken();
  if (!token) return Promise.reject(new ApiError('No session to refresh.', 'auth', 'AUTH_REQUIRED', 401));

  inFlightRefresh = send<SessionPayload>('POST', '/auth/refresh', {
    body: { refresh_token: token },
    anonymous: true,
  })
    .then(({ data }) => {
      adoptSession(data);
    })
    .finally(() => {
      inFlightRefresh = null;
    });

  return inFlightRefresh;
}

/** Store a session response from register / login / refresh. */
export function adoptSession(payload: SessionPayload): void {
  setSession({
    accessToken: payload.session.access_token,
    refreshToken: payload.session.refresh_token,
    expiresAt: Date.now() + payload.session.expires_in * 1000,
    userId: payload.user.id,
  });
}

/* ---- convenience verbs ---------------------------------------------------- */

export const get = <T>(path: string, options?: RequestOptions) => request<T>('GET', path, options);
export const post = <T>(path: string, options?: RequestOptions) => request<T>('POST', path, options);
export const patch = <T>(path: string, options?: RequestOptions) => request<T>('PATCH', path, options);
export const del = <T>(path: string, options?: RequestOptions) => request<T>('DELETE', path, options);
