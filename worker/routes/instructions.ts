// The instructions at the stops of a trip.
import { Hono } from 'hono';
import { instructionChangesSchema, newInstructionSchema } from '../../shared/trip';
import { accessTrip, instructionOf, stopOf } from '../access';
import { INSTRUCTION_COLUMNS } from '../db/rows';
import { insertRow, updateRow } from '../db/statements';
import type { AppEnv, Dependencies } from '../env';
import { parseBody } from '../validate';
import { saveAndRespond } from './respond';

const DEFAULTS = { moment: 'arrival', mustKnow: false } as const;

export function instructionRoutes({ now }: Dependencies) {
  return new Hono<AppEnv>()
    .post('/:tripId/stops/:stopId/instructions', async (c) => {
      const stop = stopOf(await accessTrip(c), c.req.param('stopId'));
      const instruction = await parseBody(c, newInstructionSchema);
      const insert = insertRow(c.env.DB, {
        table: 'instructions',
        keys: { id: crypto.randomUUID(), stop_id: stop.id },
        columns: INSTRUCTION_COLUMNS,
        values: { ...DEFAULTS, ...instruction },
        appendWithin: 'stop_id',
      });
      return saveAndRespond(c, now(), [insert], 201);
    })
    .patch('/:tripId/instructions/:instructionId', async (c) => {
      const { id } = instructionOf(await accessTrip(c), c.req.param('instructionId'));
      const changes = await parseBody(c, instructionChangesSchema);
      return saveAndRespond(c, now(), [
        updateRow(c.env.DB, 'instructions', id, INSTRUCTION_COLUMNS, changes),
      ]);
    })
    .delete('/:tripId/instructions/:instructionId', async (c) => {
      const { id } = instructionOf(await accessTrip(c), c.req.param('instructionId'));
      return saveAndRespond(c, now(), [c.env.DB.prepare('DELETE FROM instructions WHERE id = ?').bind(id)]);
    });
}
