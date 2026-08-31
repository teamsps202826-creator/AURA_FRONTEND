/*
 * Whether this build talks to a real backend or to the one in the tab.
 *
 * The default is dummy, because this repository is the frontend on its own: cloning
 * it and running `npm run dev` has to produce a working app, not a login screen that
 * 502s. Pointing `VITE_API_URL` at a deployed API — or setting `VITE_API_MODE=live`
 * — switches the transport over with no code change, because the dummy sits below
 * `http.ts` rather than replacing anything above it.
 */

export const DUMMY_API =
  import.meta.env.VITE_API_MODE === 'dummy' ||
  (import.meta.env.VITE_API_MODE !== 'live' && !import.meta.env.VITE_API_URL);

/*
 * Loaded on first request rather than imported at module scope, so the seed content
 * and the in-memory backend stay out of a live build's bundle entirely (§24). The
 * promise is cached, so concurrent first requests share one import.
 */
let loading: Promise<typeof import('./server').handle> | null = null;

function server(): Promise<typeof import('./server').handle> {
  if (!loading) loading = import('./server').then((module) => module.handle);
  return loading;
}

/** Drop-in for `fetch`, used by `http.ts` when `DUMMY_API` is set. */
export const dummyFetch: typeof fetch = async (input, init) => (await server())(input, init);

/**
 * Simulated upload progress, for the one place bytes would otherwise leave the tab.
 *
 * `uploadMedia` PUTs the file straight to object storage, which has no equivalent
 * here — there is no storage and no URL to sign. Reporting progress over a realistic
 * interval keeps the §10.5 upload states (progress, cancel, failure) honest instead
 * of jumping from 0 to 100.
 */
export function simulateUpload(sizeBytes: number, onProgress?: (pct: number) => void): Promise<void> {
  return new Promise((resolve) => {
    // Roughly 8 MB/s, floored so a tiny file still shows a moving bar.
    const durationMs = Math.min(6000, Math.max(700, (sizeBytes / (8 * 1024 * 1024)) * 1000));
    const started = performance.now();

    const tick = () => {
      const pct = Math.min(100, ((performance.now() - started) / durationMs) * 100);
      onProgress?.(pct);
      if (pct >= 100) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** Throw the seeded world away; the next load reseeds it. Wired into Settings. */
export async function reseedDummyWorld(): Promise<void> {
  const { reseed } = await import('./world');
  reseed();
}
