// Runs the end-to-end tests on a 390 px touch phone, against the built app with its own fresh database.
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 5199);
const BASE_URL = `http://localhost:${PORT}`;
/** Kept apart from .wrangler/state, so the developer's own local trips are never touched. */
const STATE_DIR = '.wrangler/e2e-state';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: BASE_URL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    serviceWorkers: 'allow',
    timezoneId: 'Europe/Amsterdam',
    trace: 'retain-on-failure',
  },
  webServer: {
    // `vite preview` serves the build as deployed, including the headers of app/public/_headers.
    command: [
      `node e2e/reset.mjs ${STATE_DIR}`,
      `npx wrangler d1 migrations apply DB --local --persist-to ${STATE_DIR}`,
      'npx vite build',
      `npx vite preview --port ${PORT} --strictPort`,
    ].join(' && '),
    env: { PERSIST_PATH: STATE_DIR },
    url: BASE_URL,
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
