// Types for the runtime modules the tests use, without pulling Workers globals into the app's DOM types.
declare module 'cloudflare:test' {
  import type { D1Database, R2Bucket } from '@cloudflare/workers-types/index';

  export const env: { DB: D1Database; FILES: R2Bucket; TEST_MIGRATIONS: unknown[] };
  export function applyD1Migrations(db: D1Database, migrations: unknown[]): Promise<void>;
}
