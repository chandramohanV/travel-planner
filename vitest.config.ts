// Runs the tests inside the Workers runtime with a local D1 database built from the real migrations.
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations(fileURLToPath(new URL('./migrations', import.meta.url)));
  return {
    plugins: [
      cloudflareTest({
        // Compatibility date and D1 binding come from the Worker's own configuration.
        wrangler: { configPath: './wrangler.jsonc' },
        // The AI binding would otherwise connect to Cloudflare; tests use a fake.
        remoteBindings: false,
        miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
      }),
    ],
    test: { include: ['test/**/*.test.ts'], setupFiles: ['./test/setup.ts'] },
  };
});
