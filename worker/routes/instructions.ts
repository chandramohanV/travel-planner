// The instructions at the stops of a trip.
import { Hono } from 'hono';
import {
  doneSchema,
  instructionChangesSchema,
  MAX_INSTRUCTIONS_PER_STOP,
  newInstructionSchema,
  type DoneChange,
} from '../../shared/trip';
import { reminderSchema } from '../../shared/reminders';
import { accessTrip, addedBy, checkMayDelete, instructionOf, stopOf } from '../access';
import { deleteFiles, fileKeys } from '../db/attachments';
import { setReminder } from '../db/reminders';
import { INSTRUCTION_COLUMNS } from '../db/rows';
import { insertRow, updateRow } from '../db/statements';
import type { AppEnv } from '../env';
import type { D1Database } from '@cloudflare/workers-types/index';
import { ApiError } from '../errors';
import { parseBody } from '../validate';
import { withInstructionChanges } from './preview';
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
      const update = updateRow(c.env.DB, 'instructions', id, INSTRUCTION_COLUMNS, changes);
      return saveAndRespond(c, [update], (trip) => withInstructionChanges(trip, id, changes));
    })
    .put('/:tripId/instructions/:instructionId/reminder', async (c) => {
      const { id } = instructionOf(await accessTrip(c), c.req.param('instructionId'));
      const reminder = await parseBody(c, reminderSchema);
      return saveAndRespond(c, [setReminder(c.env.DB, id, reminder)], (trip) =>
        withInstructionChanges(trip, id, { reminder }),
      );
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
      const keys = await fileKeys(c.env.DB, { instructionId: id });
      const remove = c.env.DB.prepare('DELETE FROM instructions WHERE id = ?').bind(id);
      const changed = await changeTrip(c, [remove]);
      await deleteFiles(c.env, keys);
      return c.json(changed);
    });
}
