// The instructions at the stops of a trip.
import { Hono } from 'hono';
import {
  doneSchema,
  instructionChangesSchema,
  newInstructionSchema,
  type DoneChange,
} from '../../shared/trip';
import { accessTrip, instructionOf, stopOf } from '../access';
import { INSTRUCTION_COLUMNS } from '../db/rows';
import { insertRow, updateRow } from '../db/statements';
import type { AppEnv, Dependencies } from '../env';
import type { D1Database } from '@cloudflare/workers-types/index';
import { parseBody } from '../validate';
import { saveAndRespond } from './respond';

const DEFAULTS = { moment: 'arrival', mustKnow: false } as const;

/** The last tick wins by the time it was made, so one that arrives late from a phone changes nothing. */
function tick(db: D1Database, instructionId: string, { done, changedAt }: DoneChange, now: Date) {
  // A phone whose clock runs ahead must not be able to block later ticks.
  const madeAt = new Date(Math.min(Date.parse(changedAt), now.getTime())).toISOString();
  return db
    .prepare(
      `UPDATE instructions SET done = ?1, done_changed_at = ?2
       WHERE id = ?3 AND (done_changed_at IS NULL OR done_changed_at <= ?2)`,
    )
    .bind(Number(done), madeAt, instructionId);
}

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
    .put('/:tripId/instructions/:instructionId/done', async (c) => {
      const { id } = instructionOf(await accessTrip(c), c.req.param('instructionId'));
      const change = await parseBody(c, doneSchema);
      const at = now();
      return saveAndRespond(c, at, [tick(c.env.DB, id, change, at)]);
    })
    .delete('/:tripId/instructions/:instructionId', async (c) => {
      const { id } = instructionOf(await accessTrip(c), c.req.param('instructionId'));
      return saveAndRespond(c, now(), [c.env.DB.prepare('DELETE FROM instructions WHERE id = ?').bind(id)]);
    });
}
