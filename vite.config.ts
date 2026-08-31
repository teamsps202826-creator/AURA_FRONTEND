import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API_TARGET = process.env.VITE_PROXY_TARGET ?? 'http://localhost:3000';

// UX Performance Budget (Design Spec §24):
// - split feature-heavy surfaces (battles/leaderboard/admin) out of the entry chunk
// - keep the first meaningful screen small
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2020',
    cssCodeSplit: true,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) return 'react-vendor';
        },
      },
    },
  },
  server: {
    port: 5173,
    open: false,
    /*
     * The API is proxied rather than called cross-origin.
     *
     * Same-origin requests skip the CORS preflight on every mutation, and — more
     * usefully — the app talks to the same relative `/api/v1` path in development
     * that it will behind a reverse proxy in production, so there is no
     * environment-specific base URL to get wrong. Set VITE_API_URL to bypass this
     * and point at a deployed backend instead.
     */
    proxy: {
      '/api': { target: API_TARGET, changeOrigin: true },
      '/health': { target: API_TARGET, changeOrigin: true },
    },
  },
});
