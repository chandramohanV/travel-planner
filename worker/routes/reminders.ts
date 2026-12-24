// Setting up push reminders and asking what is due. All for the owner only.
import { Hono, type Context } from 'hono';
import {
  dueQuerySchema,
  pushEndpointSchema,
  pushSubscriptionSchema,
  type ReminderConfig,
} from '../../shared/reminders';
import { findDue } from '../db/reminders';
import { deleteSubscription, saveSubscription } from '../db/subscriptions';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';
import { isPushEndpoint } from '../push/send';
import { vapidKeys } from '../push/vapid';
import { parseBody, parseInput } from '../validate';

const OFF_MESSAGE = 'Reminders are not set up on the server yet.';

function config(c: Context<AppEnv>): ReminderConfig {
  const keys = vapidKeys(c.env);
  return keys
    ? { enabled: true, publicKey: keys.publicKey }
    : { enabled: false, publicKey: null, message: OFF_MESSAGE };
}

export function reminderRoutes() {
  return new Hono<AppEnv>()
    .get('/config', (c) => c.json(config(c)))
    .get('/due', async (c) => {
      const { since } = parseInput(dueQuerySchema, { since: c.req.query('since') });
      return c.json({ reminders: await findDue(c.env.DB, c.get('clock')(), since) });
    })
    .post('/subscriptions', async (c) => {
      const subscription = await parseBody(c, pushSubscriptionSchema);
      if (!config(c).enabled) throw new ApiError('not_allowed', OFF_MESSAGE);
      if (!isPushEndpoint(subscription.endpoint)) {
        throw new ApiError('invalid', 'This browser uses a notification service the app does not support.');
      }
      await saveSubscription(c.env.DB, subscription, c.get('clock')());
      return c.body(null, 204);
    })
    .delete('/subscriptions', async (c) => {
      const { endpoint } = await parseBody(c, pushEndpointSchema);
      await deleteSubscription(c.env.DB, endpoint);
      return c.body(null, 204);
    });
}
