// Every change to a trip is saved and answered the same way: with the whole changed trip.
import type { D1PreparedStatement } from '@cloudflare/workers-types/index';
import type { Context } from 'hono';
import type { Trip } from '../../shared/trip';
import { accessTrip } from '../access';
import { writeToTrip } from '../db/trips';
import type { AppEnv } from '../env';

export async function changeTrip(
  c: Context<AppEnv>,
  statements: (D1PreparedStatement | null)[],
): Promise<Trip> {
  const changes = statements.filter((statement) => statement !== null);
  const tripId = c.req.param('tripId');
  const principal = c.get('principal');
  const linkId = principal.kind === 'guest' ? principal.linkId : undefined;
  if (changes.length > 0 && tripId) {
    await writeToTrip(c.env.DB, { tripId, now: c.get('requestedAt'), statements: changes, linkId });
  }
  return accessTrip(c);
}

export async function saveAndRespond(
  c: Context<AppEnv>,
  statements: (D1PreparedStatement | null)[],
  status: 200 | 201 = 200,
) {
  return c.json(await changeTrip(c, statements), status);
}
