// Transport from one stop of a trip to another.
import { Hono, type Context } from 'hono';
import { transportSchema } from '../../shared/trip';
import { accessTrip, stopOf } from '../access';
import { TRANSPORT_COLUMNS } from '../db/rows';
import { insertRow } from '../db/statements';
import type { AppEnv, Dependencies } from '../env';
import { ApiError } from '../errors';
import { parseBody } from '../validate';
import { saveAndRespond } from './respond';

const PATH = '/:tripId/transports/:fromStopId/:toStopId';

/** Both ends of the path, checked to be two different stops of the trip. */
async function accessLeg(c: Context<AppEnv>) {
  const trip = await accessTrip(c);
  const from = stopOf(trip, c.req.param('fromStopId') ?? '');
  const to = stopOf(trip, c.req.param('toStopId') ?? '');
  if (from.id === to.id) throw new ApiError('invalid', 'Transport goes from one stop to another.');
  const remove = c.env.DB.prepare('DELETE FROM transports WHERE from_stop_id = ? AND to_stop_id = ?').bind(
    from.id,
    to.id,
  );
  const existing = trip.transports.find((t) => t.fromStopId === from.id && t.toStopId === to.id);
  return { from, to, existing, remove };
}

export function transportRoutes({ now }: Dependencies) {
  return new Hono<AppEnv>()
    .put(PATH, async (c) => {
      const { from, to, existing, remove } = await accessLeg(c);
      const transport = await parseBody(c, transportSchema);
      const insert = insertRow(c.env.DB, {
        table: 'transports',
        keys: { id: existing?.id ?? crypto.randomUUID(), from_stop_id: from.id, to_stop_id: to.id },
        columns: TRANSPORT_COLUMNS,
        values: transport,
      });
      return saveAndRespond(c, now(), [remove, insert]);
    })
    .delete(PATH, async (c) => {
      const { existing, remove } = await accessLeg(c);
      return saveAndRespond(c, now(), existing ? [remove] : []);
    });
}
