// Trips: list, create, read, change and delete.
import { Hono } from 'hono';
import { newTripSchema, tripChangesSchema } from '../../shared/trip';
import { accessTrip } from '../access';
import { TRIP_COLUMNS } from '../db/rows';
import { updateRow } from '../db/statements';
import { createTrip, deleteTrip, findTrip, listTrips } from '../db/trips';
import type { AppEnv, Dependencies } from '../env';
import { parseBody } from '../validate';
import { saveAndRespond } from './respond';

export function tripRoutes({ now }: Dependencies) {
  return new Hono<AppEnv>()
    .get('/', async (c) => c.json({ trips: await listTrips(c.env.DB) }))
    .post('/', async (c) => {
      const input = await parseBody(c, newTripSchema);
      const tripId = await createTrip(c.env.DB, input, now());
      return c.json(await findTrip(c.env.DB, tripId), 201);
    })
    .get('/:tripId', async (c) => c.json(await accessTrip(c)))
    .patch('/:tripId', async (c) => {
      const trip = await accessTrip(c);
      const changes = await parseBody(c, tripChangesSchema);
      return saveAndRespond(c, now(), [updateRow(c.env.DB, 'trips', trip.id, TRIP_COLUMNS, changes)]);
    })
    .delete('/:tripId', async (c) => {
      const trip = await accessTrip(c);
      await deleteTrip(c.env.DB, trip.id);
      return c.body(null, 204);
    });
}
