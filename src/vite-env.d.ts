/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the Aura API. Defaults to `/api/v1`, which the dev server proxies. */
  readonly VITE_API_URL?: string;
  readonly VITE_API_TIMEOUT_MS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
