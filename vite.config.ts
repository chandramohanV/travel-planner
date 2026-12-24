// Builds the React app and runs the Worker with a local D1 database during development.
import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { serviceWorker } from './app/serviceWorkerPlugin.ts';

export default defineConfig({
  // Wrangler keeps local data in .wrangler/state, so `npm run db:local` and `vite dev` see the same database.
  plugins: [
    react(),
    cloudflare({
      persistState: { path: process.env.PERSIST_PATH ?? '.wrangler/state' },
      // Workers AI only exists at Cloudflare. Without this, running locally would need a sign-in there.
      remoteBindings: false,
    }),
    serviceWorker('app/public'),
  ],
  publicDir: 'app/public',
  // Inlined fonts would be data: URLs, which the Content-Security-Policy refuses.
  build: { assetsInlineLimit: 0 },
});
