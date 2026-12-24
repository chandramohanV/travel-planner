// The instructions at the stops of a trip.
import { Hono } from 'hono';
import {
  doneSchema,
  instructionChangesSchema,
  MAX_INSTRUCTIONS_PER_STOP,
  newInstructionSchema,
  type DoneChange,
} from '../../shared/trip';
import { accessTrip, addedBy, checkMayDelete, instructionOf, stopOf } from '../access';
import { INSTRUCTION_COLUMNS } from '../db/rows';
import { insertRow, updateRow } from '../db/statements';
import type { AppEnv } from '../env';
import type { D1Database } from '@cloudflare/workers-types/index';
import { ApiError } from '../errors';
import { parseBody } from '../validate';
import { changeTrip, saveAndRespond } from './respond';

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

export function instructionRoutes() {
  return new Hono<AppEnv>()
    .post('/:tripId/stops/:stopId/instructions', async (c) => {
      const stop = stopOf(await accessTrip(c), c.req.param('stopId'));
      const instruction = await parseBody(c, newInstructionSchema);
      const id = crypto.randomUUID();
      const principal = c.get('principal');
      const insert = insertRow(c.env.DB, {
        table: 'instructions',
        keys: {
          id,
          stop_id: stop.id,
          added_by: addedBy(c),
          added_by_link_id: principal.kind === 'guest' ? principal.linkId : null,
        },
        columns: INSTRUCTION_COLUMNS,
        values: { ...DEFAULTS, ...instruction },
        appendWithin: 'stop_id',
        onlyIf: {
          sql: '(SELECT COUNT(*) FROM instructions WHERE stop_id = ?) < ?',
          bindings: [stop.id, MAX_INSTRUCTIONS_PER_STOP],
        },
      });
      const changed = await changeTrip(c, [insert]);
      if (!changed.stops.some((other) => other.instructions.some((added) => added.id === id))) {
        throw new ApiError('invalid', `A stop can have at most ${MAX_INSTRUCTIONS_PER_STOP} instructions.`);
      }
      return c.json(changed, 201);
    })
    .patch('/:tripId/instructions/:instructionId', async (c) => {
      const { id } = instructionOf(await accessTrip(c), c.req.param('instructionId'));
      const changes = await parseBody(c, instructionChangesSchema);
      return saveAndRespond(c, [updateRow(c.env.DB, 'instructions', id, INSTRUCTION_COLUMNS, changes)]);
    })
    .put('/:tripId/instructions/:instructionId/done', async (c) => {
      const { id } = instructionOf(await accessTrip(c), c.req.param('instructionId'));
      const change = await parseBody(c, doneSchema);
      return saveAndRespond(c, [tick(c.env.DB, id, change, c.get('clock')())]);
    })
    .delete('/:tripId/instructions/:instructionId', async (c) => {
      const instruction = instructionOf(await accessTrip(c), c.req.param('instructionId'));
      checkMayDelete(c, instruction);
      const { id } = instruction;
      return saveAndRespond(c, [c.env.DB.prepare('DELETE FROM instructions WHERE id = ?').bind(id)]);
    });
}
