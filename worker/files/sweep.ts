// The daily removal of files that no attachment points at, a bounded number at a time.
import { deleteFiles } from '../db/attachments';
import type { Env } from '../env';

const JOB = 'orphan-sweep';
const PAGE_SIZE = 100;
/** Three subrequests each, well inside the free plan's 50 for one run. */
const MAX_PAGES = 10;
/** A younger file may belong to an upload that is still being saved. */
const MIN_AGE_MS = 24 * 60 * 60 * 1000;

/** Continues where the last run stopped, and starts over after the last file. */
export async function sweepOrphans(env: Env, now: Date, pageSize = PAGE_SIZE): Promise<void> {
  const saved = await env.DB.prepare('SELECT value FROM job_state WHERE name = ?')
    .bind(JOB)
    .first<{ value: string }>();
  let cursor = saved?.value || undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const listed = await env.FILES.list({ limit: pageSize, cursor });
    const old = listed.objects.filter(({ uploaded }) => now.getTime() - uploaded.getTime() > MIN_AGE_MS);
    await deleteFiles(
      env,
      old.map(({ key }) => key),
    );
    cursor = listed.truncated ? listed.cursor : undefined;
    if (!cursor) break;
  }
  await env.DB.prepare(
    'INSERT INTO job_state (name, value) VALUES (?1, ?2) ON CONFLICT (name) DO UPDATE SET value = ?2',
  )
    .bind(JOB, cursor ?? '')
    .run();
}
