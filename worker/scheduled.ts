// What runs by the clock: reminders every minute and the sweep of unused files once a day.
import { claimDue, releaseClaims } from './db/reminders';
import { deleteSubscription, listEndpoints } from './db/subscriptions';
import type { Dependencies, Env } from './env';
import { sweepOrphans } from './files/sweep';
import { sendPush } from './push/send';
import { vapidAuthorization, vapidKeys, type VapidKeys } from './push/vapid';

/** Must match the second entry of `triggers.crons` in wrangler.jsonc. */
export const DAILY_CRON = '17 3 * * *';

/** Signs once per push service, because a run has little processor time. */
function authorizer(keys: VapidKeys, now: Date) {
  const signed = new Map<string, Promise<string>>();
  return (audience: string) => {
    const authorization = signed.get(audience) ?? vapidAuthorization(keys, audience, now);
    signed.set(audience, authorization);
    return authorization;
  };
}

/** One push to every subscribed browser covers all the reminders that are due at this moment. */
export async function sendDueReminders(env: Env, dependencies: Dependencies): Promise<void> {
  const keys = vapidKeys(env);
  if (!keys) return;
  const endpoints = await listEndpoints(env.DB);
  // Nothing is claimed while nobody listens, so a phone that subscribes a little later still gets it.
  if (endpoints.length === 0) return;
  const claimedAt = dependencies.now();
  const claimed = await claimDue(env.DB, claimedAt);
  if (claimed.length === 0) return;
  const authorize = authorizer(keys, claimedAt);
  const outcomes = await Promise.all(
    endpoints.map(async (endpoint) => {
      const outcome = await sendPush(endpoint, authorize, dependencies.fetch);
      if (outcome === 'gone') await deleteSubscription(env.DB, endpoint);
      return outcome;
    }),
  );
  // Only when no browser got it: otherwise trying again would remind one of them twice.
  if (
    !outcomes.includes('sent') &&
    outcomes.some((outcome) => outcome === 'retry' || outcome === 'refused')
  ) {
    await releaseClaims(env.DB, claimed, claimedAt);
  }
}

export function runScheduled(cron: string, env: Env, dependencies: Dependencies): Promise<void> {
  return cron === DAILY_CRON ? sweepOrphans(env, dependencies.now()) : sendDueReminders(env, dependencies);
}
