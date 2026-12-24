// The stops of a trip: add, change, delete and reorder.
import { Hono } from 'hono';
import { plural } from '../../shared/format';
import { MAX_STOPS, newStopSchema, stopChangesSchema, stopOrderSchema, type Trip } from '../../shared/trip';
import { stopLosses } from '../../shared/tripView';
import { accessTrip, addedBy, stopOf } from '../access';
import { deleteFiles, fileKeys } from '../db/attachments';
import { STOP_COLUMNS } from '../db/rows';
import { updateRow } from '../db/statements';
import { deleteStopStatements, insertStop } from '../db/trips';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';
import { parseBody } from '../validate';
import { withStopChanges, withStopOrder, withoutStop } from './preview';
import { changeTrip, saveAndRespond } from './respond';

const LAST_STOP = 'A trip needs at least one stop. Delete the trip instead.';

function checkStopCanBeDeleted(trip: Trip, stopId: string, isConfirmed: boolean): void {
  const stop = stopOf(trip, stopId);
  if (trip.stops.length === 1) {
    throw new ApiError('invalid', LAST_STOP);
  }
  const { instructions, transports } = stopLosses(trip, stopId);
  if (!isConfirmed && instructions + transports > 0) {
    const lost = [
      instructions > 0 && plural(instructions, 'instruction'),
      transports > 0 && plural(transports, 'transport booking'),
    ].filter(Boolean);
    throw new ApiError(
      'needs_confirmation',
      `Deleting ${stop.name} also deletes ${lost.join(' and ')}. You cannot undo this.`,
    );
  }
}

function checkIsEveryStopOnce(trip: Trip, stopIds: string[]): void {
  const given = new Set(stopIds);
  const isSameSet = given.size === stopIds.length && given.size === trip.stops.length;
  if (!isSameSet || !trip.stops.every(({ id }) => given.has(id))) {
    throw new ApiError('invalid', 'The new order must list every stop of the trip exactly once.', 'stopIds');
  }
}

export function stopRoutes() {
  return new Hono<AppEnv>()
    .post('/:tripId/stops', async (c) => {
      const trip = await accessTrip(c);
      const stop = await parseBody(c, newStopSchema);
      const stopId = crypto.randomUUID();
      const changed = await changeTrip(c, [insertStop(c.env.DB, trip.id, stopId, stop, addedBy(c))]);
      if (!changed.stops.some(({ id }) => id === stopId)) {
        throw new ApiError('invalid', `A trip can have at most ${MAX_STOPS} stops.`);
      }
      return c.json(changed, 201);
    })
    .patch('/:tripId/stops/:stopId', async (c) => {
      const stop = stopOf(await accessTrip(c), c.req.param('stopId'));
      const changes = await parseBody(c, stopChangesSchema);
      const update = updateRow(c.env.DB, 'stops', stop.id, STOP_COLUMNS, changes);
      return saveAndRespond(c, [update], (trip) => withStopChanges(trip, stop.id, changes));
    })
    .delete('/:tripId/stops/:stopId', async (c) => {
      const trip = await accessTrip(c);
      const stopId = c.req.param('stopId');
      checkStopCanBeDeleted(trip, stopId, c.req.query('confirm') === 'true');
      const keys = await fileKeys(c.env.DB, { stopId });
      const statements = deleteStopStatements(c.env.DB, trip.id, stopId);
      const changed = await changeTrip(c, statements, (before) => withoutStop(before, stopId));
      await deleteFiles(c.env, keys);
      // Still there: a parallel request removed the other stops after the check above.
      if (changed.stops.some(({ id }) => id === stopId)) throw new ApiError('invalid', LAST_STOP);
      return c.json(changed);
    })
    .put('/:tripId/stop-order', async (c) => {
      const trip = await accessTrip(c);
      const { stopIds } = await parseBody(c, stopOrderSchema);
      checkIsEveryStopOnce(trip, stopIds);
      const moves = stopIds.map((stopId, position) =>
        c.env.DB.prepare('UPDATE stops SET position = ? WHERE id = ? AND trip_id = ?').bind(
          position,
          stopId,
          trip.id,
        ),
      );
      return saveAndRespond(c, moves, (before) => withStopOrder(before, stopIds));
    });
}
