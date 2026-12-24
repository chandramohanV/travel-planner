// How many booking emails were imported today, to stay inside the free AI allowance.
import type { D1Database } from '@cloudflare/workers-types/index';
import { DAILY_IMPORT_LIMIT } from '../../shared/bookingImport';

/**
 * Counts one import of this UTC day, the day the allowance is counted by. Checking and counting are one
 * statement, so that parallel imports cannot pass the limit. False when the limit is reached.
 */
export async function countImport(db: D1Database, now: Date): Promise<boolean> {
  const day = now.toISOString().slice(0, 10);
  const [, counted] = await db.batch([
    db.prepare('DELETE FROM import_counts WHERE day < ?').bind(day),
    db
      .prepare(
        `INSERT INTO import_counts (day, count) VALUES (?1, 1)
         ON CONFLICT (day) DO UPDATE SET count = count + 1 WHERE count < ?2`,
      )
      .bind(day, DAILY_IMPORT_LIMIT),
  ]);
  return Boolean(counted?.meta.changes);
}
