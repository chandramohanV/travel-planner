// Trips: list, create, read, change and delete.
import { Hono } from 'hono';
import { copyTripSchema, newTripSchema, tripChangesSchema } from '../../shared/trip';
import { accessTrip } from '../access';
import { deleteFiles, fileKeys } from '../db/attachments';
import { copyTrip, createTrip } from '../db/createTrip';
import { TRIP_COLUMNS } from '../db/rows';
import { updateRow } from '../db/statements';
import { deleteTrip, findTrip, listTrips } from '../db/trips';
import type { AppEnv, Dependencies } from '../env';
import { parseBody } from '../validate';
import { withTripChanges } from './preview';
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
      const update = updateRow(c.env.DB, 'trips', trip.id, TRIP_COLUMNS, changes);
      return saveAndRespond(c, [update], (before) => withTripChanges(before, changes));
    })
    .post('/:tripId/copy', async (c) => {
      const trip = await accessTrip(c);
      const copy = await parseBody(c, copyTripSchema);
      const tripId = await copyTrip(c.env.DB, trip, copy, now());
      return c.json(await findTrip(c.env.DB, tripId), 201);
    })
    .delete('/:tripId', async (c) => {
      const trip = await accessTrip(c);
      const keys = await fileKeys(c.env.DB, { tripId: trip.id });
      await deleteTrip(c.env.DB, trip.id);
      await deleteFiles(c.env, keys);
      return c.body(null, 204);
    });
}
