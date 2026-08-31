/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the Aura API. Defaults to `/api/v1`, which the dev server proxies. */
  readonly VITE_API_URL?: string;
  readonly VITE_API_TIMEOUT_MS?: string;
  /**
   * `dummy` (the default) runs the in-tab backend in `src/api/dummy`; `live` talks
   * to a real API. Setting VITE_API_URL implies `live`.
   */
  readonly VITE_API_MODE?: 'dummy' | 'live';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
