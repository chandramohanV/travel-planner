// The browsers that asked for reminders.
import type { D1Database } from '@cloudflare/workers-types/index';
import type { PushSubscriptionInput } from '../../shared/reminders';

/** One person's devices. Also bounds the requests of one reminder run. */
export const MAX_SUBSCRIPTIONS = 20;

/** Saves a subscription; past the limit the oldest ones make room. */
export async function saveSubscription(
  db: D1Database,
  { endpoint, keys }: PushSubscriptionInput,
  now: Date,
): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO push_subscriptions (endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth,
           created_at = excluded.created_at`,
      )
      .bind(endpoint, keys.p256dh, keys.auth, now.toISOString()),
    db
      .prepare(
        `DELETE FROM push_subscriptions WHERE endpoint NOT IN
           (SELECT endpoint FROM push_subscriptions ORDER BY created_at DESC, rowid DESC LIMIT ?)`,
      )
      .bind(MAX_SUBSCRIPTIONS),
  ]);
}

export async function deleteSubscription(db: D1Database, endpoint: string): Promise<void> {
  await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(endpoint).run();
}

export async function listEndpoints(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare('SELECT endpoint FROM push_subscriptions').all<{ endpoint: string }>();
  return results.map(({ endpoint }) => endpoint);
}
