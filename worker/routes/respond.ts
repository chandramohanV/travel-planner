// Every change to a trip is saved and answered the same way: with the whole changed trip.
import type { D1PreparedStatement } from '@cloudflare/workers-types/index';
import type { Context } from 'hono';
import { accessTrip } from '../access';
import { writeToTrip } from '../db/trips';
import type { AppEnv } from '../env';

export async function saveAndRespond(
  c: Context<AppEnv>,
  now: Date,
  statements: (D1PreparedStatement | null)[],
  status: 200 | 201 = 200,
) {
  const changes = statements.filter((statement) => statement !== null);
  const tripId = c.req.param('tripId');
  if (changes.length > 0 && tripId) await writeToTrip(c.env.DB, tripId, now, changes);
  return c.json(await accessTrip(c), status);
}
